import {
  createParamDecorator,
  SetMetadata,
  type ExecutionContext,
} from '@nestjs/common';
import { IS_PUBLIC, ROLES, SKIP_CSRF } from './auth.constants.js';
import type { AuthSession, UserWithRole } from './utils.js';

export const Public = () => SetMetadata(IS_PUBLIC, true);

export const Roles = ({ roles }: { roles: string[] }) =>
  SetMetadata(ROLES, roles);

/** Only for handlers that implement an equivalent strict Origin check themselves. */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const request = context.switchToHttp().getRequest<{ user?: UserWithRole }>();
    return request.user;
  },
);

export const CurrentSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const request = context
      .switchToHttp()
      .getRequest<{ session?: AuthSession }>();
    return request.session;
  },
);
