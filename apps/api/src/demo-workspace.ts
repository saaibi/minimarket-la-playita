import { randomUUID, createHash } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import {
  productWriteSchema,
  stockAdjustmentSchema,
  scheduleSchema,
  orderDraftSchema,
  baseQuantity,
  lineTotal,
  bogotaDate,
  type Product,
  type Role,
} from "@playita/shared";
import { openingBalanceSchema } from "./opening-credit.js";
import { reportRange } from "./analytics.js";
class DemoError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}
const requireValue = (
  condition: unknown,
  code = "VALIDATION_ERROR",
  status = 409,
): void => {
  if (!condition) throw new DemoError(status, code);
};
const accountSchema = z
  .object({
    email: z.email(),
    role: z.enum(["buyer", "seller", "admin"]),
    creditEnabled: z.boolean().optional(),
    openingBalance: openingBalanceSchema.optional(),
  })
  .strict();

/** Entirely fictional workspace. This module deliberately has no database, filesystem,
 * production service, network or notification sender dependency. */
export class DemoWorkspace {
  accounts: any[];
  audits: any[] = [];
  notices: any[] = [];
  schedule = {
    days: Array.from({ length: 7 }, () => ({
      closed: false,
      open: "00:00",
      close: "23:59",
    })),
    override: "open",
    overrideDate: bogotaDate(),
    version: 1,
  };
  private receipts = new Map<
    string,
    { payload: string; body: any; status: number }
  >();
  constructor(
    readonly owner: string,
    readonly role: Role,
    readonly products: Product[],
    readonly orders: any[],
    private clock = Date.now,
  ) {
    this.accounts = [
      {
        id: owner,
        email: `${role}@demo.laplayita.example`,
        name: `${role}@demo.laplayita.example`,
        role,
        active: true,
        creditEnabled: role === "buyer",
        ...(role === "buyer"
          ? {
              openingBalance: {
                id: randomUUID(),
                amountCop: 10000,
                note: "Saldo ficticio de demostración",
              },
              openingPaid: 0,
              openingPayments: [],
            }
          : {}),
      },
      {
        id: randomUUID(),
        email: "cliente@demo.laplayita.example",
        name: "cliente@demo.laplayita.example",
        role: "buyer",
        active: true,
        creditEnabled: true,
        openingBalance: {
          id: randomUUID(),
          amountCop: 10000,
          note: "Saldo ficticio de demostración",
        },
        openingPaid: 0,
        openingPayments: [],
      },
      {
        id: randomUUID(),
        email: "vendedor@demo.laplayita.example",
        name: "vendedor@demo.laplayita.example",
        role: "seller",
        active: true,
        creditEnabled: false,
      },
    ];
    for (const p of products)
      Object.assign(p, {
        visible: true,
        minimum: p.kind === "weight" ? 1000 : 10,
        costCop: 0,
        supplier: "Proveedor de demostración",
        purchasePresentations:
          p.kind === "weight" ? ["Libra", "Arroba"] : ["Unidad", "Cubeta"],
      });
    if (role !== "buyer") {
      const p = products[1]!;
      const make = (status: string) => ({
        id: randomUUID(),
        ownerId: this.accounts[1].id,
        customerId: this.accounts[1].id,
        clientName: "cliente@demo.laplayita.example",
        status,
        paymentMethod: "cash",
        paymentStatus: status === "delivered" ? "paid" : "pending",
        totalCop: 650,
        channel: "online",
        createdAt: this.stamp(),
        lines: [
          {
            productId: p.id,
            productName: p.name,
            kind: "unit",
            presentationName: "Unidad",
            factor: 1,
            quantity: 1,
            baseQuantity: 1,
            priceCop: 650,
            totalCop: 650,
          },
        ],
      });
      const pending = make("confirmed");
      orders.push(pending, make("delivered"));
      p.stock--;
      p.reserved++;
      p.available = p.stock - p.reserved;
      this.notices.push({
        id: "1",
        kind: "order.confirmed",
        payload: { orderId: pending.id },
        createdAt: this.stamp(),
        read: false,
      });
    }
  }
  private stamp() {
    return new Date(this.clock()).toISOString();
  }
  private audit(
    kind: string,
    entityId: string,
    before: any,
    after: any,
    reason = "Acción ficticia de demostración",
  ) {
    this.audits.unshift({
      id: String(this.audits.length + 1),
      actorId: this.owner,
      kind,
      entityId,
      before: JSON.parse(
        JSON.stringify(before ?? null, (key, value) =>
          key === "photo" && value ? "Imagen ficticia configurada" : value,
        ),
      ),
      after: JSON.parse(
        JSON.stringify(after ?? null, (key, value) =>
          key === "photo" && value ? "Imagen ficticia configurada" : value,
        ),
      ),
      reason,
      createdAt: this.stamp(),
    });
    this.audits.length = Math.min(this.audits.length, 500);
  }
  private detail(id: string) {
    const c = this.accounts.find((c) => c.id === id);
    if (!c) return null;
    const orders = this.orders
      .filter((o) => o.creditClientId === id && !o.saleRemoved)
      .map((o) => ({
        ...o,
        payments: o.payments || [],
        paidCop: o.paidCop || 0,
        balanceCop: o.totalCop - (o.paidCop || 0),
      }));
    const opening = c.openingBalance
      ? {
          ...c.openingBalance,
          totalCop: c.openingBalance.amountCop,
          paidCop: c.openingPaid || 0,
          balanceCop: c.openingBalance.amountCop - (c.openingPaid || 0),
          payments: c.openingPayments || [],
          createdAt: c.createdAt || this.stamp(),
        }
      : null;
    const chargedCop =
      orders.reduce((s, o) => s + o.totalCop, 0) + (opening?.totalCop || 0);
    const paidCop =
      orders.reduce((s, o) => s + o.paidCop, 0) + (opening?.paidCop || 0);
    return {
      ...c,
      orders,
      opening,
      chargedCop,
      paidCop,
      balanceCop: chargedCop - paidCop,
      contact: "",
      accountDeleted: false,
    };
  }
  private pay(id: string, amount: number, expected?: number) {
    const d = this.detail(id);
    requireValue(d, "CLIENT_UNAVAILABLE");
    if (expected !== undefined)
      requireValue(d!.balanceCop === expected, "BALANCE_CHANGED");
    requireValue(
      Number.isSafeInteger(amount) && amount > 0 && amount <= d!.balanceCop,
      "EXCESS_PAYMENT",
    );
    const c = this.accounts.find((c) => c.id === id),
      allocations: any[] = [];
    let remaining = amount;
    if (d!.opening?.balanceCop) {
      const n = Math.min(remaining, d!.opening.balanceCop);
      c.openingPaid = (c.openingPaid || 0) + n;
      c.openingPayments ||= [];
      c.openingPayments.push({
        id: randomUUID(),
        amountCop: n,
        createdAt: this.stamp(),
      });
      remaining -= n;
      allocations.push({ kind: "opening", id: d!.opening.id, amountCop: n });
    }
    for (const order of [...this.orders]
      .reverse()
      .filter((o) => o.creditClientId === id && !o.saleRemoved)) {
      if (!remaining) break;
      const n = Math.min(remaining, order.totalCop - (order.paidCop || 0));
      if (!n) continue;
      order.paidCop = (order.paidCop || 0) + n;
      order.payments ||= [];
      order.payments.push({
        id: randomUUID(),
        amountCop: n,
        createdAt: this.stamp(),
      });
      remaining -= n;
      allocations.push({ kind: "order", id: order.id, amountCop: n });
    }
    this.audit(
      "credit.payment.receipt",
      id,
      { balanceCop: d!.balanceCop },
      { amountCop: amount, balanceCop: d!.balanceCop - amount },
    );
    return {
      id: randomUUID(),
      amountCop: amount,
      balanceCop: d!.balanceCop - amount,
      allocations,
    };
  }
  private sale(body: any, credit = false) {
    const draft = orderDraftSchema.parse({
      lines: body.lines,
      paymentMethod: body.paymentMethod || "cash",
    });
    requireValue(draft.paymentMethod === "cash", "PAYMENT_NOT_INTEGRATED", 422);
    requireValue(this.orders.length < 100, "DEMO_LIMIT", 429);
    const quantities = new Map<string, number>();
    const lines = draft.lines.map((line) => {
      const p = this.products.find((p) => p.id === line.productId);
      requireValue(p, "PRODUCT_NOT_FOUND");
      const presentation = p!.presentations.find(
        (v) => v.id === line.presentationId,
      );
      requireValue(
        p!.kind === "weight" || presentation,
        "INVALID_PRESENTATION",
      );
      const price = presentation?.priceCop ?? p!.priceCop;
      requireValue(price === line.expectedPriceCop, "PRICE_CHANGED");
      const qty = baseQuantity(p!.kind, line.quantity, presentation?.factor);
      quantities.set(p!.id, (quantities.get(p!.id) || 0) + qty);
      requireValue(
        quantities.get(p!.id)! <= p!.available,
        "INSUFFICIENT_STOCK",
      );
      return {
        ...line,
        productName: p!.name,
        kind: p!.kind,
        presentationName: presentation?.name,
        factor: presentation?.factor || 1,
        baseQuantity: qty,
        priceCop: price,
        totalCop: lineTotal(p!.kind, line.quantity, price),
      };
    });
    const total = lines.reduce((s, l) => s + l.totalCop, 0),
      received = body.cashReceived ?? 0;
    requireValue(
      Number.isSafeInteger(received) && received >= 0 && received <= 2000000000,
    );
    const client = body.clientId
      ? this.accounts.find((c) => c.id === body.clientId && c.active)
      : null;
    if (body.clientId) requireValue(client, "CLIENT_UNAVAILABLE");
    const debt = client ? this.detail(client.id)!.balanceCop : 0;
    if (body.expectedTotalCop !== undefined)
      requireValue(body.expectedTotalCop === total, "TOTAL_CHANGED");
    if (body.expectedBalanceCop !== undefined)
      requireValue(body.expectedBalanceCop === debt, "BALANCE_CHANGED");
    if (body.expectedCreditEnabled !== undefined)
      requireValue(
        body.expectedCreditEnabled === !!client?.creditEnabled,
        "CREDIT_CHANGED",
      );
    const owed = credit ? total - Math.min(total, received) : 0;
    requireValue(!owed || client?.creditEnabled, "CREDIT_DISABLED");
    requireValue(credit || received >= total, "INSUFFICIENT_CASH");
    const abono = client?.creditEnabled
      ? Math.min(Math.max(0, received - total), debt)
      : 0;
    const order: any = {
      id: randomUUID(),
      ownerId: this.owner,
      customerId: client?.id,
      status: "delivered",
      paymentMethod: "cash",
      paymentStatus: owed ? "pending" : "paid",
      clientName: client?.name || "Cliente general de demostración",
      totalCop: total,
      createdAt: this.stamp(),
      channel: "pos",
      cashReceived: received,
      cashChange: Math.max(0, received - total - abono),
      lines,
    };
    if (owed)
      Object.assign(order, {
        creditClientId: client.id,
        paidCop: Math.min(total, received),
        payments: received
          ? [
              {
                id: randomUUID(),
                amountCop: Math.min(total, received),
                createdAt: this.stamp(),
              },
            ]
          : [],
      });
    if (abono) this.pay(client.id, abono, debt);
    for (const p of this.products) {
      p.stock -= quantities.get(p.id) || 0;
      p.available = p.stock - p.reserved;
    }
    this.orders.unshift(order);
    this.audit("sale", order.id, null, { totalCop: total });
    return order;
  }
  private opening(c: any, input: any) {
    if (!input) return;
    const v = openingBalanceSchema.parse(input);
    requireValue(c.creditEnabled, "CREDIT_DISABLED");
    if (c.openingBalance) {
      requireValue(
        c.openingBalance.amountCop === v.amountCop &&
          c.openingBalance.note === v.note,
        "OPENING_ALREADY_RECORDED",
      );
      return;
    }
    c.openingBalance = { id: randomUUID(), ...v };
    c.openingPaid = 0;
    c.openingPayments = [];
    this.audit("credit.opening", c.id, null, v);
  }
  handle(req: Request, res: Response): Response | undefined {
    if (this.role === "buyer") {
      if (req.method === "GET" && req.path === "/credit/me")
        return res.json(this.detail(this.owner));
      return;
    }
    const path = req.path,
      body = req.body || {},
      method = req.method;
    const known =
      path === "/clients" ||
      path === "/audit" ||
      path === "/settings" ||
      path === "/notifications" ||
      path === "/sales" ||
      path === "/reports/business" ||
      path.startsWith("/auth/users") ||
      path === "/auth/customers" ||
      path.startsWith("/credit/") ||
      path.startsWith("/inventory") ||
      /^\/(orders|notifications|sales)\/[^/]+\/(actions|read|removal)$/.test(
        path,
      ) ||
      /^\/clients\//.test(path);
    if (!known) return;
    const writing = method !== "GET";
    const adminOnly =
      path === "/audit" ||
      path.startsWith("/auth/") ||
      path === "/reports/business" ||
      (writing &&
        (path.startsWith("/inventory") ||
          path === "/settings" ||
          path.startsWith("/clients") ||
          path.endsWith("/removal")));
    if (adminOnly && this.role !== "admin")
      return res.status(403).json({ code: "FORBIDDEN" });
    const payload = createHash("sha256")
        .update(JSON.stringify({ method, path, body }))
        .digest("hex"),
      key = String(req.headers["idempotency-key"] || "");
    // Account management matches the live API (no idempotency header); other writes require a UUID.
    const idempotent =
      writing &&
      !path.startsWith("/auth/") &&
      !path.startsWith("/notifications");
    if (idempotent && !z.uuid().safeParse(key).success)
      return res.status(400).json({ code: "VALIDATION_ERROR" });
    const prior = key ? this.receipts.get(key) : undefined;
    if (prior)
      return prior.payload === payload
        ? res.status(prior.status).json(prior.body)
        : res.status(409).json({ code: "IDEMPOTENCY_MISMATCH" });
    const snapshot = writing
      ? structuredClone({
          products: this.products,
          orders: this.orders,
          accounts: this.accounts,
          audits: this.audits,
          notices: this.notices,
          schedule: this.schedule,
        })
      : null;
    try {
      const result = this.route(req);
      if (!result) return res.status(403).json({ code: "DEMO_RESTRICTED" });
      if (key && writing) {
        requireValue(this.receipts.size < 500, "DEMO_LIMIT", 429);
        this.receipts.set(key, {
          payload,
          body: structuredClone(result.body),
          status: result.status || 200,
        });
      }
      return res.status(result.status || 200).json(result.body);
    } catch (error) {
      if (snapshot) {
        this.products.splice(0, this.products.length, ...snapshot.products);
        this.orders.splice(0, this.orders.length, ...snapshot.orders);
        this.accounts = snapshot.accounts;
        this.audits = snapshot.audits;
        this.notices = snapshot.notices;
        this.schedule = snapshot.schedule;
      }
      if (error instanceof z.ZodError)
        return res.status(400).json({ code: "VALIDATION_ERROR" });
      return res.status(error instanceof DemoError ? error.status : 400).json({
        code: error instanceof DemoError ? error.code : "VALIDATION_ERROR",
      });
    }
  }
  private route(req: Request): { body: any; status?: number } | undefined {
    const path = req.path,
      body = req.body || {},
      method = req.method,
      parts = path.split("/"),
      id = parts[2];
    if (method === "GET") {
      if (path === "/inventory") return { body: this.products };
      if (path === "/settings") return { body: this.schedule };
      if (path === "/notifications") return { body: this.notices };
      if (path === "/clients")
        return {
          body: this.accounts
            .filter((c) => c.active)
            .map((c) => ({ ...c, name: c.email })),
        };
      if (path === "/auth/users")
        return { body: this.accounts.filter((c) => c.role !== "buyer") };
      if (path === "/auth/customers")
        return { body: this.accounts.filter((c) => c.role === "buyer") };
      if (path === "/credit/clients")
        return { body: this.accounts.map((c) => this.detail(c.id)) };
      if (path.startsWith("/credit/clients/")) {
        const d = this.detail(parts[3]!);
        requireValue(d, "NOT_FOUND", 404);
        return { body: d };
      }
      if (path === "/credit/me") return { body: this.detail(this.owner) };
      if (path === "/audit" || path === "/sales") {
        const page = z.coerce
            .number()
            .int()
            .min(1)
            .max(100000)
            .parse(req.query?.page || 1),
          size = path === "/audit" ? 50 : 20;
        const items =
          path === "/audit"
            ? this.audits
            : this.orders.filter(
                (o) => o.status === "delivered" && !o.saleRemoved,
              );
        return {
          body:
            path === "/audit" && !req.query?.page
              ? items
              : {
                  page,
                  pageSize: size,
                  total: items.length,
                  items: items.slice((page - 1) * size, page * size),
                  totalCop: items.reduce((s, o) => s + (o.totalCop || 0), 0),
                },
        };
      }
      if (path === "/reports/business") {
        const range = reportRange(req.query?.from, req.query?.to);
        requireValue(range, "INVALID_DATE_RANGE", 400);
        const sales = this.orders.filter(
          (o) =>
            o.status === "delivered" &&
            !o.saleRemoved &&
            bogotaDate(new Date(o.createdAt)) >= range!.from &&
            bogotaDate(new Date(o.createdAt)) <= range!.to,
        );
        const cash = sales.reduce(
            (s, o) =>
              s +
              (o.creditClientId
                ? (o.payments || [])
                    .filter((p: any) => p.createdAt === o.createdAt)
                    .reduce((s: number, p: any) => s + p.amountCop, 0)
                : o.totalCop),
            0,
          ),
          total = sales.reduce((s, o) => s + o.totalCop, 0);
        const tops = new Map<string, number>();
        for (const o of sales)
          for (const l of o.lines)
            tops.set(
              l.productName,
              (tops.get(l.productName) || 0) + l.totalCop,
            );
        return {
          body: {
            ...range,
            timezone: "America/Bogota",
            salesCop: total,
            saleCount: sales.length,
            cashCop: cash,
            creditCop: total - cash,
            paymentsCop: this.audits
              .filter(
                (a) =>
                  a.kind === "credit.payment.receipt" &&
                  bogotaDate(new Date(a.createdAt)) >= range!.from &&
                  bogotaDate(new Date(a.createdAt)) <= range!.to,
              )
              .reduce((s, a) => s + a.after.amountCop, 0),
            balanceCop: this.accounts.reduce(
              (s, c) => s + this.detail(c.id)!.balanceCop,
              0,
            ),
            daily: sales.map((o) => ({
              day: bogotaDate(new Date(o.createdAt)),
              totalCop: o.totalCop,
              cashCop: o.creditClientId ? 0 : o.totalCop,
              creditCop: o.creditClientId ? o.totalCop : 0,
            })),
            topProducts: [...tops].map(([name, totalCop]) => ({
              name,
              totalCop,
            })),
            inventory: {
              available: this.products.filter(
                (p) => p.available > (p.minimum || 0),
              ).length,
              low: this.products.filter(
                (p) => p.available > 0 && p.available <= (p.minimum || 0),
              ).length,
              out: this.products.filter((p) => p.available === 0).length,
            },
          },
        };
      }
    }
    if (method === "PUT" && path === "/settings") {
      const v = scheduleSchema.parse(body);
      requireValue(v.version === this.schedule.version, "VERSION_CONFLICT");
      const old = this.schedule;
      this.schedule = {
        ...v,
        overrideDate: bogotaDate(),
        version: v.version + 1,
      };
      this.audit("schedule", "store", old, this.schedule);
      return { body: this.schedule };
    }
    if (
      (method === "POST" && path === "/inventory") ||
      (method === "PUT" && parts[1] === "inventory" && parts.length === 3)
    ) {
      const v = productWriteSchema.parse(body),
        old = this.products.find((p) => p.id === id);
      requireValue(this.products.length < 30 || old, "DEMO_LIMIT", 429);
      if (method === "PUT") {
        requireValue(old && old.version === v.version, "VERSION_CONFLICT");
        requireValue(old!.kind === v.kind, "KIND_IMMUTABLE");
        requireValue(v.initialStock === undefined, "USE_ADJUSTMENT");
      }
      const product = {
        ...old,
        ...v,
        id: old?.id || randomUUID(),
        presentations: v.presentations.map((p) => ({
          ...p,
          id: p.id || randomUUID(),
        })),
        stock: old?.stock ?? v.initialStock ?? 0,
        reserved: old?.reserved || 0,
        version: (old?.version || 0) + 1,
      };
      product.priceCop =
        product.kind === "unit"
          ? product.presentations.find((p) => p.factor === 1)!.priceCop
          : product.priceCop;
      const value = { ...product, available: product.stock - product.reserved };
      // Keep demo memory bounded even when a reviewer tries the camera repeatedly.
      requireValue(
        this.products.reduce(
          (s, p) => s + (p.id === old?.id ? 0 : p.photo?.length || 0),
          0,
        ) +
          (value.photo?.length || 0) <=
          1500000,
        "DEMO_PHOTO_LIMIT",
        422,
      );
      if (old) this.products.splice(this.products.indexOf(old), 1, value);
      else this.products.push(value);
      this.audit(
        old ? "product.updated" : "product.created",
        value.id,
        old || null,
        value,
      );
      return { body: { id: value.id }, status: old ? 200 : 201 };
    }
    if (
      method === "POST" &&
      parts[1] === "inventory" &&
      parts[3] === "adjustments"
    ) {
      const v = stockAdjustmentSchema.parse(body),
        p = this.products.find((p) => p.id === id);
      requireValue(p && p.version === v.version, "VERSION_CONFLICT");
      requireValue(
        p!.stock + v.delta >= p!.reserved && p!.stock + v.delta <= 100000000,
        "RESERVED_STOCK",
      );
      const before = structuredClone(p);
      if (v.presentationPrices) {
        requireValue(
          p!.kind === "unit" &&
            v.presentationPrices.length === p!.presentations.length &&
            v.presentationPrices.every((x) =>
              p!.presentations.some((p) => p.id === x.id),
            ),
          "PRESENTATION_CHANGED",
        );
        for (const x of v.presentationPrices)
          p!.presentations.find((p) => p.id === x.id)!.priceCop = x.priceCop;
        p!.priceCop = p!.presentations.find((x) => x.factor === 1)!.priceCop;
      }
      if (v.priceCop !== undefined) {
        requireValue(p!.kind === "weight", "PRESENTATION_CHANGED");
        p!.priceCop = v.priceCop;
      }
      p!.stock += v.delta;
      p!.available = p!.stock - p!.reserved;
      p!.version++;
      this.audit("stock.adjusted", id!, before, p, v.reason);
      return { body: { id: p!.id } };
    }
    if (
      method === "POST" &&
      (path === "/sales" ||
        path === "/credit/checkout" ||
        path === "/credit/sales")
    )
      return { body: this.sale(body, path !== "/sales"), status: 201 };
    if (
      method === "POST" &&
      parts[1] === "credit" &&
      parts[2] === "clients" &&
      parts[4] === "payments"
    )
      return {
        body: this.pay(
          parts[3]!,
          z.number().int().positive().max(2000000000).parse(body.amountCop),
          z.number().int().nonnegative().parse(body.expectedBalanceCop),
        ),
      };
    if (
      method === "POST" &&
      parts[1] === "credit" &&
      ["sales", "openings"].includes(parts[2]!) &&
      parts[4] === "payments"
    ) {
      const client =
        parts[2] === "sales"
          ? this.orders.find((o) => o.id === parts[3])?.creditClientId
          : this.accounts.find((c) => c.openingBalance?.id === parts[3])?.id;
      requireValue(client, "NOT_FOUND", 404);
      return {
        body: this.pay(
          client,
          z.number().int().positive().parse(body.amountCop),
        ),
      };
    }
    if (method === "POST" && path === "/auth/users/assign-role") {
      const v = accountSchema.parse(body);
      requireValue(this.accounts.length < 50, "DEMO_LIMIT", 429);
      let c = this.accounts.find((c) => c.email === v.email);
      if (c) {
        requireValue(
          c.id !== this.owner || v.role === this.role,
          "CANNOT_CHANGE_SELF_ROLE",
        );
        Object.assign(c, {
          role: v.role,
          creditEnabled: v.creditEnabled ?? c.creditEnabled,
        });
      } else {
        c = {
          id: randomUUID(),
          ...v,
          name: v.email,
          active: true,
          createdAt: this.stamp(),
          creditEnabled: !!v.creditEnabled,
        };
        delete c.openingBalance;
        this.accounts.push(c);
      }
      this.opening(c, v.openingBalance);
      this.audit("account.role", c.id, null, v);
      return { body: c };
    }
    if (
      method === "POST" &&
      parts[1] === "auth" &&
      parts[2] === "users" &&
      parts[4] === "credit"
    ) {
      const c = this.accounts.find((c) => c.id === parts[3]);
      requireValue(c, "NOT_FOUND", 404);
      requireValue(typeof body.creditEnabled === "boolean");
      if (body.email) {
        requireValue(c.role === "buyer", "FORBIDDEN", 403);
        const email = z.email().parse(body.email);
        requireValue(
          !this.accounts.some((x) => x !== c && x.email === email),
          "EMAIL_IN_USE",
        );
        c.email = email;
        c.name = email;
      }
      c.creditEnabled = body.creditEnabled;
      this.opening(c, body.openingBalance);
      this.audit("account.credit", c.id, null, body);
      return { body: c };
    }
    if (
      method === "POST" &&
      parts[1] === "auth" &&
      parts[2] === "users" &&
      parts[4] === "disable"
    ) {
      const c = this.accounts.find((c) => c.id === parts[3]);
      requireValue(c, "NOT_FOUND", 404);
      requireValue(c.id !== this.owner, "CANNOT_DISABLE_SELF");
      c.active = false;
      return { body: { ok: true } };
    }
    if (method === "POST" && parts[1] === "sales" && parts[3] === "removal") {
      const o = this.orders.find((o) => o.id === id);
      requireValue(o, "NOT_FOUND", 404);
      requireValue(
        typeof body.removed === "boolean" &&
          typeof body.reason === "string" &&
          body.reason.length >= 3,
      );
      o.saleRemoved = body.removed;
      this.audit(
        body.removed ? "sale.removed" : "sale.restored",
        id!,
        null,
        body,
        body.reason,
      );
      return { body: { id, removed: body.removed } };
    }
    if (
      method === "POST" &&
      parts[1] === "notifications" &&
      parts[3] === "read"
    ) {
      const n = this.notices.find((n) => n.id === id);
      requireValue(n, "NOT_FOUND", 404);
      n.read = true;
      return { body: { ok: true } };
    }
    if (method === "POST" && parts[1] === "orders" && parts[3] === "actions") {
      const o = this.orders.find((o) => o.id === id);
      requireValue(o, "NOT_FOUND", 404);
      requireValue(
        !["delivered", "cancelled"].includes(o.status),
        "ORDER_CLOSED",
      );
      const action = body.action;
      const status = o.status;
      if (action === "accept") {
        requireValue(status === "confirmed", "INVALID_STATE");
        o.status = "accepted";
      } else if (action === "ready") {
        requireValue(status === "accepted", "INVALID_STATE");
        o.status = "ready";
      } else if (action === "pay_cash") {
        requireValue(o.paymentStatus !== "paid", "INVALID_PAYMENT");
        o.paymentStatus = "paid";
      } else if (action === "deliver") {
        requireValue(
          status === "ready" && o.paymentStatus === "paid",
          "NOT_DELIVERABLE",
        );
        o.status = "delivered";
      } else if (action === "cancel") {
        requireValue(o.paymentStatus !== "paid", "REFUND_REQUIRED");
        o.status = "cancelled";
      } else throw new DemoError(400, "INVALID_ACTION");
      if (["delivered", "cancelled"].includes(o.status))
        for (const l of o.lines) {
          const p = this.products.find((p) => p.id === l.productId)!;
          p.reserved -= l.baseQuantity;
          if (o.status === "delivered") p.stock -= l.baseQuantity;
          p.available = p.stock - p.reserved;
        }
      this.notices.unshift({
        id: String(this.notices.length + 1),
        kind: "order." + o.status,
        payload: { orderId: o.id },
        createdAt: this.stamp(),
        read: false,
      });
      return { body: o };
    }
  }
}
