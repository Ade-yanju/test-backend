import { Router, Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import { PrismaClient } from '@prisma/client'

const router = Router()
const prisma = new PrismaClient()

const QuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(10),
  sort: z.enum(['price', 'name', 'currentStock', 'createdAt']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
})

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { page, limit, sort, order } = QuerySchema.parse(req.query)
    const skip = (page - 1) * limit
    const [data, total] = await Promise.all([
      prisma.product.findMany({ skip, take: limit, orderBy: { [sort]: order } }),
      prisma.product.count(),
    ])
    res.json({ data, total, page, limit, totalPages: Math.ceil(total / limit) })
  } catch (err) {
    next(err)
  }
})

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const product = await prisma.product.findUnique({ where: { id: String(req.params.id) } })
    if (!product) {
      res.status(404).json({ error: 'Product not found' })
      return
    }
    res.json(product)
  } catch (err) {
    next(err)
  }
})

export default router
