import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { NestNodeApplication } from '@nestjs/platform-node';
import { SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import type { AppEnv } from '../config/env.schema.js';
import { API_GLOBAL_PREFIX } from './api-prefix.js';
import { createOpenApiDocument } from './openapi-document.js';

export async function configureApp({ app }: { app: NestNodeApplication }) {
  const env = app.get(ConfigService<AppEnv, true>);
  app.setGlobalPrefix(API_GLOBAL_PREFIX, { exclude: ['health', 'ready'] });
  app.enableCors({
    origin: env.get('TRUSTED_ORIGINS', { infer: true }),
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Accept',
      'X-Requested-With',
      'X-Firebase-AppCheck',
      'X-Run-Id',
    ],
  });
  app.useBodyParser('json', { limit: '1mb', type: shouldParseBody });
  app.useBodyParser('urlencoded', {
    limit: '1mb',
    extended: true,
    type: shouldParseBody,
  });
  app.useGlobalPipes(new ZodValidationPipe());
  app.useGlobalInterceptors(new ZodSerializerInterceptor(app.get(Reflector)));

  const document = () => createOpenApiDocument({ app });
  SwaggerModule.setup('docs', app, document, {
    ui: false,
    useGlobalPrefix: true,
  });
  app.use(
    `/${API_GLOBAL_PREFIX}/docs`,
    apiReference({
      url: `/${API_GLOBAL_PREFIX}/docs-json`,
    }),
  );
}

function shouldParseBody(request: { url?: string }) {
  return !request.url?.startsWith('/api/ai/');
}
