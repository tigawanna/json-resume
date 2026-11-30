import { Injectable } from "@nestjs/common";

export type ApiKeyPermissionCheck = Record<string, string[]>;

export type ApiKeyAuthResult = {
  userId: string;
  keyId: string;
  name: string | null;
};

@Injectable()
export class AgenticAuthService {
  /** External agentic keys are disabled until the post-Better-Auth key system lands. */
  async authenticate(_input: {
    headers: Headers;
    permissions: ApiKeyPermissionCheck;
  }): Promise<ApiKeyAuthResult | null> {
    return null;
  }
}
