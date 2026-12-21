# Secure first administrator setup

AGILEMIS staging currently has no user accounts. The one-time endpoint `POST /api/auth/bootstrap-admin` creates the first active `SUPER_ADMIN` only while the User table is completely empty.

## Required deployment environment variables

- `AUTH_SECRET`: random secret of at least 32 characters, used for session signing.
- `AGILEMIS_BOOTSTRAP_TOKEN`: a separate random secret of at least 32 characters. Do not reuse AUTH_SECRET.

Set both in the staging deployment environment only. Do not commit them or share them in chat.

## Create the first administrator

Send a POST request to the staging app's `/api/auth/bootstrap-admin` endpoint with:
- Header: `x-agilemis-bootstrap-token: <your AGILEMIS_BOOTSTRAP_TOKEN>`
- JSON body: `{"fullName":"Your administrator name","email":"admin@example.org","password":"a unique password of at least 12 characters" }`

Use your own administrator email and a unique password. Run this from a trusted computer; do not put the token or password into a public script, repository, or support ticket.

## After success

1. Sign in at `/login`.
2. Immediately remove `AGILEMIS_BOOTSTRAP_TOKEN` from the staging deployment environment and redeploy.
3. Keep `AUTH_SECRET` configured; do not remove it.
4. Create named accounts for other staff using the Users screen. Avoid shared accounts.

The endpoint uses a database advisory lock and refuses creation if any user already exists. It does not return or log the password or token.
