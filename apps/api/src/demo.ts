import { DemoWorkspace } from "./demo-workspace.js";
import { randomBytes, randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { parseCookie, stringifySetCookie } from "cookie";
import {
  bogotaDate,
  orderDraftSchema,
  baseQuantity,
  lineTotal,
  type Product,
  type Role,
} from "@playita/shared";

// Public sample credentials, not a production user or an authentication bypass.
export const demoCredentials = {
  email: "demo@laplayita.example",
  password: "Playita-Demo-2026",
};
export const demoAccounts = [
  { email: demoCredentials.email, role: "buyer" as Role },
  { email: "demo-vendedor@laplayita.example", role: "seller" as Role },
  { email: "demo-admin@laplayita.example", role: "admin" as Role },
];
const lifetime = 24 * 60 * 60 * 1000;
const token = () => "demo_" + randomBytes(32).toString("base64url");
const samples: Product[] = [
  {
    id: "de000000-0000-4000-8000-000000000001",
    name: "Arroz de prueba",
    kind: "weight",
    weightUnit: "lb",
    priceCop: 5000,
    stock: 20000,
    reserved: 0,
    available: 20000,
    version: 1,
    category: "Despensa",
    presentations: [],
  },
  {
    id: "de000000-0000-4000-8000-000000000002",
    name: "Huevos de prueba",
    kind: "unit",
    priceCop: 650,
    stock: 60,
    reserved: 0,
    available: 60,
    version: 1,
    category: "Despensa",
    presentations: [
      {
        id: "de000000-0000-4000-8000-000000000003",
        name: "Unidad",
        factor: 1,
        priceCop: 650,
      },
      {
        id: "de000000-0000-4000-8000-000000000004",
        name: "Cubeta",
        factor: 30,
        priceCop: 18000,
      },
    ],
  },
];
type DemoSession = {
  id: string;
  role: Role;
  workspace?: DemoWorkspace;
  access: string;
  refresh: string;
  csrf: string;
  expires: number;
  products: Product[];
  orders: any[];
  attempts: Map<string, { payload: string; order: any }>;
};

/** Closed sandbox: no pool, Store, push sender, or production data dependency.
 * Every request carrying a demo token terminates here, including unknown routes.
 */
export function demoAccess(
  origins: string[],
  secure: boolean,
  clock = Date.now,
) {
  const sessions = new Map<string, DemoSession>();
  const limits = new Map<string, { until: number; hits: number }>();
  const cookies = (res: Response, session?: DemoSession) => {
    res.setHeader(
      "Set-Cookie",
      [
        ["playita_access", session?.access, "/", true],
        ["playita_refresh", session?.refresh, "/auth", true],
        ["playita_csrf", session?.csrf, "/", false],
      ].map(([name, value, path, httpOnly]) =>
        stringifySetCookie({
          name: String(name),
          value: String(value || ""),
          path: String(path),
          httpOnly: Boolean(httpOnly),
          secure,
          sameSite: "lax",
          ...(session ? { expires: new Date(session.expires) } : { maxAge: 0 }),
        }),
      ),
    );
  };
  const respond = (req: Request, res: Response, session: DemoSession) => {
    const body = {
      actor: {
        id: session.id,
        role: session.role,
        label:
          { buyer: "Comprador", seller: "Vendedor", admin: "Administrador" }[
            session.role
          ] + " de demostración",
        guest: false,
        demo: true,
      },
      accessExpiresAt: session.expires,
    };
    if (req.headers["x-playita-client"] === "native")
      return res.json({
        ...body,
        accessToken: session.access,
        refreshToken: session.refresh,
      });
    cookies(res, session);
    return res.json(body);
  };
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === "OPTIONS") return next();
    const parsedCookies = parseCookie(req.headers.cookie || "");
    const native = req.headers["x-playita-client"] === "native";
    const access = native
      ? String(req.headers.authorization || "").replace(/^Bearer /, "")
      : parsedCookies.playita_access || "";
    const refresh = native
      ? req.body?.refreshToken
      : parsedCookies.playita_refresh;
    const login = req.path === "/auth/demo/login";
    const isDemo =
      access.startsWith("demo_") || String(refresh || "").startsWith("demo_");
    // Allow explicitly leaving demo for ordinary identity providers / guest.
    if (!login && !isDemo) return next();
    if (!login && req.path === "/health") return next();
    res.setHeader("Cache-Control", "no-store");
    const fail = (status: number, code: string, message?: string) =>
      res.status(status).json({ code, message });
    if (!["web", "native"].includes(String(req.headers["x-playita-client"])))
      return fail(403, "ORIGIN_REJECTED");
    const origin = req.headers.origin;
    const writing = !["GET", "HEAD"].includes(req.method);
    if (
      native
        ? origin &&
          ![
            "capacitor://localhost",
            "http://localhost",
            "https://localhost",
          ].includes(origin)
        : (origin && !origins.includes(origin)) || (writing && !origin)
    )
      return fail(403, "ORIGIN_REJECTED");
    if (!["GET", "HEAD"].includes(req.method) && !req.is("application/json"))
      return fail(403, "CSRF_REQUIRED");
    const now = clock();
    for (const [key, session] of sessions)
      if (session.expires <= now) sessions.delete(key);
    for (const [key, limit] of limits)
      if (limit.until <= now) limits.delete(key);
    if (login) {
      if (req.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED");
      const ip = req.socket.remoteAddress || "unknown";
      const limit = limits.get(ip) || { until: now + 900000, hits: 0 };
      if (!limits.has(ip) && limits.size >= 1000) return fail(429, "TRY_LATER");
      limits.set(ip, limit);
      if (++limit.hits > 30 || sessions.size >= 64)
        return fail(429, "TRY_LATER");
      const account = demoAccounts.find((a) => a.email === req.body?.email);
      if (!account || req.body?.password !== demoCredentials.password)
        return fail(401, "INVALID_CREDENTIALS");
      const session: DemoSession = {
        id: randomUUID(),
        role: account.role,
        access: token(),
        refresh: token(),
        csrf: token(),
        expires: now + lifetime,
        products: structuredClone(samples),
        orders: [],
        attempts: new Map(),
      };
      session.workspace = new DemoWorkspace(
        session.id,
        session.role,
        session.products,
        session.orders,
        clock,
      );
      sessions.set(session.access, session);
      return respond(req, res, session);
    }
    const session =
      req.path === "/auth/refresh" || req.path === "/auth/logout"
        ? [...sessions.values()].find((s) => s.refresh === refresh)
        : sessions.get(access);
    if (!session) return fail(401, "AUTH_REQUIRED");
    if (
      !native &&
      !["GET", "HEAD"].includes(req.method) &&
      req.headers["x-csrf-token"] !== session.csrf
    )
      return fail(403, "CSRF_REQUIRED");
    if (req.method === "GET" && req.path === "/auth/me")
      return respond(req, res, session);
    if (req.method === "POST" && req.path === "/auth/refresh")
      return respond(req, res, session);
    if (
      req.method === "POST" &&
      ["/auth/logout", "/auth/account/delete"].includes(req.path)
    ) {
      if (
        req.path.endsWith("delete") &&
        (req.body?.confirmation !== "ELIMINAR" ||
          req.body?.expectedUserId !== session.id)
      )
        return fail(400, "INVALID_INPUT");
      sessions.delete(session.access);
      if (!native) cookies(res);
      return res.json({ ok: true });
    }
    if (session.workspace?.handle(req, res)) return;
    if (req.method === "GET") {
      if (req.path === "/auth/account/options")
        return res.json({ apple: false, available: true });
      if (req.path === "/inventory") return res.json(session.products);
      if (req.path === "/settings")
        return res.json({
          days: Array.from({ length: 7 }, () => ({
            closed: false,
            open: "00:00",
            close: "23:59",
          })),
          override: "open",
          overrideDate: bogotaDate(),
          version: 1,
        });
      if (req.path === "/notifications") return res.json([]);
      if (req.path === "/events") return res.json([]);
      if (req.path === "/push/options")
        return res.json({ available: false, platform: "android" });
      if (req.path === "/credit/me")
        return res.json({
          client: {
            id: session.id,
            name: "Comprador de demostración",
            creditEnabled: false,
          },
          creditEnabled: false,
          balanceCop: 0,
          orders: [],
          payments: [],
        });
      if (req.path === "/orders") return res.json(session.orders);
      if (/^\/orders\/[^/]+$/.test(req.path)) {
        const order = session.orders.find(
          (o) => o.id === req.path.split("/")[2],
        );
        return order ? res.json(order) : fail(404, "NOT_FOUND");
      }
    }
    if (req.method === "POST" && req.path === "/orders") {
      const draft = orderDraftSchema.safeParse(req.body);
      const key = String(req.headers["idempotency-key"] || "");
      if (
        !draft.success ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          key,
        )
      )
        return fail(400, "VALIDATION_ERROR");
      const payload = JSON.stringify(draft.data);
      const previous = session.attempts.get(key);
      if (previous)
        return previous.payload === payload
          ? res.json(previous.order)
          : fail(409, "IDEMPOTENCY_CONFLICT");
      if (session.orders.length >= 100)
        return fail(
          429,
          "DEMO_LIMIT",
          "Cierra la sesión e inicia otra demostración para comenzar de nuevo.",
        );
      if (draft.data.paymentMethod !== "cash")
        return fail(422, "PAYMENT_NOT_INTEGRATED");
      const quantities = new Map<string, number>();
      const lines = [];
      for (const line of draft.data.lines) {
        const p = session.products.find((p) => p.id === line.productId);
        if (!p) return fail(409, "PRODUCT_NOT_FOUND");
        const presentation = p.presentations.find(
          (x) => x.id === line.presentationId,
        );
        if (p.kind === "unit" && !presentation)
          return fail(400, "VALIDATION_ERROR");
        const price = presentation?.priceCop ?? p.priceCop;
        if (price !== line.expectedPriceCop) return fail(409, "PRICE_CHANGED");
        const quantity = baseQuantity(
          p.kind,
          line.quantity,
          presentation?.factor,
        );
        quantities.set(p.id, (quantities.get(p.id) || 0) + quantity);
        if (quantities.get(p.id)! > p.available)
          return fail(
            409,
            "INSUFFICIENT_STOCK",
            "La cantidad supera las existencias de demostración.",
          );
        lines.push({
          ...line,
          productName: p.name,
          kind: p.kind,
          presentationName: presentation?.name,
          factor: presentation?.factor || 1,
          baseQuantity: quantity,
          priceCop: price,
          totalCop: lineTotal(p.kind, line.quantity, price),
        });
      }
      for (const p of session.products) {
        const n = quantities.get(p.id) || 0;
        p.reserved += n;
        p.available -= n;
      }
      const order = {
        id: randomUUID(),
        ownerId: session.id,
        status: "confirmed",
        paymentStatus: "pending",
        paymentMethod: "cash",
        clientName: "Comprador de demostración",
        totalCop: lines.reduce((sum, l) => sum + l.totalCop, 0),
        createdAt: new Date(now).toISOString(),
        channel: "online",
        lines,
      };
      session.orders.unshift(order);
      session.attempts.set(key, { payload, order });
      return res.status(201).json(order);
    }
    if (req.method === "POST" && /^\/orders\/[^/]+\/actions$/.test(req.path)) {
      const order = session.orders.find((o) => o.id === req.path.split("/")[2]);
      if (!order) return fail(404, "NOT_FOUND");
      if (req.body?.action !== "cancel") return fail(403, "FORBIDDEN");
      if (order.status !== "cancelled") {
        order.status = "cancelled";
        for (const line of order.lines) {
          const p = session.products.find((p) => p.id === line.productId)!;
          p.available += line.baseQuantity;
          p.reserved -= line.baseQuantity;
        }
      }
      return res.json(order);
    }
    return fail(
      403,
      "DEMO_RESTRICTED",
      "Esta acción no está disponible en la demostración de comprador.",
    );
  };
}
