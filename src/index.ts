import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import { requestLogger } from './middleware/requestLogger'
import { errorHandler } from './middleware/errorHandler'
import { rateLimiter } from './middleware/rateLimiter'
import productRoutes from './routes/products'
import reservationRoutes from './routes/reservations'
import authRoutes from './routes/auth'
import healthRoutes from './routes/health'
import { startExpirationJob } from './services/expirationService'
import { logger } from './utils/logger'
import { getMetrics } from './utils/metrics'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 3000

app.use(cors({ origin: process.env.FRONTEND_URL || '*' }))
app.use(express.json())
app.use(requestLogger)
app.use(rateLimiter)

app.use('/health', healthRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/products', productRoutes)
app.use('/api/reservations', reservationRoutes)
app.get('/metrics', async (_req, res) => { res.json(await getMetrics()) })

app.use(errorHandler)

startExpirationJob()

app.listen(PORT, () => {
  logger.info(`Server running on port ${PORT}`)
})

export default app
