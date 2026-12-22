import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from "jose";
import { AppleIdVerifier } from "../apps/api/src/apple.js";
test("Apple: identidad verificada, relay, nonce, audiencia, emisor y vencimiento", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const verifier = new AppleIdVerifier(
    "co.laplayita.minimarket",
    createLocalJWKSet({
      keys: [{ ...(await exportJWK(publicKey)), kid: "test" }],
    }),
  );
  async function jwt(
    payload: Record<string, unknown> = {},
    issuer = "https://appleid.apple.com",
    audience = verifier.clientId,
    expiry = "5m",
  ) {
    return new SignJWT({
      sub: "apple-sub",
      email: "private@privaterelay.appleid.com",
      email_verified: "true",
      nonce: "nonce",
      ...payload,
    })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expiry)
      .sign(privateKey);
  }
  assert.deepEqual(await verifier.verify(await jwt(), "nonce"), {
    subject: "apple-sub",
    email: "private@privaterelay.appleid.com",
    emailAuthoritative: true,
  });
  await verifier.verify(await jwt({ email_verified: true }), "nonce");
  for (const payload of [
    { nonce: "other" },
    { email_verified: false },
    { email_verified: "false" },
    { sub: "" },
    { email: "" },
  ])
    await assert.rejects(verifier.verify(await jwt(payload), "nonce"));
  await assert.rejects(
    verifier.verify(await jwt({}, "https://other.invalid"), "nonce"),
  );
  await assert.rejects(
    verifier.verify(await jwt({}, undefined, "another.app"), "nonce"),
  );
  await assert.rejects(
    verifier.verify(await jwt({}, undefined, undefined, "-1m"), "nonce"),
  );
  const another = await generateKeyPair("RS256");
  const wrong = await new SignJWT({
    sub: "apple-sub",
    email: "a@b.co",
    email_verified: true,
    nonce: "nonce",
  })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer("https://appleid.apple.com")
    .setAudience(verifier.clientId)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(another.privateKey);
  await assert.rejects(verifier.verify(wrong, "nonce"));
});
