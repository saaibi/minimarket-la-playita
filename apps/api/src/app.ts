import type { AppleRevoker } from "./apple-revoke.js";
import { publicPages, type PublicContact } from "./public-pages.js";
import { webFrontend } from "./web-frontend.js";
import { demoAccess } from "./demo.js";
import { businessReport, reportRange } from "./analytics.js";
import { PushService, type PushSender } from "./push.js";
import "reflect-metadata";
import {
  Controller,
  Get,
  Post,
  Req,
  Res,
  Body,
  Param,
  Query,
  Module,
  Inject,
  ServiceUnavailableException,
  Put,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Pool } from "pg";
import { databaseOptions } from "./database-options.js";
import { Server } from "socket.io";
import { orderDraftSchema, actionSchema, type Actor } from "@playita/shared";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import {
  productWriteSchema,
  stockAdjustmentSchema,
  scheduleSchema,
  saleDraftSchema,
  clientWriteSchema,
} from "@playita/shared";
import { Store } from "./store.js";
import { AuthService, AuthError } from "./auth.js";
import { type VerificationProvider } from "./verification.js";
import type { AppleVerifier } from "./apple.js";
import type { GoogleVerifier } from "./google.js";
import { json } from "express";
const STORE = "STORE";
const PUSH = "PUSH";
type Request = {
  actor: Actor;
  headers: Record<string, string | undefined>;
  session: { family: string; guest: boolean; client: string };
};
function key(req: Request) {
  return z.uuid().safeParse(req.headers["idempotency-key"]);
}
@Controller()
class ApiController {
  constructor(
    @Inject(STORE) private readonly store: Store,
    @Inject(PUSH) private readonly push: PushService,
  ) {}
  @Get("health") async health() {
    try {
      const healthQuery = {
        text: "SELECT version FROM schema_migrations WHERE version = $1",
        values: ["014_purchase_presentations.sql"],
        query_timeout: 2500,
      };
      const result = await this.store.pool.query(healthQuery);
      if (result.rowCount !== 1) throw Error("Migrations missing");
      return { status: "ok", database: "postgresql", increment: 2 };
    } catch {
      throw new ServiceUnavailableException({ status: "not_ready" });
    }
  }
  @Get("push/options") pushOptions() {
    return { available: this.push.available, platform: "android" };
  }
  @Post("push/devices") async registerPush(
    @Req() req: Request,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    if (req.session.guest || req.session.client !== "native")
      return res.status(403).json({ code: "FORBIDDEN" });
    if (!this.push.available)
      return res.status(503).json({ code: "PUSH_UNAVAILABLE" });
    const input = z
      .object({
        installationId: z.uuid(),
        token: z
          .string()
          .min(20)
          .max(4096)
          .refine((v) => !/[\s\x00-\x1f]/.test(v)),
      })
      .strict()
      .safeParse(body);
    if (!input.success)
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    try {
      await this.push.register(
        req.actor.id,
        req.session.family,
        input.data.installationId,
        input.data.token,
      );
      return res.json({ ok: true });
    } catch (e: any) {
      if (e.message === "DEVICE_LIMIT")
        return res.status(429).json({ code: "DEVICE_LIMIT" });
      if (e.message === "ACCOUNT_NOT_ALLOWED")
        return res.status(403).json({ code: "FORBIDDEN" });
      // A database uniqueness error can contain the token. Never expose/log it.
      return res.status(503).json({ code: "PUSH_REGISTRATION_FAILED" });
    }
  }
  @Post("push/devices/unregister") async unregisterPush(
    @Req() req: Request,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    const input = z
      .object({ installationId: z.uuid() })
      .strict()
      .safeParse(body);
    if (!input.success)
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    await this.push.unregister(
      req.actor.id,
      req.session.family,
      input.data.installationId,
    );
    return res.json({ ok: true });
  }
  @Get("reports/business") async business(
    @Req() req: Request,
    @Query("from") from: string,
    @Query("to") to: string,
    @Res() res: any,
  ) {
    if (req.actor.role !== "admin")
      return res.status(403).json({ code: "FORBIDDEN" });
    const range = reportRange(from, to);
    if (!range)
      return res.status(400).json({
        code: "INVALID_DATE_RANGE",
        message: "Elige un rango válido de hasta 366 días.",
      });
    try {
      return res.json(
        await businessReport(this.store.pool, range.from, range.to),
      );
    } catch {
      return res.status(503).json({
        code: "REPORT_UNAVAILABLE",
        message: "No fue posible consultar el resumen del negocio.",
      });
    }
  }
  @Get("inventory") inventory(@Req() req: Request) {
    return this.store.inventory(req.actor);
  }
  @Get("settings") settings() {
    return this.store.settings();
  }
  @Get("clients") async clients(@Req() req: Request, @Res() res: any) {
    if (req.actor.role === "buyer")
      return res.status(403).json({ code: "FORBIDDEN" });
    return res.json(await this.store.clients());
  }
  @Post("clients") async createClient(
    @Req() req: Request,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    return this.manage(req, res, body, clientWriteSchema, (k, v) =>
      this.store.saveClient(req.actor, k, randomUUID(), v, true),
    );
  }
  @Put("clients/:id") async editClient(
    @Req() req: Request,
    @Body() body: unknown,
    @Param("id") id: string,
    @Res() res: any,
  ) {
    if (!z.uuid().safeParse(id).success)
      return res.status(400).json({ code: "INVALID_ID" });
    return this.manage(req, res, body, clientWriteSchema, (k, v) =>
      this.store.saveClient(req.actor, k, id, v, false),
    );
  }
  @Get("audit") async audit(
    @Req() req: Request,
    @Query("page") page: string | undefined,
    @Res() res: any,
  ) {
    if (req.actor.role !== "admin")
      return res.status(403).json({ code: "FORBIDDEN" });
    if (page === undefined) return res.json(await this.store.audits());
    const parsed = z.coerce.number().int().min(1).max(100000).safeParse(page);
    if (!parsed.success) return res.status(400).json({ code: "INVALID_PAGE" });
    return res.json(await this.store.auditPage(parsed.data));
  }
  @Get("notifications") notifications(@Req() req: Request) {
    return this.store.notifications(req.actor);
  }
  @Post("notifications/:id/read") async readNotification(
    @Req() req: Request,
    @Param("id") id: string,
    @Res() res: any,
  ) {
    if (!/^(?:\d{1,18}|stock:[0-9a-f-]{36}:\d{1,10})$/.test(id))
      return res.status(400).json({ code: "INVALID_ID" });
    return res.json(await this.store.readNotification(req.actor, id));
  }
  @Put("settings") async settingsWrite(
    @Req() req: Request,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    return this.manage(req, res, body, scheduleSchema, (k, v) =>
      this.store.saveSettings(req.actor, k, v),
    );
  }
  @Post("inventory") async productCreate(
    @Req() req: Request,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    return this.manage(req, res, body, productWriteSchema, (k, v) =>
      this.store.saveProduct(req.actor, k, randomUUID(), v, true),
    );
  }
  @Put("inventory/:id") async productUpdate(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    if (!z.uuid().safeParse(id).success)
      return res.status(400).json({ code: "INVALID_ID" });
    return this.manage(req, res, body, productWriteSchema, (k, v) =>
      this.store.saveProduct(req.actor, k, id, v, false),
    );
  }
  @Post("inventory/:id/adjustments") async adjust(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    if (!z.uuid().safeParse(id).success)
      return res.status(400).json({ code: "INVALID_ID" });
    return this.manage(req, res, body, stockAdjustmentSchema, (k, v) =>
      this.store.adjustStock(req.actor, k, id, v),
    );
  }
  private async manage<T>(
    req: Request,
    res: any,
    body: unknown,
    schema: z.ZodType<T>,
    run: (key: string, value: T) => Promise<any>,
  ) {
    if (req.actor.role !== "admin")
      return res.status(403).json({ code: "FORBIDDEN" });
    const parsed = schema.safeParse(body),
      id = key(req);
    if (!parsed.success || !id.success)
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    const result = await run(id.data, parsed.data);
    res.setHeader("Idempotency-Replayed", String(!!result.replayed));
    return res.status(result.status).json(result.body);
  }
  @Get("credit/me") async myCredit(@Req() req: Request, @Res() res: any) {
    if (req.actor.role !== "buyer")
      return res.status(403).json({ code: "FORBIDDEN" });
    const profile = await this.store.creditDetail(req.actor, req.actor.id);
    return res
      .status(profile ? 200 : 404)
      .json(profile || { code: "ACCOUNT_REQUIRED" });
  }
  @Get("credit/clients") creditClients(@Req() req: Request, @Res() res: any) {
    if (req.actor.role === "buyer")
      return res.status(403).json({ code: "FORBIDDEN" });
    return this.store.creditClients().then((v) => res.json(v));
  }
  @Get("credit/clients/:id") async creditDetail(
    @Req() req: Request,
    @Param("id") id: string,
    @Res() res: any,
  ) {
    if (req.actor.role === "buyer")
      return res.status(403).json({ code: "FORBIDDEN" });
    if (!z.uuid().safeParse(id).success)
      return res.status(400).json({ code: "INVALID_ID" });
    const result = await this.store.creditDetail(req.actor, id);
    return res.status(result ? 200 : 404).json(result || { code: "NOT_FOUND" });
  }
  @Post("credit/checkout") async creditCheckout(
    @Req() req: Request,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    if (req.actor.role === "buyer")
      return res.status(403).json({ code: "FORBIDDEN" });
    const parsed = z
        .object({
          lines: orderDraftSchema.shape.lines,
          mode: z
            .enum(["cash", "credit", "cash_and_payment", "auto"])
            .default("auto"),
          clientId: z.uuid().optional(),
          cashReceived: z
            .number()
            .int()
            .nonnegative()
            .max(2000000000)
            .optional(),
          abonoCop: z.number().int().nonnegative().max(2000000000).default(0),
          expectedCreditEnabled: z.boolean().optional(),
          expectedTotalCop: z
            .number()
            .int()
            .nonnegative()
            .max(2000000000)
            .optional(),
          expectedBalanceCop: z
            .number()
            .int()
            .nonnegative()
            .max(Number.MAX_SAFE_INTEGER)
            .optional(),
        })
        .strict()
        .safeParse(body),
      id = key(req);
    if (!parsed.success || !id.success)
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    const v = parsed.data,
      automatic = v.mode === "auto";
    if (
      automatic &&
      (v.cashReceived === undefined ||
        v.expectedTotalCop === undefined ||
        (v.clientId && v.expectedBalanceCop === undefined) ||
        (!v.clientId && (v.expectedBalanceCop || 0) !== 0))
    )
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    let client;
    if (v.clientId) {
      client = (
        await this.store.pool.query(
          'SELECT COALESCE(email,phone) AS name,credit_enabled AS "creditEnabled" FROM app_users WHERE id=$1 AND active AND NOT is_guest',
          [v.clientId],
        )
      ).rows[0];
      if (!client)
        return res.status(409).json({
          code: "CLIENT_UNAVAILABLE",
          message: "Selecciona una cuenta registrada y activa",
        });
    }
    const mode = automatic
      ? v.cashReceived! < v.expectedTotalCop!
        ? "credit"
        : v.clientId &&
            client?.creditEnabled &&
            v.cashReceived! > v.expectedTotalCop! &&
            (v.expectedBalanceCop || 0) > 0
          ? "cash_and_payment"
          : "cash"
      : v.mode;
    const abono = automatic
      ? client?.creditEnabled
        ? Math.min(
            Math.max(0, v.cashReceived! - v.expectedTotalCop!),
            v.expectedBalanceCop || 0,
          )
        : 0
      : v.abonoCop;
    if (
      (mode !== "cash" && !v.clientId) ||
      (mode === "cash_and_payment" && !abono) ||
      (!automatic && mode !== "cash_and_payment" && abono !== 0) ||
      (mode !== "credit" && v.cashReceived === undefined)
    )
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Selecciona una cuenta para registrar saldo a crédito",
      });
    const r = await this.store.create(
      req.actor,
      id.data,
      {
        lines: v.lines,
        paymentMethod: "cash",
        ...(client ? { client: { name: client.name } } : {}),
      },
      true,
      mode === "credit" && !automatic ? undefined : v.cashReceived,
      mode === "credit" ? v.clientId : undefined,
      mode === "cash_and_payment"
        ? { clientId: v.clientId!, amountCop: abono }
        : undefined,
      v.clientId,
      automatic
        ? {
            expectedTotalCop: v.expectedTotalCop!,
            expectedBalanceCop: v.expectedBalanceCop || 0,
            expectedCreditEnabled: v.expectedCreditEnabled,
          }
        : undefined,
    );
    res.setHeader("Idempotency-Replayed", String(!!r.replayed));
    return res.status(r.status).json(r.body);
  }
  @Post("credit/sales") async creditSale(
    @Req() req: Request,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    if (req.actor.role === "buyer")
      return res.status(403).json({ code: "FORBIDDEN" });
    const parsed = z
        .object({ lines: orderDraftSchema.shape.lines, clientId: z.uuid() })
        .strict()
        .safeParse(body),
      id = key(req);
    if (!parsed.success || !id.success)
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    const r = await this.store.create(
      req.actor,
      id.data,
      { lines: parsed.data.lines, paymentMethod: "cash" },
      true,
      undefined,
      parsed.data.clientId,
    );
    res.setHeader("Idempotency-Replayed", String(!!r.replayed));
    return res.status(r.status).json(r.body);
  }
  @Post("credit/sales/:id/payments") async creditPayment(
    @Req() req: Request,
    @Param("id") orderId: string,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    if (req.actor.role === "buyer")
      return res.status(403).json({ code: "FORBIDDEN" });
    const parsed = z
        .object({ amountCop: z.number().int().positive().max(2000000000) })
        .strict()
        .safeParse(body),
      id = key(req);
    if (!parsed.success || !id.success || !z.uuid().safeParse(orderId).success)
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    const r = await this.store.creditPayment(
      req.actor,
      id.data,
      orderId,
      parsed.data.amountCop,
    );
    res.setHeader("Idempotency-Replayed", String(!!r.replayed));
    return res.status(r.status).json(r.body);
  }
  @Post("credit/clients/:id/payments") async clientCreditPayment(
    @Req() req: Request,
    @Param("id") clientId: string,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    if (req.actor.role === "buyer")
      return res.status(403).json({ code: "FORBIDDEN" });
    const parsed = z
        .object({
          amountCop: z.number().int().positive().max(2000000000),
          expectedBalanceCop: z
            .number()
            .int()
            .nonnegative()
            .max(Number.MAX_SAFE_INTEGER),
        })
        .strict()
        .safeParse(body),
      id = key(req);
    if (!parsed.success || !id.success || !z.uuid().safeParse(clientId).success)
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    const result = await this.store.clientCreditPayment(
      req.actor,
      id.data,
      clientId,
      parsed.data.amountCop,
      parsed.data.expectedBalanceCop,
    );
    res.setHeader("Idempotency-Replayed", String(!!result.replayed));
    return res.status(result.status).json(result.body);
  }
  @Post("credit/openings/:id/payments") async openingCreditPayment(
    @Req() req: Request,
    @Param("id") orderId: string,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    if (req.actor.role === "buyer")
      return res.status(403).json({ code: "FORBIDDEN" });
    const parsed = z
        .object({ amountCop: z.number().int().positive().max(2000000000) })
        .strict()
        .safeParse(body),
      id = key(req);
    if (!parsed.success || !id.success || !z.uuid().safeParse(orderId).success)
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    const r = await this.store.openingCreditPayment(
      req.actor,
      id.data,
      orderId,
      parsed.data.amountCop,
    );
    res.setHeader("Idempotency-Replayed", String(!!r.replayed));
    return res.status(r.status).json(r.body);
  }
  @Post("sales") async sale(
    @Req() req: Request,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    if (req.actor.role === "buyer")
      return res.status(403).json({ code: "FORBIDDEN" });
    const parsed = saleDraftSchema.safeParse(body),
      id = key(req);
    if (!parsed.success || !id.success)
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    if (parsed.data.paymentMethod !== "cash")
      return res.status(409).json({ code: "PAYMENT_NOT_INTEGRATED" });
    const result = await this.store.create(
      req.actor,
      id.data,
      parsed.data,
      true,
      parsed.data.cashReceived,
    );
    res.setHeader("Idempotency-Replayed", String(!!result.replayed));
    return res.status(result.status).json(result.body);
  }
  @Post("sales/:id/removal") async removeSale(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    if (!z.uuid().safeParse(id).success)
      return res.status(400).json({ code: "INVALID_ID" });
    return this.manage(
      req,
      res,
      body,
      z
        .object({
          removed: z.boolean(),
          reason: z.string().trim().min(3).max(200),
        })
        .strict(),
      (key, value) =>
        this.store.removeSale(req.actor, key, id, value.removed, value.reason),
    );
  }
  @Get("sales") async sales(
    @Req() req: Request,
    @Query("page") page: string,
    @Res() res: any,
  ) {
    if (req.actor.role === "buyer")
      return res.status(403).json({ code: "FORBIDDEN" });
    const parsed = z.coerce
      .number()
      .int()
      .min(1)
      .max(100000)
      .safeParse(page ?? 1);
    if (!parsed.success) return res.status(400).json({ code: "INVALID_PAGE" });
    return res.json(await this.store.salesPage(req.actor, parsed.data));
  }
  @Get("orders") orders(@Req() req: Request) {
    return this.store.list(req.actor);
  }
  @Get("orders/:id") async order(
    @Req() req: Request,
    @Param("id") id: string,
    @Res() res: any,
  ) {
    if (!z.uuid().safeParse(id).success)
      return res.status(400).json({ code: "INVALID_ID" });
    const found = await this.store.get(req.actor, id);
    return res.status(found ? 200 : 404).json(found || { code: "NOT_FOUND" });
  }
  @Post("orders") async create(
    @Req() req: Request,
    @Body() input: unknown,
    @Res() res: any,
  ) {
    const parsed = orderDraftSchema.safeParse(input),
      id = key(req);
    if (!parsed.success || !id.success)
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Body válido e Idempotency-Key UUID son obligatorios",
        details: parsed.error?.flatten(),
      });
    const reply = await this.store.create(req.actor, id.data, parsed.data);
    res.setHeader("Idempotency-Replayed", String(!!reply.replayed));
    return res.status(reply.status).json(reply.body);
  }
  @Post("orders/:id/actions") async action(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() input: unknown,
    @Res() res: any,
  ) {
    const parsed = actionSchema.safeParse(input),
      idempotency = key(req);
    if (
      !parsed.success ||
      !idempotency.success ||
      !z.uuid().safeParse(id).success
    )
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    if (req.actor.role === "buyer" && parsed.data.action !== "cancel")
      return res.status(403).json({ code: "FORBIDDEN_ACTION" });
    const reply = await this.store.action(
      req.actor,
      idempotency.data,
      id,
      parsed.data.action,
    );
    res.setHeader("Idempotency-Replayed", String(!!reply.replayed));
    return res.status(reply.status).json(reply.body);
  }
  @Get("events") async events(
    @Req() req: Request,
    @Query("after") after = "0",
    @Res() res: any,
  ) {
    if (!/^\d{1,18}$/.test(after))
      return res.status(400).json({ code: "INVALID_CURSOR" });
    return res.json(await this.store.events(req.actor, after));
  }
}
export async function createApp(config: {
  databaseUrl: string;
  production?: boolean;
  verificationProvider?: VerificationProvider;
  googleVerifier?: GoogleVerifier;
  appleVerifier?: AppleVerifier;
  appleRevoker?: AppleRevoker;
  appleWeb?: { verifier: AppleVerifier; redirectUri: string };
  origins?: string[];
  pushSender?: PushSender;
  autoPush?: boolean;
  webDirectory?: string;
  publicContact?: PublicContact;
}) {
  const pool = new Pool(databaseOptions(config.databaseUrl));
  try {
    await pool.query("SELECT 1");
  } catch (e) {
    await pool.end();
    throw e;
  }
  const push = new PushService(pool, config.pushSender);
  let io: Server | undefined;
  const store = new Store(pool, (events) => {
    for (const event of events) {
      const rooms = event.ownerId
        ? ["owner:" + event.ownerId, "staff"]
        : "catalog";
      io?.to(rooms).emit("change", event);
    }
  });
  @Module({
    controllers: [ApiController],
    providers: [
      { provide: STORE, useValue: store },
      { provide: PUSH, useValue: push },
    ],
  })
  class AppModule {}
  const app = await NestFactory.create(AppModule, {
    logger: ["error", "warn"],
  });
  const origins = config.origins || [
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    "capacitor://localhost",
    "http://localhost",
    "https://localhost",
  ];
  if (
    config.production &&
    (!config.origins?.length ||
      config.origins.some(
        (o) =>
          !o.startsWith("https://") &&
          !["capacitor://localhost", "http://localhost"].includes(o),
      ))
  )
    throw Error("Production requires explicit HTTPS CORS allowlist");
  app.enableCors({ origin: origins, credentials: true });
  app.use(publicPages(config.publicContact));
  if (config.webDirectory) app.use(webFrontend(config.webDirectory));
  app.use(json({ limit: "512kb" }));
  app.use(demoAccess(origins, !!config.production));
  const auth = new AuthService(
    pool,
    origins,
    !!config.production,
    config.verificationProvider,
    (family) => io?.in("session:" + family).disconnectSockets(true),
    Date.now,
    config.googleVerifier,
    config.appleVerifier,
    config.appleWeb,
    config.appleRevoker,
  );
  await auth.init();
  app.use(async (req: any, res: any, next: () => void) => {
    if (req.method === "OPTIONS") return next();
    if (req.path === "/health") return next();
    if (req.path.startsWith("/auth/")) return auth.handle(req, res);
    try {
      const session = await auth.protect(req);
      req.actor = session.actor;
      req.session = session;
      next();
    } catch (e) {
      return res
        .status(e instanceof AuthError ? e.status : 401)
        .json({ code: e instanceof AuthError ? e.code : "AUTH_REQUIRED" });
    }
  });
  io = new Server(app.getHttpServer(), {
    cors: { origin: origins, credentials: true },
  });
  io.use(async (socket, next) => {
    try {
      if (
        socket.handshake.headers.origin &&
        !origins.includes(socket.handshake.headers.origin)
      )
        throw Error("ORIGIN_REJECTED");
      const nativeToken = socket.handshake.auth.accessToken;
      const req = {
        headers: nativeToken
          ? {
              "x-playita-client": "native",
              authorization: "Bearer " + String(nativeToken),
            }
          : socket.handshake.headers,
        method: "GET",
      };
      socket.data.session = await auth.identity(req);
      socket.data.authRequest = req;
      next();
    } catch {
      next(Error("AUTH_REQUIRED"));
    }
  });
  io.on("connection", (socket) => {
    const session = socket.data.session,
      actor = session.actor as Actor;
    socket.join("catalog");
    socket.join("owner:" + actor.id);
    socket.join("session:" + session.family);
    if (actor.role !== "buyer") socket.join("staff");
    const expiry = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, session.expires - Date.now()),
    );
    const check = setInterval(() => {
      void auth
        .identity(socket.data.authRequest)
        .then((current) => {
          if (current.actor.role !== actor.role) socket.disconnect(true);
        })
        .catch(() => socket.disconnect(true));
    }, 30000);
    socket.on("disconnect", () => {
      clearTimeout(expiry);
      clearInterval(check);
    });
  });
  await app.init();
  if (config.autoPush !== false) push.start();
  return {
    app,
    pool,
    store,
    push,
    auth,
    io,
    close: async () => {
      await push.stop();
      io?.disconnectSockets(true);
      await app.close();
      await pool.end();
    },
  };
}
