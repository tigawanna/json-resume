import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type HttpException,
} from "@nestjs/common";
import type { NodeRequest } from "@nestjs/platform-node";
import { user } from "@repo/db/postgres/schema/auth-schema";
import { eq } from "drizzle-orm";
import { DRIZZLE, type DrizzleDB } from "../../database/database.module.js";
import { FirebaseAdminService } from "../firebase/firebase-admin.service.js";
import { GatewayIdentityService } from "../gateway/gateway-identity.service.js";
import { IdentityService } from "../identity/identity.service.js";
import { ADMIN_BYPASS_SECRET, MOCK_AUTH } from "./auth.constants.js";
import { DEV_ADMIN_USER, matchesAdminBypassHeader } from "./dev-admin-bypass.js";
import type { UserWithRole } from "./utils.js";

export type RequestWithUser = NodeRequest & {
  user?: UserWithRole;
  authError?: HttpException;
};

export type ResolvedAuth = {
  user?: UserWithRole;
  error?: HttpException;
};

@Injectable()
export class CurrentUserResolver {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Inject(MOCK_AUTH) private readonly mockAuth: boolean,
    @Inject(ADMIN_BYPASS_SECRET) private readonly adminBypassSecret: string | undefined,
    private readonly firebase: FirebaseAdminService,
    private readonly gateway: GatewayIdentityService,
    private readonly identities: IdentityService,
  ) {}

  async resolve({
    request,
    allowGateway = true,
  }: {
    request: RequestWithUser;
    allowGateway?: boolean;
  }): Promise<ResolvedAuth> {
    if (
      matchesAdminBypassHeader({
        header: firstHeaderValue({ value: request.header("x-admin") }),
        secret: this.adminBypassSecret,
      })
    ) {
      return { user: DEV_ADMIN_USER };
    }
    if (this.mockAuth) return this.resolveMock({ request });
    return this.resolveFirebase({ request, allowGateway });
  }

  private async resolveFirebase({
    request,
    allowGateway,
  }: {
    request: RequestWithUser;
    allowGateway: boolean;
  }): Promise<ResolvedAuth> {
    const authorization = firstHeaderValue({ value: request.header("authorization") });
    const userinfo = firstHeaderValue({ value: request.header("x-apigateway-api-userinfo") });
    try {
      const gatewayIdentity = allowGateway
        ? await this.gateway.resolve({ authorization, userinfo })
        : null;
      const identity = gatewayIdentity ?? (await this.verifyFirebaseToken({ authorization }));
      if (!identity) return {};
      const current = await this.identities.resolveFirebaseIdentity(identity);
      return { user: current };
    } catch (error: unknown) {
      if (error instanceof ForbiddenException) return { error };
      return { error: new UnauthorizedException() };
    }
  }

  private async verifyFirebaseToken({ authorization }: { authorization: string | undefined }) {
    const token = bearerToken({ value: authorization });
    if (!token) return null;
    const decoded = await this.firebase.verifyIdToken({ token });
    return {
      uid: decoded.uid,
      email: decoded.email,
      displayName: decoded.name,
      emailVerified: decoded.email_verified === true,
    };
  }

  private async resolveMock({ request }: { request: RequestWithUser }): Promise<ResolvedAuth> {
    const userId = firstHeaderValue({ value: request.header("x-mock-user") })?.trim();
    if (!userId) return {};
    const [row] = await this.db.select().from(user).where(eq(user.id, userId)).limit(1);
    return row ? { user: row } : {};
  }
}

function firstHeaderValue({ value }: { value: string | string[] | undefined }) {
  return Array.isArray(value) ? value[0] : value;
}

function bearerToken({ value }: { value: string | undefined }) {
  const match = value?.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim();
}
