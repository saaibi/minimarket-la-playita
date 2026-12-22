import { importPKCS8, SignJWT } from "jose";
import type { AppleVerifier } from "./apple.js";
export interface AppleRevoker {
  revoke(
    code: string,
    verifier: AppleVerifier,
    nonce: string,
    subject: string,
    redirectUri?: string,
  ): Promise<void>;
}
export class AppleTokenRevoker implements AppleRevoker {
  constructor(
    private teamId: string,
    private keyId: string,
    private pem: string,
    private request: typeof fetch = fetch,
  ) {
    if (!/^[A-Z0-9]{10}$/.test(teamId) || !/^[A-Z0-9]{10}$/.test(keyId))
      throw Error("Invalid Apple signing configuration");
  }
  async revoke(
    code: string,
    verifier: AppleVerifier,
    nonce: string,
    subject: string,
    redirectUri?: string,
  ) {
    const key = await importPKCS8(this.pem.replaceAll("\\n", "\n"), "ES256");
    const secret = await new SignJWT({})
      .setProtectedHeader({ alg: "ES256", kid: this.keyId })
      .setIssuer(this.teamId)
      .setSubject(verifier.clientId)
      .setAudience("https://appleid.apple.com")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(key);
    const exchange = await this.request(
      "https://appleid.apple.com/auth/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: AbortSignal.timeout(8000),
        body: new URLSearchParams({
          client_id: verifier.clientId,
          client_secret: secret,
          code,
          grant_type: "authorization_code",
          ...(redirectUri ? { redirect_uri: redirectUri } : {}),
        }),
      },
    );
    if (!exchange.ok) throw Error("APPLE_REVOCATION_FAILED");
    const data = (await exchange.json()) as {
      id_token?: string;
      refresh_token?: string;
      access_token?: string;
    };
    if (!data.id_token) throw Error("APPLE_REVOCATION_FAILED");
    const identity = await verifier.verify(data.id_token, nonce);
    if (identity.subject !== subject) throw Error("APPLE_REVOCATION_FAILED");
    const token = data.refresh_token || data.access_token;
    if (!token) throw Error("APPLE_REVOCATION_FAILED");
    const result = await this.request("https://appleid.apple.com/auth/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        client_id: verifier.clientId,
        client_secret: secret,
        token,
        token_type_hint: data.refresh_token ? "refresh_token" : "access_token",
      }),
    });
    if (!result.ok) throw Error("APPLE_REVOCATION_FAILED");
  }
}
