import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from "jose";
import { createApp } from "../apps/api/dist/app.js";
import { AppleIdVerifier } from "../apps/api/src/apple.js";
import { migrate } from "../scripts/migrate.js";
const databaseUrl = process.env.TEST_DATABASE_URL;
test(
  "Apple PostgreSQL: nonce/proof de un uso, roles, desactivadas y conflicto Google",
  { skip: !databaseUrl },
  async () => {
    const root = new Pool({ connectionString: databaseUrl }),
      schema = "apple_" + crypto.randomUUID().replaceAll("-", "");
    await root.query(`CREATE SCHEMA ${schema}`);
    const url = new URL(databaseUrl!);
    url.searchParams.set("options", "-c search_path=" + schema);
    let server: Awaited<ReturnType<typeof createApp>> | undefined;
    try {
      await migrate(url.toString());
      const { publicKey, privateKey } = await generateKeyPair("RS256");
      const verifier = new AppleIdVerifier(
        "co.laplayita.minimarket",
        createLocalJWKSet({
          keys: [{ ...(await exportJWK(publicKey)), kid: "test" }],
        }),
      );
      const webVerifier = new AppleIdVerifier(
        "co.laplayita.minimarket.web",
        createLocalJWKSet({
          keys: [{ ...(await exportJWK(publicKey)), kid: "test" }],
        }),
      );
      let revokeFailure = false,
        revoked = 0;
      server = await createApp({
        databaseUrl: url.toString(),
        appleVerifier: verifier,
        appleRevoker: {
          revoke: async (_code, _verifier, _nonce, subject) => {
            assert.equal(subject, "apple-delete");
            if (revokeFailure) throw Error("Provider unavailable");
            revoked++;
          },
        },
        appleWeb: {
          verifier: webVerifier,
          redirectUri: "https://playita-api.onrender.com/login",
        },
      });
      await server.app.listen(0, "127.0.0.1");
      const base =
        "http://127.0.0.1:" + server.app.getHttpServer().address().port;
      async function req(
        path: string,
        body?: unknown,
        client = "native",
        cookie = "",
        access = "",
        csrf = "",
      ) {
        const r = await fetch(base + path, {
          method: body === undefined ? "GET" : "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: cookie,
            "X-CSRF-Token": csrf,
            ...(access ? { Authorization: "Bearer " + access } : {}),
            "X-Playita-Client": client,
            Origin:
              client === "web"
                ? "http://127.0.0.1:5173"
                : "capacitor://localhost",
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        return {
          status: r.status,
          data: await r.json(),
          cookies: r.headers.getSetCookie(),
        };
      }
      async function payload(
        subject = "apple-a",
        email = "private@privaterelay.appleid.com",
      ) {
        const c = (await req("/auth/apple/challenge", {})).data;
        const credential = await new SignJWT({
          sub: subject,
          email,
          email_verified: "true",
          nonce: c.nonce,
        })
          .setProtectedHeader({ alg: "RS256", kid: "test" })
          .setIssuer("https://appleid.apple.com")
          .setAudience(verifier.clientId)
          .setIssuedAt()
          .setExpirationTime("5m")
          .sign(privateKey);
        return { challengeId: c.challengeId, proof: c.proof, credential };
      }
      assert.equal((await req("/auth/options")).data.apple.available, true);
      const webChallenge = await req("/auth/apple/challenge", {}, "web");
      assert.equal(webChallenge.status, 200);
      assert.equal(webChallenge.data.proof, undefined);
      assert.equal(webChallenge.data.clientId, webVerifier.clientId);
      const cookie = webChallenge.cookies[0]!.split(";")[0]!;
      assert.match(webChallenge.cookies[0]!, /HttpOnly/);
      assert.match(webChallenge.cookies[0]!, /SameSite=Strict/);
      const webToken = await new SignJWT({
        sub: "apple-web",
        email: "web@example.invalid",
        email_verified: true,
        nonce: webChallenge.data.nonce,
      })
        .setProtectedHeader({ alg: "RS256", kid: "test" })
        .setIssuer("https://appleid.apple.com")
        .setAudience(webVerifier.clientId)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
      const webInput = {
        challengeId: webChallenge.data.challengeId,
        credential: webToken,
      };
      assert.equal(
        (await req("/auth/apple/verify", webInput, "web")).status,
        401,
      );
      assert.equal(
        (
          await req("/auth/apple/verify", {
            ...webInput,
            proof: cookie.split("=")[1],
          })
        ).status,
        401,
      );
      const webLogin = await req("/auth/apple/verify", webInput, "web", cookie);
      assert.equal(webLogin.status, 200);
      assert.equal(webLogin.data.actor.role, "buyer");
      assert.equal(webLogin.data.accessToken, undefined);
      assert.ok(
        webLogin.cookies.some((value) => value.startsWith("playita_access=")),
      );
      assert.equal(
        (await req("/auth/apple/verify", webInput, "web", cookie)).status,
        401,
      );
      const p = await payload();
      assert.equal(
        (await req("/auth/apple/verify", { ...p, proof: "x".repeat(32) }))
          .status,
        401,
      );
      const results = await Promise.all([
        req("/auth/apple/verify", p),
        req("/auth/apple/verify", p),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
      const actor = results.find((r) => r.status === 200)!.data.actor;
      assert.equal(actor.role, "buyer");
      assert.equal((await req("/auth/apple/verify", p)).status, 401);
      await server.pool.query(
        "UPDATE app_users SET role='seller' WHERE id=$1",
        [actor.id],
      );
      assert.equal(
        (await req("/auth/apple/verify", await payload())).data.actor.role,
        "seller",
      );
      await server.pool.query("UPDATE app_users SET active=false WHERE id=$1", [
        actor.id,
      ]);
      assert.equal(
        (await req("/auth/apple/verify", await payload())).status,
        403,
      );
      const id = crypto.randomUUID();
      await server.pool.query(
        "INSERT INTO app_users(id,email,role) VALUES($1,'existing@example.invalid','admin')",
        [id],
      );
      await server.pool.query(
        "INSERT INTO google_identities(subject,user_id) VALUES('google-existing',$1)",
        [id],
      );
      assert.equal(
        (
          await req(
            "/auth/apple/verify",
            await payload("apple-conflict", "existing@example.invalid"),
          )
        ).status,
        409,
      );
      assert.equal(
        (
          await server.pool.query(
            "SELECT 1 FROM apple_identities WHERE user_id=$1",
            [id],
          )
        ).rowCount,
        0,
      );
      const preassigned = crypto.randomUUID();
      await server.pool.query(
        "INSERT INTO app_users(id,email,role) VALUES($1,'assigned@example.invalid','seller')",
        [preassigned],
      );
      assert.equal(
        (
          await req(
            "/auth/apple/verify",
            await payload("apple-assigned", "assigned@example.invalid"),
          )
        ).data.actor.role,
        "seller",
      );
      const escalation = await payload(
        "apple-escalation",
        "new@example.invalid",
      );
      assert.equal(
        (await req("/auth/apple/verify", { ...escalation, role: "admin" }))
          .status,
        400,
      );
      const deleting = (
        await req(
          "/auth/apple/verify",
          await payload("apple-delete", "delete@example.invalid"),
        )
      ).data;
      const deletingId = deleting.actor.id;
      await server.pool.query(
        "UPDATE app_users SET credit_enabled=true WHERE id=$1",
        [deletingId],
      );
      const openingId = crypto.randomUUID();
      await server.pool.query(
        "INSERT INTO credit_openings(id,client_id,amount_cop,reason,actor_id) VALUES($1,$2,12000,'Deuda previa',$3)",
        [openingId, deletingId, id],
      );
      await server.pool.query(
        "INSERT INTO credit_opening_payments(id,opening_id,amount_cop,actor_id) VALUES($1,$2,3000,$3)",
        [crypto.randomUUID(), openingId, id],
      );
      const stock = (
        await server.pool.query("SELECT SUM(stock) AS stock FROM products")
      ).rows[0].stock;
      const del = { confirmation: "ELIMINAR", expectedUserId: deletingId };
      assert.equal(
        (
          await req(
            "/auth/account/delete",
            del,
            "native",
            "",
            deleting.accessToken,
          )
        ).status,
        400,
      );
      const appleDel = {
        ...(await payload("apple-delete", "delete@example.invalid")),
        authorizationCode: "one-use-authorization-code",
      };
      assert.equal(
        (
          await req(
            "/auth/account/delete",
            { ...del, expectedUserId: crypto.randomUUID(), apple: appleDel },
            "native",
            "",
            deleting.accessToken,
          )
        ).status,
        409,
      );
      revokeFailure = true;
      assert.equal(
        (
          await req(
            "/auth/account/delete",
            { ...del, apple: appleDel },
            "native",
            "",
            deleting.accessToken,
          )
        ).status,
        503,
      );
      assert.equal(
        (
          await server.pool.query("SELECT active FROM app_users WHERE id=$1", [
            deletingId,
          ])
        ).rows[0].active,
        true,
      );
      revokeFailure = false;
      const deleted = await req(
        "/auth/account/delete",
        {
          ...del,
          apple: {
            ...(await payload("apple-delete", "delete@example.invalid")),
            authorizationCode: "another-single-use-code",
          },
        },
        "native",
        "",
        deleting.accessToken,
      );
      assert.equal(deleted.status, 200, JSON.stringify(deleted.data));
      assert.equal(revoked, 1);
      const erased = (
        await server.pool.query("SELECT * FROM app_users WHERE id=$1", [
          deletingId,
        ])
      ).rows[0];
      assert.equal(erased.email, null);
      assert.equal(erased.phone, null);
      assert.equal(erased.password_hash, null);
      assert.equal(erased.active, false);
      assert.ok(erased.deleted_at);
      assert.equal(
        (
          await server.pool.query(
            "SELECT 1 FROM auth_sessions WHERE user_id=$1 UNION ALL SELECT 1 FROM apple_identities WHERE user_id=$1",
            [deletingId],
          )
        ).rowCount,
        0,
      );
      assert.equal(
        (await req("/auth/me", undefined, "native", "", deleting.accessToken))
          .status,
        401,
      );
      assert.equal(
        (await server.pool.query("SELECT SUM(stock) AS stock FROM products"))
          .rows[0].stock,
        stock,
      );
      const detail = await server.store.creditDetail(
        { id, role: "admin" },
        deletingId,
      );
      assert.equal(detail!.balanceCop, 9000);
      assert.equal(detail!.name, "delete@example.invalid");
      assert.ok(
        (await server.store.creditClients()).find((c) => c.id === deletingId)
          ?.accountDeleted,
      );
      await server.store.clientCreditPayment(
        { id, role: "admin" },
        crypto.randomUUID(),
        deletingId,
        1000,
        9000,
      );
      assert.equal(
        (await server.store.creditDetail({ id, role: "admin" }, deletingId))!
          .balanceCop,
        8000,
      );
      const returning = (
        await req(
          "/auth/apple/verify",
          await payload("apple-delete", "delete@example.invalid"),
        )
      ).data;
      assert.notEqual(returning.actor.id, deletingId);
      assert.equal(returning.actor.role, "buyer");
      const guest = (await req("/auth/guest", {})).data;
      assert.equal(
        (
          await req(
            "/auth/account/delete",
            { confirmation: "ELIMINAR", expectedUserId: guest.actor.id },
            "native",
            "",
            guest.accessToken,
          )
        ).status,
        200,
      );
      assert.equal(
        (await req("/auth/me", undefined, "native", "", guest.accessToken))
          .status,
        401,
      );
      const webGuest = await req("/auth/guest", {}, "web");
      const webCookies = webGuest.cookies
        .map((v) => v.split(";")[0])
        .join("; ");
      const csrf = webGuest.cookies
        .find((v) => v.startsWith("playita_csrf="))!
        .split(";")[0]!
        .split("=")[1]!;
      const webDelete = {
        confirmation: "ELIMINAR",
        expectedUserId: webGuest.data.actor.id,
      };
      assert.equal(
        (await req("/auth/account/delete", webDelete, "web", webCookies))
          .status,
        403,
      );
      assert.equal(
        (
          await req(
            "/auth/account/delete",
            webDelete,
            "web",
            webCookies,
            "",
            csrf,
          )
        ).status,
        200,
      );
    } finally {
      if (server) {
        await server.close();
      }
      await root.query(`DROP SCHEMA ${schema} CASCADE`);
      await root.end();
    }
  },
);
