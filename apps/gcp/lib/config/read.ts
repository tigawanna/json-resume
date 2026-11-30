import type * as pulumi from "@pulumi/pulumi";

type StringInput = { config: pulumi.Config; key: string; fallback?: string };
type BooleanInput = { config: pulumi.Config; key: string; fallback: boolean };
type NumberInput = {
  config: pulumi.Config;
  key: string;
  fallback: number;
  minimum: number;
  maximum?: number;
};

export function readString({ config, key, fallback }: StringInput) {
  const value = config.get(key) ?? fallback;
  if (!value?.trim()) throw new Error(`Missing gcp:${key}`);
  return value.trim();
}

export function readOptionalString({ config, key }: { config: pulumi.Config; key: string }) {
  const value = config.get(key)?.trim();
  return value || undefined;
}

export function readBoolean({ config, key, fallback }: BooleanInput) {
  const value = config.get(key) ?? String(fallback);
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`gcp:${key} must be true or false`);
}

export function readNumber({ config, key, fallback, minimum, maximum }: NumberInput) {
  const value = Number(config.get(key) ?? fallback);
  if (!Number.isFinite(value) || value < minimum || (maximum !== undefined && value > maximum)) {
    throw new Error(`gcp:${key} is outside the allowed range`);
  }
  return value;
}

export function readInteger({ config, key, fallback, minimum, maximum }: NumberInput) {
  const value = readNumber({ config, key, fallback, minimum, maximum });
  if (!Number.isInteger(value)) throw new Error(`gcp:${key} must be an integer`);
  return value;
}

export function readHttpsUrl({ config, key }: { config: pulumi.Config; key: string }) {
  const value = readString({ config, key });
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error(`gcp:${key} must be an HTTPS URL without credentials`);
  }
  return url.toString().replace(/\/$/, "");
}

export function readHttpUrl({ config, key }: { config: pulumi.Config; key: string }) {
  const value = readString({ config, key });
  const url = new URL(value);
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) {
    throw new Error(`gcp:${key} must be an HTTP(S) URL without credentials`);
  }
  return url.toString().replace(/\/$/, "");
}

export function readPathPrefix({ config, key }: { config: pulumi.Config; key: string }) {
  const value = readOptionalString({ config, key });
  if (!value) return undefined;
  if (!value.startsWith("/") || value === "/") throw new Error(`gcp:${key} must start with /`);
  return value.replace(/\/$/, "");
}
