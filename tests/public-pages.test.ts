import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { publicPages } from "../apps/api/src/public-pages.js";
test("Privacidad y soporte son públicos, no exponen teléfono privado ni interceptan API", async () => {
  const app = express();
  app.use(
    publicPages({ owner: "Tienda <prueba>", email: "soporte@example.com" }),
  );
  app.use((_req, res) => res.status(401).json({ code: "AUTH_REQUIRED" }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    for (const path of ["/privacy", "/support"]) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type")!, /text\/html/);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.match(
        response.headers.get("content-security-policy")!,
        /default-src 'none'/,
      );
      const html = await response.text();
      assert.match(html, /soporte@example.com/);
      assert.doesNotMatch(html, /<script|tel:|Tienda <prueba>/);
    }
    assert.match(
      await (await fetch(base + "/privacy")).text(),
      /Tienda &lt;prueba&gt;/,
    );
    assert.equal((await fetch(base + "/auth/me")).status, 401);
    assert.equal(
      (await fetch(base + "/privacy", { method: "POST" })).status,
      401,
    );
    assert.throws(() => publicPages({ owner: "Tienda", email: 'bad\"@x' }));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
