import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { GoogleIdentity } from "./google.js";
export interface AppleVerifier {
  clientId: string;
  verify(token: string, nonce: string): Promise<GoogleIdentity>;
}
export class AppleIdVerifier implements AppleVerifier {
  private keys: JWTVerifyGetKey;
  constructor(
    readonly clientId: string,
    keys?: JWTVerifyGetKey,
  ) {
    if (!/^[A-Za-z0-9][A-Za-z0-9.-]+$/.test(clientId))
      throw Error("Invalid Apple client ID");
    this.keys =
      keys ??
      createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"), {
        timeoutDuration: 5000,
      });
  }
  async verify(token: string, nonce: string): Promise<GoogleIdentity> {
    const { payload } = await jwtVerify(token, this.keys, {
      algorithms: ["RS256"],
      audience: this.clientId,
      issuer: "https://appleid.apple.com",
      requiredClaims: ["sub", "exp", "iat", "email", "nonce"],
      maxTokenAge: "10 minutes",
    });
    if (
      payload.nonce !== nonce ||
      ![true, "true"].includes(payload.email_verified as any) ||
      typeof payload.sub !== "string" ||
      !payload.sub ||
      payload.sub.length > 255 ||
      typeof payload.email !== "string" ||
      payload.email.length > 254 ||
      !payload.email.includes("@")
    )
      throw Error("Invalid Apple identity");
    return {
      subject: payload.sub,
      email: payload.email.toLowerCase(),
      emailAuthoritative: true,
    };
  }
}
