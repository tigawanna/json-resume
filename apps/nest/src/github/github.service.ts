import { BadGatewayException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { AppEnv } from '../config/env.schema.js';
import { buildGithubSearchQuery } from './github-search-query.js';
import { githubRepoSchema, type GithubSearchParams } from './github.dto.js';

const githubUserSchema = z.object({ login: z.string() });
const githubSearchResponseSchema = z.object({
  items: z.array(githubRepoSchema),
  total_count: z.number(),
  incomplete_results: z.boolean(),
});

async function readGithubJson<T>({
  response,
  schema,
}: {
  response: Response;
  schema: z.ZodType<T>;
}): Promise<T> {
  if (!response.ok) throw new BadGatewayException('GitHub request failed');
  try {
    return schema.parse(await response.json());
  } catch {
    throw new BadGatewayException('GitHub returned an invalid response');
  }
}

@Injectable()
export class GithubService {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  async listRepositories({ userId: _userId }: { userId: string }) {
    const token = this.accessToken();
    if (!token) return { repos: [], hasToken: false };

    const response = await fetch(
      `${this.githubOrigin()}/user/repos?per_page=100&sort=updated&direction=desc`,
      { headers: this.headers(token) },
    );
    const repos = await readGithubJson({
      response,
      schema: z.array(githubRepoSchema),
    });
    return { repos, hasToken: true };
  }

  async searchRepositories({
    userId: _userId,
    params,
  }: {
    userId: string;
    params: GithubSearchParams;
  }) {
    const token = this.accessToken();
    if (!token) {
      return {
        repos: [],
        totalCount: 0,
        incompleteResults: false,
        hasToken: false,
      };
    }

    const userResponse = await fetch(`${this.githubOrigin()}/user`, {
      headers: this.headers(token),
    });
    const user = await readGithubJson({
      response: userResponse,
      schema: githubUserSchema,
    });
    const search = new URLSearchParams({
      q: buildGithubSearchQuery({ login: user.login, params }),
      per_page: '100',
      order: params.order,
    });
    if (params.sort !== 'best-match') search.set('sort', params.sort);
    const response = await fetch(
      `${this.githubOrigin()}/search/repositories?${search}`,
      {
        headers: this.headers(token),
      },
    );
    const result = await readGithubJson({
      response,
      schema: githubSearchResponseSchema,
    });
    return {
      repos: result.items,
      totalCount: result.total_count,
      incompleteResults: result.incomplete_results,
      hasToken: true,
    };
  }

  /** Firebase GitHub sign-in does not store a REST token. */
  private accessToken(): string | null {
    return null;
  }

  private githubOrigin() {
    return this.config
      .get('GITHUB_API_BASE_URL', { infer: true })
      .replace(/\/+$/, '');
  }

  private headers(token: string) {
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
  }
}
