import { PrismaPg } from '@prisma/adapter-pg';
import { BookCondition, PrismaClient } from '../src/generated/prisma/client.js';

/** Development seed: one bookshop, one book, one listing. Idempotent (upserts by slug). */
async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is missing');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const store = await prisma.store.upsert({
      where: { slug: 'page-237' },
      update: { name: 'Page 237', district: 'Bastos' },
      create: { slug: 'page-237', name: 'Page 237', district: 'Bastos' },
    });
    const book = await prisma.book.upsert({
      where: { slug: 'les-impatientes' },
      update: { title: 'Les Impatientes', author: 'Djaïli Amadou Amal' },
      create: { slug: 'les-impatientes', title: 'Les Impatientes', author: 'Djaïli Amadou Amal' },
    });
    const existing = await prisma.listing.findFirst({ where: { bookId: book.id, storeId: store.id } });
    const listing = { priceXaf: 7500, condition: BookCondition.NEW, quantity: 3 };
    if (existing) {
      await prisma.listing.update({ where: { id: existing.id }, data: listing });
    } else {
      await prisma.listing.create({ data: { ...listing, bookId: book.id, storeId: store.id } });
    }
    console.log('seed: Les Impatientes at Page 237 (7 500 F, new, 3 in stock)');
  } finally {
    await prisma.$disconnect();
  }
}

await main();
