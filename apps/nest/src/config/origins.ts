export function splitOrigins({ value }: { value: string | undefined }) {
  if (!value) return [];
  return value.split(',');
}

export function toOrigin({ value }: { value: string }): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

export function uniqueOrigins({
  origins,
}: {
  origins: Array<string | undefined>;
}) {
  const unique = new Set<string>();
  for (const value of origins) {
    const trimmed = value?.trim();
    if (!trimmed) continue;
    unique.add(toOrigin({ value: trimmed }) ?? trimmed);
  }
  return [...unique];
}
