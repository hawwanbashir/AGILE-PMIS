CREATE TABLE "MobileAccessToken" (
  "id" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "deviceLabel" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "lastUsedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MobileAccessToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MobileAccessToken_tokenHash_key" ON "MobileAccessToken"("tokenHash");
CREATE INDEX "MobileAccessToken_userId_expiresAt_idx" ON "MobileAccessToken"("userId", "expiresAt");
CREATE INDEX "MobileAccessToken_revokedAt_expiresAt_idx" ON "MobileAccessToken"("revokedAt", "expiresAt");
ALTER TABLE "MobileAccessToken" ADD CONSTRAINT "MobileAccessToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
