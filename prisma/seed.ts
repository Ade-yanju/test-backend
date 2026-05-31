import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  await prisma.inventoryLog.deleteMany()
  await prisma.order.deleteMany()
  await prisma.reservation.deleteMany()
  await prisma.product.deleteMany()
  await prisma.user.deleteMany()

  const passwordHash = await bcrypt.hash('password123', 10)

  const product1 = await prisma.product.create({
    data: {
      name: 'Limited Edition Sneaker',
      description: 'Ultra-rare colorway. Only 10 pairs available worldwide.',
      totalStock: 10,
      currentStock: 10,
      price: 299.99,
      imageUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=400',
    },
  })

  const product2 = await prisma.product.create({
    data: {
      name: 'Exclusive Vinyl Record',
      description: 'First pressing of the debut album. Limited to 25 copies.',
      totalStock: 25,
      currentStock: 25,
      price: 49.99,
      imageUrl: 'https://images.unsplash.com/photo-1603048588665-791ca8aea617?w=400',
    },
  })

  const user1 = await prisma.user.create({
    data: { email: 'alice@drop.com', name: 'Alice Johnson', passwordHash },
  })
  const user2 = await prisma.user.create({
    data: { email: 'bob@drop.com', name: 'Bob Smith', passwordHash },
  })
  const user3 = await prisma.user.create({
    data: { email: 'charlie@drop.com', name: 'Charlie Brown', passwordHash },
  })

  console.log('\n✅ Seeded successfully!')
  console.log('\nProducts:')
  console.log(`  ${product1.id}  ${product1.name}`)
  console.log(`  ${product2.id}  ${product2.name}`)
  console.log('\nUsers (all password: password123):')
  console.log(`  alice@drop.com    (${user1.id})`)
  console.log(`  bob@drop.com      (${user2.id})`)
  console.log(`  charlie@drop.com  (${user3.id})`)
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
