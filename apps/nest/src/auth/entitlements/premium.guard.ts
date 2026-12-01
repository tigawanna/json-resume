import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { UserWithRole } from '../helpers/utils.js';
import { EntitlementsService } from './entitlements.service.js';

@Injectable()
export class PremiumGuard implements CanActivate {
  constructor(private readonly entitlements: EntitlementsService) {}

  async canActivate(context: ExecutionContext) {
    const request = context
      .switchToHttp()
      .getRequest<{ user?: UserWithRole }>();
    const user = request.user;
    if (!user?.emailVerified) {
      throw new ForbiddenException({
        message: 'Verified email required',
        code: 'EMAIL_UNVERIFIED',
      });
    }
    if (!(await this.entitlements.hasPremium({ userId: user.id }))) {
      throw new ForbiddenException({
        message: 'Premium access required',
        code: 'PREMIUM_REQUIRED',
      });
    }
    return true;
  }
}
