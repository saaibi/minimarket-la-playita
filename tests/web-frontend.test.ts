import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { webFrontend } from "../apps/api/src/web-frontend.js";

test("web shell supports deep links without intercepting API or native auth", async () => {
  const root = await mkdtemp(join(tmpdir(), "playita-web-"));
  await mkdir(join(root, "assets"));
  await writeFile(
    join(root, "index.html"),
    "<!doctype html><title>Playita</title>",
  );
  await writeFile(join(root, "assets", "app.js"), "window.playita=true;");
  const app = express();
  app.use(webFrontend(root));
  app.use((_req, res) => res.status(401).json({ code: "AUTH_REQUIRED" }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;
  try {
    for (const path of ["/", "/login", "/app", "/app/orders", "/admin/users"]) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200);
      assert.match(await response.text(), /<title>Playita/);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
    assert.match(
      await (await fetch(base + "/assets/app.js")).text(),
      /playita=true/,
    );
    for (const path of [
      "/auth/refresh",
      "/orders",
      "/health",
      "/settings",
      "/unknown",
    ]) {
      const response = await fetch(base + path);
      assert.equal(response.status, 401);
      assert.equal((await response.json()).code, "AUTH_REQUIRED");
    }
    assert.equal((await fetch(base + "/app", { method: "POST" })).status, 401);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((e) => (e ? reject(e) : resolve())),
    );
    await rm(root, { recursive: true, force: true });
  }
});
