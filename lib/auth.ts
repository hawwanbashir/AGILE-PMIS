import { SignJWT, jwtVerify } from "jose";

const SESSION_COOKIE = "agilemis_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 8;

function getSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SECRET must be configured with at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

export type SessionUser = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  lgaId: string | null;
};

export async function createSessionToken(user: SessionUser) {
  return new SignJWT({
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    lgaId: user.lgaId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(getSecret());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      algorithms: ["HS256"],
    });
    if (
      typeof payload.sub !== "string" ||
      typeof payload.fullName !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.role !== "string"
    ) {
      return null;
    }
    return {
      id: payload.sub,
      fullName: payload.fullName,
      email: payload.email,
      role: payload.role,
      lgaId: typeof payload.lgaId === "string" ? payload.lgaId : null,
    };
  } catch {
    return null;
  }
}

export const sessionCookieName = SESSION_COOKIE;
export const sessionDurationSeconds = SESSION_DURATION_SECONDS;
