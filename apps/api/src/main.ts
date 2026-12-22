import { fileURLToPath } from "node:url";
import { firebasePushSender } from "./push.js";
import { createApp } from "./app.js";
try {
  process.loadEnvFile(new URL("../../../.env", import.meta.url));
} catch {
  /* explicit env also supported */
}
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw Error("DATABASE_URL required");
let verificationProvider;
if (process.env.WHATSAPP_PROVIDER === "twilio") {
  const { TwilioVerify } = await import("./verification.js");
  verificationProvider = new TwilioVerify(
    process.env.TWILIO_ACCOUNT_SID || "",
    process.env.TWILIO_AUTH_TOKEN || "",
    process.env.TWILIO_VERIFY_SERVICE_SID || "",
  );
}
const googleVerifier = process.env.GOOGLE_WEB_CLIENT_ID
  ? new (await import("./google.js")).GoogleIdVerifier(
      process.env.GOOGLE_WEB_CLIENT_ID,
    )
  : undefined;
const appleVerifier = process.env.APPLE_IOS_CLIENT_ID
  ? new (await import("./apple.js")).AppleIdVerifier(
      process.env.APPLE_IOS_CLIENT_ID,
    )
  : undefined;
let appleWeb;
if (process.env.APPLE_WEB_CLIENT_ID && process.env.APPLE_WEB_REDIRECT_URI) {
  const redirect = new URL(process.env.APPLE_WEB_REDIRECT_URI);
  if (
    redirect.protocol !== "https:" ||
    redirect.hash ||
    redirect.username ||
    redirect.password
  )
    throw Error("Invalid Apple web redirect URI");
  appleWeb = {
    verifier: new (await import("./apple.js")).AppleIdVerifier(
      process.env.APPLE_WEB_CLIENT_ID,
    ),
    redirectUri: redirect.href,
  };
}
const appleRevoker =
  process.env.APPLE_SIGNIN_TEAM_ID &&
  process.env.APPLE_SIGNIN_KEY_ID &&
  process.env.APPLE_SIGNIN_PRIVATE_KEY
    ? new (await import("./apple-revoke.js")).AppleTokenRevoker(
        process.env.APPLE_SIGNIN_TEAM_ID,
        process.env.APPLE_SIGNIN_KEY_ID,
        process.env.APPLE_SIGNIN_PRIVATE_KEY,
      )
    : undefined;
const publicContact =
  process.env.PUBLIC_SUPPORT_EMAIL && process.env.PUBLIC_PRIVACY_OWNER
    ? {
        email: process.env.PUBLIC_SUPPORT_EMAIL,
        owner: process.env.PUBLIC_PRIVACY_OWNER,
      }
    : undefined;
const server = await createApp({
  publicContact,
  appleRevoker,
  appleWeb,
  appleVerifier,
  googleVerifier,
  pushSender: firebasePushSender(),
  databaseUrl,
  production: process.env.NODE_ENV === "production",
  origins:
    process.env.CORS_ORIGINS || process.env.RENDER_EXTERNAL_URL
      ? [
          ...(process.env.CORS_ORIGINS || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          ...(process.env.RENDER_EXTERNAL_URL
            ? [new URL(process.env.RENDER_EXTERNAL_URL).origin]
            : []),
        ]
      : undefined,
  webDirectory:
    process.env.NODE_ENV === "production"
      ? fileURLToPath(new URL("../../web/dist/", import.meta.url))
      : undefined,
  verificationProvider,
});
const host =
  process.env.HOST ||
  (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
const port = Number(process.env.PORT || 4300);
await server.app.listen(port, host);
console.log(`Playita API listening on ${host}:${port}`);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    void server.close().then(() => process.exit(0));
  });
