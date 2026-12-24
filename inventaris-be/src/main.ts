import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { RequestHandler } from 'express';
import * as helmetModule from 'helmet';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';

const helmet = (
  typeof (helmetModule as unknown as { default?: unknown }).default ===
  'function'
    ? (helmetModule as unknown as { default: () => RequestHandler }).default
    : (helmetModule as unknown as () => RequestHandler)
);

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(helmet());

  // Asal yang diizinkan dibaca dari env. Boleh lebih dari satu, dipisah koma.
  // Lokal: "http://localhost:5173". Produksi: domain Vercel.
  const corsOrigin = process.env.CORS_ORIGIN?.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({
    origin: corsOrigin?.length ? corsOrigin : 'http://localhost:5173',
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  // Render / Vercel menyuntikkan PORT lewat environment variable.
  const port = process.env.PORT ?? 3001;
  await app.listen(port);
}
void bootstrap();
