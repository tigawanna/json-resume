import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { EntitlementsService } from './entitlements.service.js';
import { PremiumGuard } from './premium.guard.js';

function httpContext({
  user,
}: {
  user?: { id: string; emailVerified: boolean };
}) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  };
}

async function createGuard() {
  const hasPremium = vi.fn(async () => true);
  const moduleRef = await Test.createTestingModule({
    providers: [
      PremiumGuard,
      { provide: EntitlementsService, useValue: { hasPremium } },
    ],
  }).compile();
  return { premium: moduleRef.get(PremiumGuard), hasPremium };
}

describe('PremiumGuard', () => {
  it('rejects an unverified account before reading entitlements', async () => {
    const { premium, hasPremium } = await createGuard();

    await expect(
      premium.canActivate(
        httpContext({ user: { id: 'user-1', emailVerified: false } }) as never,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(hasPremium).not.toHaveBeenCalled();
  });

  it('allows a verified premium account', async () => {
    const { premium } = await createGuard();

    await expect(
      premium.canActivate(
        httpContext({ user: { id: 'user-1', emailVerified: true } }) as never,
      ),
    ).resolves.toBe(true);
  });
});
