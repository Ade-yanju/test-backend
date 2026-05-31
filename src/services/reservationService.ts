import { PrismaClient, ReservationStatus } from '@prisma/client'
import { AppError } from '../utils/errors'
import { logger } from '../utils/logger'
import { ProductRow } from '../types'

const prisma = new PrismaClient()
const RESERVATION_TTL_MINUTES = 5

export async function reserveProduct(
  productId: string,
  userId: string,
  quantity: number
) {
  return await prisma.$transaction(async (tx) => {
    // SELECT FOR UPDATE: locks this row — all other concurrent
    // transactions WAIT here until this one commits or rolls back.
    // This is what prevents overselling.
    const products = await tx.$queryRaw<ProductRow[]>`
      SELECT * FROM "Product" WHERE id = ${productId} FOR UPDATE
    `
    const product = products[0]
    if (!product) throw new AppError('Product not found', 404)
    if (product.currentStock < quantity)
      throw new AppError('Insufficient stock', 409)

    // Prevent duplicate: user cannot hold two active reservations for the same product
    const duplicate = await tx.reservation.findFirst({
      where: {
        userId,
        productId,
        status: ReservationStatus.PENDING,
        expiresAt: { gt: new Date() },
      },
    })
    if (duplicate) {
      throw new AppError(
        'You already have an active reservation for this product. Complete checkout or wait for it to expire.',
        409
      )
    }

    const expiresAt = new Date(Date.now() + RESERVATION_TTL_MINUTES * 60 * 1000)

    await tx.product.update({
      where: { id: productId },
      data: { currentStock: { decrement: quantity } },
    })

    await tx.inventoryLog.create({
      data: {
        productId,
        changeAmount: -quantity,
        reason: 'RESERVATION',
        stockBefore: product.currentStock,
        stockAfter: product.currentStock - quantity,
      },
    })

    const reservation = await tx.reservation.create({
      data: { userId, productId, quantity, expiresAt, status: ReservationStatus.PENDING },
    })

    logger.info({
      event: 'reservation_created',
      reservationId: reservation.id,
      productId,
      userId,
      stockRemaining: product.currentStock - quantity,
    })

    return reservation
  })
}

export async function checkoutReservation(
  reservationId: string,
  userId: string
) {
  return await prisma.$transaction(async (tx) => {
    const reservation = await tx.reservation.findUnique({
      where: { id: reservationId },
      include: { product: true },
    })

    if (!reservation) throw new AppError('Reservation not found', 404)
    if (reservation.userId !== userId) throw new AppError('Unauthorized', 403)
    if (reservation.status !== ReservationStatus.PENDING)
      throw new AppError(`Reservation is ${reservation.status.toLowerCase()}`, 409)
    if (new Date() > reservation.expiresAt)
      throw new AppError('Reservation has expired', 410)

    await tx.reservation.update({
      where: { id: reservationId },
      data: { status: ReservationStatus.COMPLETED },
    })

    const order = await tx.order.create({
      data: {
        userId,
        productId: reservation.productId,
        reservationId,
        quantity: reservation.quantity,
      },
    })

    logger.info({ event: 'order_created', orderId: order.id, reservationId })
    return order
  })
}
