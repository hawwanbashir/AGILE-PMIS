# AGILEMIS Mobile (Expo)

The first online mobile client is implemented as an Expo / React Native TypeScript app.

## Current mobile scope

- Staff sign-in through `POST /api/mobile/auth/login`.
- Bearer token stored using Expo SecureStore (not AsyncStorage or plaintext files).
- Authenticated profile validation through `GET /api/mobile/auth/me`.
- Sign-out and server-side token revocation through `POST /api/mobile/auth/logout`.
- Current role and LGA assignment displayed from the server.
- LGA- and school-scoped monitoring visit submission with findings and recommendations.
- Recent monitoring visit register, subject to the user's `monitoring.read` permission.
- LGA-scoped school asset register and recent condition inspection history.
- Asset condition inspection submission for roles with `school_assets.manage` permission.
- Device-session listing and revocation, including identification of the current device session.
- Online-only operation; no beneficiary or safeguarding data is cached locally.

The mobile token is revocable, expires after 30 days and is checked against the current active user and permissions on each API request. The API limits each user to five active device tokens.

## Requirements

- Node.js 22.13 or newer
- Expo SDK 58 (stable)
- Android Studio / Android SDK for local Android builds
- Xcode for local iOS builds (or a configured cloud build service)

## Configure the API URL

Set the public API origin before starting or building the app:

```powershell
$env:EXPO_PUBLIC_API_URL="https://YOUR-STAGING-HOST"
```

Use the HTTPS staging host only. This value is an API address, not a secret. Never put database passwords, AUTH_SECRET, bootstrap tokens or user passwords in Expo public environment variables.

## Install and run

```bash
npm install
npx expo install --check
npm run typecheck
npx expo start
```

From the repository root, `npm test` also runs the mobile client/API contract checks alongside authorization and API route security tests.

Use a development build for device testing. Expo SDK 59 is currently in beta; this project is pinned to the stable SDK 58 line pending a deliberate upgrade review.

## Remaining mobile milestones

1. Build and verify Android development builds on real devices, then complete iOS device verification.
2. Complete additional role-specific field workflows and end-to-end API contract tests.
3. Design a minimal offline queue only for approved low-risk records, with encryption, idempotency, conflict handling, retention and purge.
4. Complete accessibility, device compatibility, performance and field-user acceptance testing.
5. Document lost-device response and operational support procedures.

Do not cache safeguarding case details, beneficiary identity/financial data or authentication secrets in SQLite. Offline support is intentionally disabled until a formal data-protection design and review are completed.
