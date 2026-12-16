import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { json, urlencoded } from 'express';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { corsOriginCallback, getAllowedCorsOrigins } from './common/cors';

function loadDotEnvIfNeeded(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'apps/server/.env'),
    path.resolve(__dirname, '../.env'),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
    break;
  }
}

async function bootstrap() {
  loadDotEnvIfNeeded();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  // Giới hạn rộng hơn mặc định (100kb) để nhận được tài liệu content tối đa 200KB
  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));
  app.setGlobalPrefix('api');
  // CORS chặt: chỉ origin web local hoặc domain trong CORS_ORIGIN (không wildcard).
  // Request không có Origin (curl/health) vẫn đi qua; origin lạ không nhận CORS header.
  app.enableCors({
    origin: corsOriginCallback,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'x-bridge-secret'],
  });
  const allowedOrigins = getAllowedCorsOrigins();
  console.log(`[CORS] Cho phép origin: ${allowedOrigins.join(', ')}`);

  const port = Number(process.env.PORT || 3001);
  await app.listen(port);
  console.log(`CLB AI Agent Office Backend listening on http://localhost:${port}/api`);
}

bootstrap();
