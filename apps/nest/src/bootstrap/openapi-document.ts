import { ConfigService } from '@nestjs/config';
import type { NestNodeApplication } from '@nestjs/platform-node';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import type { AppEnv } from '../config/env.schema.js';
import { API_GLOBAL_PREFIX, joinOriginPath } from './api-prefix.js';

export function createOpenApiDocument({ app }: { app: NestNodeApplication }) {
  const env = app.get(ConfigService<AppEnv, true>);
  const config = new DocumentBuilder()
    .setTitle('Agentic JSON Resume')
    .setDescription('Firebase-authenticated product API')
    .setVersion('0.0.1')
    .addServer(
      joinOriginPath({
        origin: env.get('SERVER_URL', { infer: true }),
        path: API_GLOBAL_PREFIX,
      }),
    )
    .addBearerAuth()
    .addTag('meta')
    .addTag('auth')
    .addTag('waitlist')
    .addTag('credits')
    .addTag('sync')
    .build();

  return cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, config, { ignoreGlobalPrefix: true }),
  );
}
