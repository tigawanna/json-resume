import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type HttpException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { NodeRequest } from "@nestjs/platform-node";
import { user } from "@repo/db/postgres/schema/auth-schema";
import { AuthService } from "@thallesp/nestjs-better-auth";
import { eq } from "drizzle-orm";
import { DRIZZLE, type DrizzleDB } from "../../database/database.module.js";
import type { AppEnv } from "../../config/env.schema.js";
import type { Auth } from "../better-auth/create-auth.js";
import { FirebaseAdminService } from "../firebase/firebase-admin.service.js";
import { IdentityService } from "../identity/identity.service.js";
import { ADMIN_BYPASS_SECRET, MOCK_AUTH } from "./auth.constants.js";
import { DEV_ADMIN_USER, matchesAdminBypassHeader } from "./dev-admin-bypass.js";
import type { AuthSession, UserWithRole } from "./utils.js";

export type RequestWithUser = NodeRequest & {
  user?: UserWithRole;
  session?: AuthSession;
  authError?: HttpException;
};

export type ResolvedAuth = {
  user?: UserWithRole;
  session?: AuthSession;
  error?: HttpException;
};

@Injectable()
export class CurrentUserResolver {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService<Auth>,
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Inject(MOCK_AUTH) private readonly mockAuth: boolean,
    @Inject(ADMIN_BYPASS_SECRET) private readonly adminBypassSecret: string | undefined,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly firebase: FirebaseAdminService,
    private readonly identities: IdentityService,
  ) {}

  async resolve({ request }: { request: RequestWithUser }): Promise<ResolvedAuth> {
    if (
      matchesAdminBypassHeader({
        header: firstHeaderValue({ value: request.header("x-admin") }),
        secret: this.adminBypassSecret,
      })
    ) {
      return { user: DEV_ADMIN_USER };
    }
    if (this.mockAuth) return this.resolveMock({ request });
    if (this.config.get("AUTH_PROVIDER", { infer: true }) === "firebase") {
      return this.resolveFirebase({ request });
    }
    return this.resolveBetterAuth({ request });
  }

  private async resolveBetterAuth({
    request,
  }: {
    request: RequestWithUser;
  }): Promise<ResolvedAuth> {
    try {
      const session = await this.auth.api.getSession({
        headers: requestToFetchHeaders({ request }),
      });
      if (!session) return {};
      return { user: mapSessionUser({ sessionUser: session.user }), session };
    } catch {
      return { error: new UnauthorizedException() };
    }
  }

  private async resolveFirebase({ request }: { request: RequestWithUser }): Promise<ResolvedAuth> {
    const token = bearerToken({ value: request.header("authorization") });
    if (!token) return {};
    let decoded: Awaited<ReturnType<FirebaseAdminService["verifyIdToken"]>>;
    try {
      decoded = await this.firebase.verifyIdToken({ token });
    } catch {
      return { error: new UnauthorizedException() };
    }
    try {
      const current = await this.identities.resolveFirebaseIdentity({
        uid: decoded.uid,
        email: decoded.email,
        displayName: decoded.name,
        emailVerified: decoded.email_verified === true,
      });
      return { user: current };
    } catch (error: unknown) {
      if (error instanceof ForbiddenException) return { error };
      return { error: new UnauthorizedException() };
    }
  }

  private async resolveMock({ request }: { request: RequestWithUser }): Promise<ResolvedAuth> {
    const userId = firstHeaderValue({ value: request.header("x-mock-user") })?.trim();
    if (!userId) return {};
    const [row] = await this.db.select().from(user).where(eq(user.id, userId)).limit(1);
    return row ? { user: row } : {};
  }
}

function mapSessionUser({ sessionUser }: { sessionUser: AuthSession["user"] }): UserWithRole {
  return {
    id: sessionUser.id,
    name: sessionUser.name,
    email: sessionUser.email,
    emailVerified: sessionUser.emailVerified,
    image: sessionUser.image ?? null,
    createdAt: sessionUser.createdAt,
    updatedAt: sessionUser.updatedAt,
    role: sessionUser.role ?? null,
    banned: sessionUser.banned ?? null,
    banReason: sessionUser.banReason ?? null,
    banExpires: sessionUser.banExpires ?? null,
  };
}

function firstHeaderValue({ value }: { value: string | string[] | undefined }) {
  return Array.isArray(value) ? value[0] : value;
}

function bearerToken({ value }: { value: string | string[] | undefined }) {
  const header = firstHeaderValue({ value });
  const match = header?.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim();
}

function requestToFetchHeaders({ request }: { request: NodeRequest }) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (typeof value === "string") headers.set(key, value);
    if (Array.isArray(value)) headers.set(key, value.join(", "));
  }
  return headers;
}
