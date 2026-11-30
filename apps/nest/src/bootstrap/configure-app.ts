import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import type { NestNodeApplication } from "@nestjs/platform-node";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { apiReference } from "@scalar/nestjs-api-reference";
import { cleanupOpenApiDoc, ZodSerializerInterceptor, ZodValidationPipe } from "nestjs-zod";
import type { AppEnv } from "../config/env.schema.js";
import { API_GLOBAL_PREFIX, joinOriginPath } from "./api-prefix.js";

export async function configureApp({ app }: { app: NestNodeApplication }) {
  const env = app.get(ConfigService<AppEnv, true>);
  app.setGlobalPrefix(API_GLOBAL_PREFIX, { exclude: ["health", "ready"] });
  app.enableCors({
    origin: env.get("TRUSTED_ORIGINS", { infer: true }),
    credentials: true,
  });
  app.useBodyParser("json", { limit: "1mb", type: shouldParseBody });
  app.useBodyParser("urlencoded", { limit: "1mb", extended: true, type: shouldParseBody });
  app.useGlobalPipes(new ZodValidationPipe());
  app.useGlobalInterceptors(new ZodSerializerInterceptor(app.get(Reflector)));

  const config = new DocumentBuilder()
    .setTitle("Agentic JSON Resume")
    .setDescription("Firebase-authenticated product API")
    .setVersion("0.0.1")
    .addServer(
      joinOriginPath({
        origin: env.get("SERVER_URL", { infer: true }),
        path: API_GLOBAL_PREFIX,
      }),
    )
    .addBearerAuth()
    .addTag("meta")
    .addTag("auth")
    .addTag("waitlist")
    .addTag("credits")
    .addTag("sync")
    .build();

  const document = () =>
    cleanupOpenApiDoc(SwaggerModule.createDocument(app, config, { ignoreGlobalPrefix: true }));
  SwaggerModule.setup("docs", app, document, {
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
  return !request.url?.startsWith("/api/ai/");
}
