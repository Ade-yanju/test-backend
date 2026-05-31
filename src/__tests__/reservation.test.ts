import request from 'supertest'
import app from '../index'
import { ReservationStatus } from '@prisma/client'
import { reserveProduct } from '../services/reservationService'
import { createTestUser, makeToken, prisma } from './helpers'

jest.setTimeout(30000)

describe('Reservation API', () => {
  let productId: string
  let userId: string
  let token: string

  beforeAll(async () => {
    const product = await prisma.product.create({
      data: { name: 'Test Item', totalStock: 10, currentStock: 10, price: 99 },
    })
    const { user, token: t } = await createTestUser('res')
    productId = product.id
    userId = user.id
    token = t
  })

  afterAll(async () => {
    await prisma.inventoryLog.deleteMany({ where: { productId } })
    await prisma.order.deleteMany({ where: { productId } })
    await prisma.reservation.deleteMany({ where: { productId } })
    await prisma.product.delete({ where: { id: productId } })
    await prisma.user.delete({ where: { id: userId } })
  })

  it('rejects unauthenticated reserve request', async () => {
    const res = await request(app)
      .post('/api/reservations/reserve')
      .send({ productId, quantity: 1 })
    expect(res.status).toBe(401)
  })

  it('creates a reservation and decrements stock', async () => {
    const res = await request(app)
      .post('/api/reservations/reserve')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId, quantity: 1 })
    expect(res.status).toBe(201)
    expect(res.body.reservationId).toBeDefined()
    expect(res.body.expiresAt).toBeDefined()
    expect(res.body.status).toBe('PENDING')

    const product = await prisma.product.findUnique({ where: { id: productId } })
    expect(product?.currentStock).toBe(9)
  })

  it('prevents a duplicate reservation for the same product', async () => {
    const res = await request(app)
      .post('/api/reservations/reserve')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId, quantity: 1 })
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/already have an active reservation/i)
  })

  it('rejects invalid input (missing productId, negative quantity)', async () => {
    const res = await request(app)
      .post('/api/reservations/reserve')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: '', quantity: -1 })
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Validation failed')
  })

  it('rejects quantity above max (>10)', async () => {
    const res = await request(app)
      .post('/api/reservations/reserve')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId, quantity: 11 })
    expect(res.status).toBe(400)
  })

  it('completes checkout and creates an order', async () => {
    const pending = await prisma.reservation.findFirst({
      where: { userId, productId, status: ReservationStatus.PENDING },
    })
    expect(pending).not.toBeNull()

    const res = await request(app)
      .post('/api/reservations/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ reservationId: pending!.id })
    expect(res.status).toBe(201)
    expect(res.body.orderId).toBeDefined()
    expect(res.body.status).toBe('CONFIRMED')

    const reservation = await prisma.reservation.findUnique({ where: { id: pending!.id } })
    expect(reservation?.status).toBe(ReservationStatus.COMPLETED)
  })

  it('rejects double checkout of the same reservation', async () => {
    const completed = await prisma.reservation.findFirst({
      where: { userId, productId, status: ReservationStatus.COMPLETED },
    })
    const res = await request(app)
      .post('/api/reservations/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ reservationId: completed!.id })
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/completed/i)
  })

  it('rejects checkout by wrong user', async () => {
    const reservation = await reserveProduct(productId, userId, 1)
    const { token: otherToken } = await createTestUser('other')

    const res = await request(app)
      .post('/api/reservations/checkout')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ reservationId: reservation.id })
    expect(res.status).toBe(403)
  })

  it('returns 404 for a non-existent product', async () => {
    await expect(reserveProduct('does-not-exist', userId, 1)).rejects.toThrow(/not found/i)
  })

  it('returns 409 when stock is insufficient', async () => {
    const soldOut = await prisma.product.create({
      data: { name: 'Sold Out Item', totalStock: 1, currentStock: 0, price: 10 },
    })
    const { user: u } = await createTestUser('sold')
    await expect(reserveProduct(soldOut.id, u.id, 1)).rejects.toThrow(/insufficient stock/i)
    await prisma.user.delete({ where: { id: u.id } })
    await prisma.product.delete({ where: { id: soldOut.id } })
  })
})

