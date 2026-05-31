export interface ProductRow {
  id: string
  currentStock: number
  name: string
  price: number
}

export interface ReservationResponse {
  reservationId: string
  expiresAt: Date
  status: string
}

export interface OrderResponse {
  orderId: string
  status: string
  createdAt: Date
}

export interface AuthUser {
  id: string
  email: string
}

export interface JwtPayload {
  userId: string
  email: string
}

// Augment Express Request so req.user is typed throughout
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser
    }
  }
}
