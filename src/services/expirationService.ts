import { PrismaClient, ReservationStatus } from '@prisma/client'
import { logger } from '../utils/logger'

const prisma = new PrismaClient()

export function startExpirationJob(): void {
  logger.info('Expiration job started — running every 60s')
  setInterval(async () => {
    try {
      await expireReservations()
    } catch (err) {
      logger.error({ event: 'expiration_job_error', error: err })
    }
  }, 60_000)
}

export async function expireReservationsForTest(): Promise<void> {
  return expireReservations()
}

async function expireReservations(): Promise<void> {
  const expired = await prisma.reservation.findMany({
    where: { status: ReservationStatus.PENDING, expiresAt: { lt: new Date() } },
  })

  if (expired.length === 0) return

  logger.info({ event: 'expiring_reservations', count: expired.length })

  for (const reservation of expired) {
    await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: reservation.productId },
        select: { currentStock: true },
      })

      if (!product) return

      await tx.product.update({
        where: { id: reservation.productId },
        data: { currentStock: { increment: reservation.quantity } },
      })

      await tx.inventoryLog.create({
        data: {
          productId: reservation.productId,
          changeAmount: reservation.quantity,
          reason: 'RESERVATION_EXPIRED',
          stockBefore: product.currentStock,
          stockAfter: product.currentStock + reservation.quantity,
        },
      })

      await tx.reservation.update({
        where: { id: reservation.id },
        data: { status: ReservationStatus.EXPIRED },
      })

      logger.info({
        event: 'reservation_expired',
        reservationId: reservation.id,
        stockRestored: reservation.quantity,
      })
    })
  }
}
