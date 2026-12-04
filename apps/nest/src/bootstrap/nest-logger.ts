import { ConsoleLogger } from '@nestjs/common';

const redact = [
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
  'GITHUB_CLIENT_SECRET',
  'OBSERVE_APP_SECRET',
  'POSTGRES_URL',
];

export function createNestLogger({ nodeEnv }: { nodeEnv: string | undefined }) {
  const isProduction = nodeEnv === 'production';
  return new ConsoleLogger({
    json: isProduction,
    colors: !isProduction,
    logLevels: isProduction
      ? ['log', 'warn', 'error', 'fatal']
      : ['log', 'error', 'warn', 'debug', 'verbose'],
    redact,
  });
}
