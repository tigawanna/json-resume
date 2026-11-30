import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import type { AppEnv } from "../../config/env.schema.js";

const userinfoSchema = z.object({
  sub: z.string().min(1),
  email: z.string().optional(),
  name: z.string().optional(),
  email_verified: z.boolean().optional(),
  aud: z.string().min(1),
  iss: z.string().min(1),
  exp: z.number().int(),
});

export type GatewayIdentity = {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
};

@Injectable()
export class GatewayIdentityService {
  private readonly client = new OAuth2Client();

  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  async resolve({
    authorization,
    userinfo,
  }: {
    authorization: string | undefined;
    userinfo: string | undefined;
  }): Promise<GatewayIdentity | null> {
    if (!userinfo) return null;
    const token = bearerToken({ value: authorization });
    if (!token) throw new UnauthorizedException("Gateway identity is missing");
    const audience = this.config.get("GATEWAY_BACKEND_AUDIENCE", { infer: true });
    const serviceAccount = this.config.get("GATEWAY_SERVICE_ACCOUNT_EMAIL", { infer: true });
    if (!audience || !serviceAccount)
      throw new UnauthorizedException("Gateway identity is not configured");

    const ticket = await this.client.verifyIdToken({ idToken: token, audience });
    const googlePayload = ticket.getPayload();
    if (googlePayload?.email !== serviceAccount || googlePayload.email_verified !== true) {
      throw new UnauthorizedException("Gateway identity is invalid");
    }

    const payload = parseUserinfo({ value: userinfo });
    const projectId = this.config.get("FIREBASE_PROJECT_ID", { infer: true });
    if (!projectId || payload.aud !== projectId) {
      throw new UnauthorizedException("Gateway user audience is invalid");
    }
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      throw new UnauthorizedException("Gateway user issuer is invalid");
    }
    if (payload.exp * 1000 <= Date.now()) {
      throw new UnauthorizedException("Gateway user token is expired");
    }
    return {
      uid: payload.sub,
      email: payload.email ?? null,
      displayName: payload.name ?? null,
      emailVerified: payload.email_verified === true,
    };
  }
}

function parseUserinfo({ value }: { value: string }) {
  try {
    const decoded = Buffer.from(value, "base64url").toString("utf8");
    return userinfoSchema.parse(JSON.parse(decoded));
  } catch {
    throw new UnauthorizedException("Gateway user info is invalid");
  }
}

function bearerToken({ value }: { value: string | undefined }) {
  const match = value?.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim();
}
