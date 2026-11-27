import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { AppLogger } from './common/logging/app-logger.js';

async function bootstrap() {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is missing: copy apps/api/.env.example to apps/api/.env',
    );
  }
  const app = configureApp(
    await NestFactory.create(AppModule, { bufferLogs: true }),
  );
  app.useLogger(new AppLogger());
  app.enableCors({
    origin: (process.env.FRONTEND_URL ?? 'http://localhost:3000').split(','),
    credentials: true,
    exposedHeaders: ['x-request-id'],
  });
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 8000);
}
await bootstrap();
