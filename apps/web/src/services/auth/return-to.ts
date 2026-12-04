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

/** Split a sanitized returnTo into TanStack `to` + `hash` so fragments survive login. */
export function returnToNavigate({ value }: { value: string | undefined }): {
  to: string;
  hash: string | undefined;
} {
  const url = new URL(sanitizeReturnTo({ value }), SAFE_RETURN_ORIGIN);
  const hash = url.hash.replace(/^#/, "");
  return {
    to: url.pathname || "/",
    hash: hash === "" ? undefined : hash,
  };
}

export function hrefFromRouterLocation({
  pathname,
  searchStr,
  hash,
}: {
  pathname: string;
  searchStr: string;
  hash: string;
}): string {
  const query = searchStr === "" || searchStr.startsWith("?") ? searchStr : `?${searchStr}`;
  let fragment = "";
  if (hash !== "") {
    fragment = hash.startsWith("#") ? hash : `#${hash}`;
  }
  return sanitizeReturnTo({ value: `${pathname}${query}${fragment}` });
}
