import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { AppEnv } from '../../config/env.schema.js';
import { assertCsrfProtection } from '../security/csrf.js';
import { IS_PUBLIC, ROLES, SKIP_CSRF } from './auth.constants.js';
import {
  CurrentUserResolver,
  type RequestWithUser,
} from './current-user.resolver.js';
import { hasRole } from './utils.js';

@Injectable()
export class AppAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly users: CurrentUserResolver,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  /** Attach the signed-in user, then allow public routes or enforce auth, ban, and role. */
  async canActivate(executionContext: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      executionContext.getHandler(),
      executionContext.getClass(),
    ]);
    const request = executionContext
      .switchToHttp()
      .getRequest<RequestWithUser>();
    const skipCsrf = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF, [
      executionContext.getHandler(),
      executionContext.getClass(),
    ]);
    if (!skipCsrf) {
      assertCsrfProtection({
        request,
        trustedOrigins: this.config.get('TRUSTED_ORIGINS', { infer: true }),
      });
    }

    // Always allow a verified Gateway hop. `@Public()` AI routes still need
    // `CurrentUser` behind API Gateway: Authorization is the Gateway SA token,
    // Firebase identity is `X-Apigateway-Api-Userinfo`. Skipping gateway on
    // public routes left `current` empty and AI returned 401.
    const current = await this.users.resolve({ request });
    if (current.user) request.user = current.user;
    if (current.error) request.authError = current.error;
    if (isPublic) return true;
    if (current.error) throw current.error;
    if (!current.user) throw new UnauthorizedException();
    if (current.user.banned) throw new ForbiddenException('Account is banned');
    const required = this.reflector.getAllAndOverride<string[] | undefined>(
      ROLES,
      [executionContext.getHandler(), executionContext.getClass()],
    );
    if (required && !hasRole({ role: current.user.role, required })) {
      throw new ForbiddenException('Admin access required');
    }
    return true;
  }
}
