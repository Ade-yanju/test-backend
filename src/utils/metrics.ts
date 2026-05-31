import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

export async function getMetrics() {
  const [totalReservations, expiredReservations, completedOrders, totalProducts] =
    await Promise.all([
      prisma.reservation.count(),
      prisma.reservation.count({ where: { status: 'EXPIRED' } }),
      prisma.order.count({ where: { status: 'CONFIRMED' } }),
      prisma.product.count(),
    ])

  return {
    totalReservations,
    expiredReservations,
    completedOrders,
    totalProducts,
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  }
}
