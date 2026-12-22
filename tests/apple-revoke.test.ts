import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, exportPKCS8, jwtVerify } from "jose";
import { AppleTokenRevoker } from "../apps/api/src/apple-revoke.js";
test("Apple revocation exchanges code, checks identity and revokes only the matching token", async () => {
  const { privateKey, publicKey } = await generateKeyPair("ES256", {
    extractable: true,
  });
  let subject = "same-user",
    calls = 0;
  const verifier = {
    clientId: "co.laplayita.minimarket.web",
    verify: async (token: string, nonce: string) => {
      assert.equal(token, "signed-id-token");
      assert.equal(nonce, "nonce");
      return {
        subject,
        email: "test@example.invalid",
        emailAuthoritative: true,
      };
    },
  };
  const request: typeof fetch = async (input, init) => {
    calls++;
    const body = new URLSearchParams(String(init?.body));
    await jwtVerify(body.get("client_secret")!, publicKey, {
      issuer: "ABCDEFGHIJ",
      audience: "https://appleid.apple.com",
      subject: verifier.clientId,
      algorithms: ["ES256"],
    });
    if (String(input).endsWith("/token")) {
      assert.equal(body.get("code"), "single-use-code");
      return Response.json({
        id_token: "signed-id-token",
        refresh_token: "token-to-revoke",
      });
    }
    assert.equal(String(input), "https://appleid.apple.com/auth/revoke");
    assert.equal(body.get("token"), "token-to-revoke");
    return new Response(null, { status: 200 });
  };
  const revoker = new AppleTokenRevoker(
    "ABCDEFGHIJ",
    "KLMNOPQRST",
    await exportPKCS8(privateKey),
    request,
  );
  await revoker.revoke(
    "single-use-code",
    verifier,
    "nonce",
    "same-user",
    "https://example.com/login",
  );
  assert.equal(calls, 2);
  subject = "another-user";
  await assert.rejects(
    revoker.revoke("single-use-code", verifier, "nonce", "same-user"),
  );
  assert.equal(calls, 3);
  const unavailable = new AppleTokenRevoker(
    "ABCDEFGHIJ",
    "KLMNOPQRST",
    await exportPKCS8(privateKey),
    async () => new Response(null, { status: 503 }),
  );
  await assert.rejects(
    unavailable.revoke("code", verifier, "nonce", "same-user"),
  );
});
