import { Router, Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import { reserveProduct, checkoutReservation } from '../services/reservationService'
import { reserveLimiter } from '../middleware/rateLimiter'
import { authenticate } from '../middleware/authenticate'

const router = Router()

const ReserveSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().positive().max(10),
})

const CheckoutSchema = z.object({
  reservationId: z.string().min(1),
})

router.post(
  '/reserve',
  authenticate,
  reserveLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { productId, quantity } = ReserveSchema.parse(req.body)
      const userId = req.user!.id
      const reservation = await reserveProduct(productId, userId, quantity)
      res.status(201).json({
        reservationId: reservation.id,
        expiresAt: reservation.expiresAt,
        status: reservation.status,
      })
    } catch (err) {
      next(err)
    }
  }
)

router.post(
  '/checkout',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reservationId } = CheckoutSchema.parse(req.body)
      const userId = req.user!.id
      const order = await checkoutReservation(reservationId, userId)
      res.status(201).json({
        orderId: order.id,
        status: order.status,
        createdAt: order.createdAt,
      })
    } catch (err) {
      next(err)
    }
  }
)

export default router
