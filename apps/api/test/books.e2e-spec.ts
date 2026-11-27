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

  it('404 on unknown slug', async () => {
    const res = await request(app.getHttpServer()).get('/v1/books/nope').expect(404);
    expect(res.body.error).toMatchObject({ code: 'BOOK_NOT_FOUND', message: 'Ce livre est introuvable.' });
  });

  it('does not expose internal ids', async () => {
    const res = await request(app.getHttpServer()).get('/v1/books/les-impatientes').expect(200);
    expect(JSON.stringify(res.body)).not.toMatch(/"id"|bookId|storeId|createdAt/);
  });
});
