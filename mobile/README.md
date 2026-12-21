# AGILEMIS mobile client — implementation status

**Status: not yet implemented.** This folder currently contains planning notes only; it is not a working Expo application and no APK/IPA is available.

## Intended first release

The proposed Expo / React Native client will consume authenticated AGILEMIS APIs and initially support low-risk field workflows such as assigned school lookup and monitoring visit drafts. Offline synchronization, GPS and evidence-photo capture should be added only after the API authentication and data-protection design is approved.

## Required prerequisites

1. Define a mobile authentication mechanism. The current web application uses a browser session cookie; the mobile app must not copy, expose or bypass that browser session.
2. Add scoped mobile API credentials with expiry, revocation, device/session controls and server-side authorization on every request.
3. Define which records may be cached offline. Exclude safeguarding case details and beneficiary sensitive data unless a formally approved, encrypted, minimal-data workflow is implemented.
4. Specify encryption at rest, secure key storage, device loss response, retention and automatic purge.
5. Define conflict resolution, retry/idempotency, audit events and synchronization observability.
6. Test supported Android/iOS versions, accessibility and poor-connectivity scenarios.

## Scaffold command (only after prerequisites are approved)

From this directory, create a TypeScript Expo project in a clean working tree:

```bash
npx create-expo-app@latest . --template
```

Do not run this command over existing files without reviewing the generated changes. The mobile client must not store passwords, long-lived secrets or sensitive programme records in plaintext local storage.
