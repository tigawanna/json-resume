import { ConsoleLogger, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestNodeApplication } from '@nestjs/platform-node';
import { AppModule, ObserveInstrument } from './app.module.js';
import { configureApp } from './bootstrap/configure-app.js';
import {
  createHttpAdapter,
  nestHttpOptions,
} from './bootstrap/http-adapter.js';
import { drainAndClose } from './bootstrap/shutdown.js';
import type { AppEnv } from './config/env.schema.js';
import { ReadinessService } from './health/readiness.service.js';

const logger = new ConsoleLogger({
  json: true,
  logLevels: ['log', 'warn', 'error', 'fatal'],
  redact: [
    'password',
    'authorization',
    'cookie',
    'set-cookie',
    'secret',
    'token',
    'apiKey',
    'api_key',
    'api-key',
    'clientSecret',
    'accessToken',
    'refreshToken',
    'sessionToken',
    'connectionString',
    'x-admin',
    'ADMIN_BYPASS_SECRET',
    'BETTER_AUTH_SECRET',
    'GITHUB_CLIENT_SECRET',
    'OBSERVE_APP_SECRET',
    'POSTGRES_URL',
  ],
});

async function bootstrap({ logger }: { logger: ConsoleLogger }) {
  const app = await NestFactory.create<NestNodeApplication>(
    AppModule,
    createHttpAdapter(),
    {
      instrument: ObserveInstrument,
      logger,
      ...nestHttpOptions,
    },
  );
  await configureApp({ app });
  const readiness = app.get(ReadinessService);

  // Hold idle sockets longer than a load balancer's idle timeout (ALB: 60 s).
  const server = app.getHttpServer();
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  let shuttingDown = false;
  const shutdown = async ({ signal }: { signal: NodeJS.Signals }) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const closing = drainAndClose({
      markShuttingDown: () => readiness.markShuttingDown(),
      close: () => app.close(),
    });
    const bootstrapLogger = new Logger('Bootstrap');
    const forceExit = setTimeout(() => {
      bootstrapLogger.error(`${signal} shutdown timed out`);
      process.exit(1);
    }, 8_000);
    forceExit.unref();
    bootstrapLogger.log(`Received ${signal}, shutting down`);
    try {
      await closing;
      clearTimeout(forceExit);
      process.exitCode = 0;
    } catch (error: unknown) {
      clearTimeout(forceExit);
      bootstrapLogger.error('Shutdown failed', { error });
      process.exit(1);
    }
  };
  process.once('SIGTERM', () => void shutdown({ signal: 'SIGTERM' }));
  process.once('SIGINT', () => void shutdown({ signal: 'SIGINT' }));

  const config = app.get(ConfigService<AppEnv, true>);
  if (
    config.get('NODE_ENV', { infer: true }) === 'production' &&
    config.get('CREDITS_ENABLED', { infer: true }) !== 'true'
  )
    new Logger('Bootstrap').warn(
      'CREDITS_ENABLED is not "true": resume charges are disabled in production',
    );

  await app.listen(config.get('PORT', { infer: true }));
}

await bootstrap({ logger }).catch((error: unknown) => {
  logger.error('Application failed to start', { error });
  process.exitCode = 1;
});
