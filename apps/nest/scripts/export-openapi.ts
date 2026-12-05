import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

if (process.env.SKIP_OPENAPI_EXPORT === '1') process.exit(0);
if (!process.env.NODE_ENV) process.env.NODE_ENV = 'test';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(scriptDir, '..');
const distMain = resolve(appDir, 'dist/app.module.js');
const defaultOut = resolve(appDir, '../../infra/gcp/nest.openapi.json');

async function exportOpenApi() {
  const { access } = await import('node:fs/promises');
  await access(distMain).catch(() => {
    throw new Error(
      'apps/nest/dist is missing; run nest build before openapi:export',
    );
  });

  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import(pathToFileURL(distMain).href);
  const { configureApp } = await import(
    pathToFileURL(resolve(appDir, 'dist/bootstrap/configure-app.js')).href
  );
  const { createOpenApiDocument } = await import(
    pathToFileURL(resolve(appDir, 'dist/bootstrap/openapi-document.js')).href
  );
  const { createHttpAdapter, nestHttpOptions } = await import(
    pathToFileURL(resolve(appDir, 'dist/bootstrap/http-adapter.js')).href
  );

  const app = await NestFactory.create(AppModule, createHttpAdapter(), {
    logger: false,
    ...nestHttpOptions,
  });
  await configureApp({ app });
  const document = createOpenApiDocument({ app });
  const outPath = process.env.OPENAPI_OUT ?? defaultOut;
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(document, null, 2)}\n`);
  await app.close();
  process.stdout.write(`${outPath}\n`);
}

await exportOpenApi();
