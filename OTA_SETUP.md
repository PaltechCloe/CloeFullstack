# Cloe OTA Setup

1. Generate the signing pair once with `npm run ota:keys`. Keep `android/ota-signing-private.pem` backed up and private. Commit `android/ota-signing-public.pem` with the first APK that enables OTA. Do not regenerate this pair after users install that APK.
2. Set these values in `.env.local` on the release machine:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
CLOE_RELEASE_REPOSITORY=owner/cloe-repository
```

The service-role key is used only by the release publisher and must never be exposed in frontend code or committed. `npm run release` creates the public `cloe-ota` Storage bucket if needed, publishes a signed web bundle, builds and installs the signed Android APK, and replaces the APK asset on the configured GitHub release.

Installed clients verify the manifest signature and bundle checksum before switching WebView assets. The OTA bundle updates web content only; Android code and permissions still require an APK release. The first APK with the public signing key must be installed normally before OTA updates can work.