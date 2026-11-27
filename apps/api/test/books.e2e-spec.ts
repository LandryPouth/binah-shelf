import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('GET /v1/books/:slug', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('seed exists: the seeded book is in the database with its listing', async () => {
    const prisma = app.get(PrismaService);
    const book = await prisma.book.findUnique({
      where: { slug: 'les-impatientes' },
      include: { listings: { include: { store: true } } },
    });
    expect(book?.title).toBe('Les Impatientes');
    expect(book?.listings).toHaveLength(1);
    expect(book?.listings[0]?.store.name).toBe('Page 237');
  });

  it('returns the seeded book with its listing', async () => {
    const res = await request(app.getHttpServer()).get('/v1/books/les-impatientes').expect(200);
    expect(res.body).toEqual({
      slug: 'les-impatientes',
      title: 'Les Impatientes',
      author: 'Djaïli Amadou Amal',
      isbn: null,
      listing: {
        store: { slug: 'page-237', name: 'Page 237', district: 'Bastos' },
        priceXaf: 7500,
        condition: 'NEW',
        quantity: 3,
      },
    });
  });

  it('prefers a listing with stock over an older sold-out one', async () => {
    const prisma = app.get(PrismaService);
    const slug = 'e2e-stock-choice';
    const book = await prisma.book.create({ data: { slug, title: 'Choix du stock', author: 'Test' } });
    const soldOut = await prisma.store.create({ data: { slug: `${slug}-a`, name: 'Épuisée', district: 'Mvog-Ada' } });
    const inStock = await prisma.store.create({ data: { slug: `${slug}-b`, name: 'En stock', district: 'Essos' } });
    try {
      await prisma.listing.create({
        data: { bookId: book.id, storeId: soldOut.id, priceXaf: 5000, condition: 'GOOD', quantity: 0, createdAt: new Date('2026-01-01') },
      });
      await prisma.listing.create({
        data: { bookId: book.id, storeId: inStock.id, priceXaf: 6000, condition: 'NEW', quantity: 2, createdAt: new Date('2026-02-01') },
      });
      const res = await request(app.getHttpServer()).get(`/v1/books/${slug}`).expect(200);
      expect(res.body.listing.store.name).toBe('En stock');
      expect(res.body.listing.quantity).toBe(2);
    } finally {
      await prisma.listing.deleteMany({ where: { bookId: book.id } });
      await prisma.book.delete({ where: { id: book.id } });
      await prisma.store.deleteMany({ where: { id: { in: [soldOut.id, inStock.id] } } });
    }
  });

  it('404 on unknown slug', async () => {
    const res = await request(app.getHttpServer()).get('/v1/books/nope').expect(404);
    expect(res.body.error).toMatchObject({ code: 'BOOK_NOT_FOUND', message: 'Ce livre est introuvable.' });
  });

  it('does not expose internal ids', async () => {
    const res = await request(app.getHttpServer()).get('/v1/books/les-impatientes').expect(200);
    expect(JSON.stringify(res.body)).not.toMatch(/"id"|bookId|storeId|createdAt/);
  });
});
