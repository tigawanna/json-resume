const SAFE_RETURN_ORIGIN = "https://auth-return.invalid";

/** Only same-origin relative paths may be used as post-login destinations. */
export function sanitizeReturnTo({ value }: { value: string | undefined }): string {
  const candidate = value?.trim();
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//")) return "/";
  if (candidate.includes("\\")) return "/";

  try {
    const url = new URL(candidate, SAFE_RETURN_ORIGIN);
    if (url.origin !== SAFE_RETURN_ORIGIN) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
