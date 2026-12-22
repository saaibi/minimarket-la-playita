/** Google uses an ID-token flow with a server-issued, single-use nonce challenge.
 * Production signature/audience/issuer verification lives in google.ts; auth.ts binds
 * challenges to web cookies or a native proof before issuing our own session.
 * Apple uses distinct iOS/web audiences and the same browser/device-bound proof.
 */
export type SocialProvider = "google" | "apple";
