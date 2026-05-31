import jwt from 'jsonwebtoken'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

// Single shared Prisma instance to avoid exhausting the connection pool across tests
export const prisma = new PrismaClient()

export function makeToken(userId: string, email: string): string {
  return jwt.sign(
    { userId, email },
    process.env.JWT_SECRET || 'test-secret-key-for-jest',
    { expiresIn: '1h' }
  )
}

export async function createTestUser(emailPrefix = 'test') {
  const email = `${emailPrefix}-${Date.now()}@test.com`
  const passwordHash = await bcrypt.hash('password123', 1) // cost=1 for speed in tests
  const user = await prisma.user.create({ data: { email, passwordHash } })
  const token = makeToken(user.id, user.email)
  return { user, token }
}
