import { Router, static as serveStatic } from "express";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

/** Public web shell only; API and native authentication keep their existing paths. */
export function webFrontend(directory: string) {
  const root = resolve(directory);
  const index = resolve(root, "index.html");
  if (!existsSync(index)) throw new Error("WEB_BUILD_MISSING");
  const router = Router();
  router.use(
    "/assets",
    serveStatic(resolve(root, "assets"), {
      index: false,
      dotfiles: "deny",
    }),
  );
  router.use((req, res, next) => {
    const page =
      req.path === "/" ||
      req.path === "/login" ||
      req.path === "/app" ||
      req.path.startsWith("/app/") ||
      req.path === "/admin/users";
    if (!["GET", "HEAD"].includes(req.method) || !page) return next();
    res.setHeader("Cache-Control", "no-store");
    return res.sendFile(index);
  });
  return router;
}
