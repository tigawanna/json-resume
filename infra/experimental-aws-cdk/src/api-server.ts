import type { Type } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NodeAdapter, type NestNodeApplication } from "@nestjs/platform-node";
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import "reflect-metadata";
import { gatewayResultFromNestInject, nestInjectFromGatewayEvent } from "./gateway-event.js";
import { loadSecretsIntoEnv } from "./secrets.js";

type NestLambdaApp = NestNodeApplication;

async function loadNestBootstrap() {
  const appModulePath = "nest/app.module.js";
  const configurePath = "nest/bootstrap/configure-app.js";
  const adapterPath = "nest/bootstrap/http-adapter.js";
  const [{ AppModule }, { configureApp }, adapters] = await Promise.all([
    import(appModulePath) as Promise<{ AppModule: Type<unknown> }>,
    import(configurePath) as Promise<{
      configureApp: (args: { app: NestNodeApplication }) => Promise<void>;
    }>,
    import(adapterPath) as Promise<{
      createHttpAdapter: () => NodeAdapter;
      nestHttpOptions: { bodyParser: false };
    }>,
  ]);
  return { AppModule, configureApp, ...adapters };
}

async function createNestApp(): Promise<NestLambdaApp> {
  await loadSecretsIntoEnv();
  const { AppModule, configureApp, createHttpAdapter, nestHttpOptions } = await loadNestBootstrap();
  const app = await NestFactory.create<NestNodeApplication>(AppModule, createHttpAdapter(), {
    ...nestHttpOptions,
  });
  await configureApp({ app });
  await app.init();
  return app;
}

let ready: Promise<NestLambdaApp> | undefined;

/** API Gateway HTTP API (payload v2) to the Nest app from `apps/nest`. */
export async function handler({
  event,
}: {
  event: APIGatewayProxyEventV2;
}): Promise<APIGatewayProxyStructuredResultV2> {
  ready ??= createNestApp();
  const app = await ready;
  const response = await app.inject(nestInjectFromGatewayEvent({ event }));
  return gatewayResultFromNestInject({ response });
}
