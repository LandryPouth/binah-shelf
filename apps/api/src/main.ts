// First: a production start missing a variable stops, naming each one (story 13-01).
import './common/config/startup-check.js';
// Then error reporting starts before anything else is loaded (story 14-01).
import './instrument.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp, frontendOrigins } from './app.setup.js';
import { AppLogger } from './common/logging/app-logger.js';

async function bootstrap() {
  // A missing DATABASE_URL is refused by PrismaService while the module boots.
  const app = configureApp(
    await NestFactory.create(AppModule, { bufferLogs: true }),
  );
  app.useLogger(new AppLogger());
  app.enableCors({
    origin: frontendOrigins(),
    credentials: true,
    exposedHeaders: ['x-request-id'],
  });
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 8000);
}
await bootstrap();
