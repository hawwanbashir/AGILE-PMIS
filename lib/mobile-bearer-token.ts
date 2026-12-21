export function parseMobileBearerToken(authorization: string | null): string | null {
  if (authorization === null) return null;
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!match || match[1].length > 256) return null;
  return match[1];
}
