import type { Certificates } from "google-auth-library";

const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export type PushTokenClient = {
  getFederatedSignonCertsAsync(): Promise<{ certs: Certificates }>;
  verifySignedJwtWithCertsAsync(
    token: string,
    certs: Certificates,
    audience: string,
    issuers: string[],
  ): Promise<{ getPayload(): { email?: unknown; email_verified?: unknown } | undefined }>;
};

export async function verifyPushToken({
  authorization,
  client,
  audience,
  email,
}: {
  authorization: string | undefined;
  client: PushTokenClient;
  audience: string;
  email: string;
}) {
  const match = /^Bearer ([^\s]+)$/.exec(authorization ?? "");
  const token = match?.[1];
  if (!token) throw new Error("Missing bearer token");

  const { certs } = await client.getFederatedSignonCertsAsync();
  const ticket = await client.verifySignedJwtWithCertsAsync(token, certs, audience, ISSUERS);
  const payload = ticket.getPayload();
  if (!payload || payload.email !== email || payload.email_verified !== true) {
    throw new Error("Unexpected Pub/Sub push identity");
  }
}
