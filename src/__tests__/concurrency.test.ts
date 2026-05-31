import { reserveProduct } from '../services/reservationService'
import { prisma } from './helpers'

jest.setTimeout(30000)

describe('Concurrency — race condition prevention', () => {
  let productId: string
  const STOCK = 3
  const USERS = 10

  beforeAll(async () => {
    const product = await prisma.product.create({
      data: { name: 'Race Test', totalStock: STOCK, currentStock: STOCK, price: 99 },
    })
    productId = product.id

    for (let i = 0; i < USERS; i++) {
      await prisma.user.upsert({
        where: { email: `user-${i}@test.com` },
        update: {},
        create: { id: `test-user-${i}`, email: `user-${i}@test.com` },
      })
    }
  })

  afterAll(async () => {
    await prisma.inventoryLog.deleteMany({ where: { productId } })
    await prisma.reservation.deleteMany({ where: { productId } })
    await prisma.product.delete({ where: { id: productId } })
    for (let i = 0; i < USERS; i++) {
      await prisma.user.deleteMany({ where: { email: `user-${i}@test.com` } })
    }
    // shared prisma instance — do not disconnect here
  })

  it('only allows reservations up to available stock', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: USERS }, (_, i) =>
        reserveProduct(productId, `test-user-${i}`, 1)
      )
    )

    const success = results.filter((r) => r.status === 'fulfilled').length
    const failed = results.filter((r) => r.status === 'rejected').length

    console.log(`succeeded=${success}, failed=${failed}`)

    expect(success).toBe(STOCK)
    expect(failed).toBe(USERS - STOCK)

    const product = await prisma.product.findUnique({ where: { id: productId } })
    expect(product?.currentStock).toBe(0)
  })
})