describe('Expiration Logic', () => {
  let productId: string
  let userId: string

  beforeAll(async () => {
    const product = await prisma.product.create({
      data: { name: 'Expiry Test Item', totalStock: 5, currentStock: 5, price: 50 },
    })
    const { user } = await createTestUser('expiry')
    productId = product.id
    userId = user.id
  })

  afterAll(async () => {
    await prisma.inventoryLog.deleteMany({ where: { productId } })
    await prisma.order.deleteMany({ where: { productId } })
    await prisma.reservation.deleteMany({ where: { productId } })
    await prisma.product.delete({ where: { id: productId } })
    await prisma.user.delete({ where: { id: userId } })
    await prisma.$disconnect()
  })

  it('rejects checkout of an already-expired reservation (410)', async () => {
    const expired = await prisma.reservation.create({
      data: {
        userId, productId, quantity: 1,
        expiresAt: new Date(Date.now() - 1000),
        status: ReservationStatus.PENDING,
      },
    })
    await prisma.product.update({
      where: { id: productId }, data: { currentStock: { decrement: 1 } },
    })

    const token = makeToken(userId, 'expiry@test.com')
    const res = await request(app)
      .post('/api/reservations/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ reservationId: expired.id })
    expect(res.status).toBe(410)
    expect(res.body.error).toMatch(/expired/i)

    // Clean up so it doesn't interfere with next test
    await prisma.product.update({ where: { id: productId }, data: { currentStock: { increment: 1 } } })
    await prisma.reservation.update({ where: { id: expired.id }, data: { status: ReservationStatus.EXPIRED } })
  })

  it('expiration service restores stock, marks EXPIRED, writes InventoryLog', async () => {
    const stockBefore = await prisma.product.findUnique({ where: { id: productId } })

    const reservation = await prisma.reservation.create({
      data: {
        userId, productId, quantity: 2,
        expiresAt: new Date(Date.now() - 5000),
        status: ReservationStatus.PENDING,
      },
    })
    await prisma.product.update({
      where: { id: productId }, data: { currentStock: { decrement: 2 } },
    })

    const stockAfterReserve = await prisma.product.findUnique({ where: { id: productId } })
    expect(stockAfterReserve!.currentStock).toBe(stockBefore!.currentStock - 2)

    const { expireReservationsForTest } = await import('../services/expirationService')
    await expireReservationsForTest()

    const resAfter = await prisma.reservation.findUnique({ where: { id: reservation.id } })
    expect(resAfter?.status).toBe(ReservationStatus.EXPIRED)

    const stockAfterExpiry = await prisma.product.findUnique({ where: { id: productId } })
    expect(stockAfterExpiry!.currentStock).toBe(stockBefore!.currentStock)

    const log = await prisma.inventoryLog.findFirst({
      where: { productId, reason: 'RESERVATION_EXPIRED' },
      orderBy: { createdAt: 'desc' },
    })
    expect(log).not.toBeNull()
    expect(log?.changeAmount).toBe(2)
  })
})

describe('Auth — register and login', () => {
  const email = `auth-${Date.now()}@test.com`
  let userId: string

  afterAll(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } })
    await prisma.$disconnect()
  })

  it('registers a new user and returns a JWT', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email, password: 'password123', name: 'Test User' })
    expect(res.status).toBe(201)
    expect(res.body.token).toBeDefined()
    expect(res.body.user.email).toBe(email)
    userId = res.body.user.id
  })

  it('rejects duplicate email on register', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email, password: 'password123' })
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/already registered/i)
  })

  it('logs in with correct credentials and returns a JWT', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'password123' })
    expect(res.status).toBe(200)
    expect(res.body.token).toBeDefined()
    expect(res.body.user.email).toBe(email)
  })

  it('rejects login with wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'wrongpassword' })
    expect(res.status).toBe(401)
    expect(res.body.error).toMatch(/invalid email or password/i)
  })

  it('rejects login for unknown email', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@test.com', password: 'password123' })
    expect(res.status).toBe(401)
  })

  it('rejects register with a short password (<6 chars)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'new@test.com', password: '123' })
    expect(res.status).toBe(400)
  })
})
