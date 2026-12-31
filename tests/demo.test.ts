import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { demoAccess, demoCredentials } from "../apps/api/src/demo.js";

function harness() {
  let now = Date.now();
  const middleware = demoAccess(["https://shop.example"], true, () => now);
  let productionCalls = 0;
  function call(
    path: string,
    options: {
      method?: string;
      body?: any;
      headers?: Record<string, string>;
    } = {},
  ) {
    let status = 200,
      data: any;
    const headers: Record<string, any> = {};
    const req = {
      path: path.split("?")[0],
      query: Object.fromEntries(
        new URL(path, "https://shop.example").searchParams,
      ),
      method: options.method || "GET",
      body: options.body,
      headers: { "x-playita-client": "native", ...options.headers },
      socket: { remoteAddress: "127.0.0.1" },
      is: (type: string) => type === "application/json",
    };
    const res: any = {
      setHeader: (key: string, value: unknown) => {
        headers[key] = value;
      },
      status: (value: number) => {
        status = value;
        return res;
      },
      json: (value: unknown) => {
        data = structuredClone(value);
        return res;
      },
    };
    middleware(req as any, res, () => {
      productionCalls++;
    });
    return { status, data, headers };
  }
  const login = (headers = {}) =>
    call("/auth/demo/login", {
      method: "POST",
      body: demoCredentials,
      headers,
    });
  return {
    call,
    login,
    advance: () => {
      now += 86400001;
    },
    productionCalls: () => productionCalls,
  };
}

test("demo: buyer sessions are separate, reject staff routes and never reach production", () => {
  const h = harness(),
    a = h.login().data,
    b = h.login().data;
  assert.equal(a.actor.role, "buyer");
  assert.equal(a.actor.demo, true);
  assert.notEqual(a.actor.id, b.actor.id);
  const headers = { authorization: "Bearer " + a.accessToken };
  for (const path of [
    "/clients",
    "/auth/users",
    "/credit/clients",
    "/reports/business",
    "/unknown",
  ]) {
    assert.equal(h.call(path, { headers }).status, 403);
    assert.equal(
      h.call(path, { method: "POST", headers, body: {} }).status,
      403,
    );
  }
  assert.equal(h.call("/push/options", { headers }).data.available, false);
  assert.equal(h.productionCalls(), 0);
  h.call("/inventory", { headers: { authorization: "Bearer ordinary-token" } });
  assert.equal(h.productionCalls(), 1);
});

test("demo orders: stock aggregated across lines, idempotency, cancel and cross-session privacy", () => {
  const h = harness(),
    a = h.login().data,
    b = h.login().data;
  const headers = {
    authorization: "Bearer " + a.accessToken,
    "idempotency-key": randomUUID(),
  };
  const product = h.call("/inventory", { headers }).data[1];
  const line = {
    productId: product.id,
    presentationId: product.presentations[0].id,
    quantity: 2,
    expectedPriceCop: 650,
  };
  const body = { lines: [line], paymentMethod: "cash" };
  const first = h.call("/orders", { method: "POST", headers, body });
  assert.equal(first.status, 201);
  assert.equal(first.data.totalCop, 1300);
  assert.equal(
    h.call("/orders", { method: "POST", headers, body }).data.id,
    first.data.id,
  );
  assert.equal(h.call("/inventory", { headers }).data[1].available, 58);
  assert.equal(
    h.call("/inventory", {
      headers: { authorization: "Bearer " + b.accessToken },
    }).data[1].available,
    60,
  );
  assert.equal(
    h.call("/orders/" + first.data.id, {
      headers: { authorization: "Bearer " + b.accessToken },
    }).status,
    404,
  );
  const oversized = h.call("/orders", {
    method: "POST",
    headers: { ...headers, "idempotency-key": randomUUID() },
    body: {
      ...body,
      lines: [
        { ...line, quantity: 30 },
        { ...line, quantity: 30 },
      ],
    },
  });
  assert.equal(oversized.status, 409);
  assert.equal(h.call("/inventory", { headers }).data[1].available, 58);
  assert.equal(
    h.call("/orders", {
      method: "POST",
      headers,
      body: { ...body, lines: [{ ...line, quantity: 3 }] },
    }).status,
    409,
  );
  for (let i = 0; i < 2; i++)
    assert.equal(
      h.call("/orders/" + first.data.id + "/actions", {
        method: "POST",
        headers,
        body: { action: "cancel" },
      }).status,
      200,
    );
  assert.equal(h.call("/inventory", { headers }).data[1].available, 60);
  assert.equal(h.productionCalls(), 0);
});

test("demo authentication: web cookies, CSRF, refresh, logout, expiration and forged tokens fail closed", () => {
  const h = harness();
  assert.equal(
    h.call("/auth/demo/login", {
      method: "POST",
      body: { ...demoCredentials, password: "wrong" },
    }).status,
    401,
  );
  assert.equal(
    h.login({ "x-playita-client": "web", origin: "https://evil.example" })
      .status,
    403,
  );
  const result = h.login({
    "x-playita-client": "web",
    origin: "https://shop.example",
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.accessToken, undefined);
  const cookies: string[] = result.headers["Set-Cookie"];
  assert.ok(
    cookies.every((c) => c.includes("Secure") && c.includes("SameSite=Lax")),
  );
  assert.ok(cookies[0]!.includes("HttpOnly"));
  const cookie = cookies.map((c) => c.split(";")[0]!).join("; ");
  const csrf = cookies[2]!.split(";")[0]!.split("=")[1]!;
  const headers = {
    "x-playita-client": "web",
    cookie,
    origin: "https://shop.example",
  };
  assert.equal(
    h.call("/auth/me", { headers: { ...headers, origin: "" } }).status,
    200,
  );
  assert.equal(
    h.call("/auth/logout", { method: "POST", headers, body: {} }).status,
    403,
  );
  assert.equal(
    h.call("/auth/refresh", {
      method: "POST",
      headers: { ...headers, "x-csrf-token": csrf },
      body: {},
    }).status,
    200,
  );
  assert.equal(
    h.call("/auth/logout", {
      method: "POST",
      headers: { ...headers, "x-csrf-token": csrf },
      body: {},
    }).status,
    200,
  );
  assert.equal(h.call("/auth/me", { headers }).status, 401);
  const a = h.login().data;
  h.advance();
  assert.equal(
    h.call("/inventory", {
      headers: { authorization: "Bearer " + a.accessToken },
    }).status,
    401,
  );
  assert.equal(
    h.call("/inventory", { headers: { authorization: "Bearer demo_forged" } })
      .status,
    401,
  );
  assert.equal(h.productionCalls(), 0);
});

test("demo works through the native session client, vault restore and authenticated order transport", async () => {
  const { SessionClient } =
    await import("../packages/mobile/src/session-client.js");
  const h = harness();
  const values = new Map<string, string>();
  const config = {
    base: "https://shop.example",
    mode: "native" as const,
    vault: {
      get: async (k: string) => values.get(k) || null,
      set: async (k: string, v: string) => {
        values.set(k, v);
      },
      remove: async (k: string) => {
        values.delete(k);
      },
    },
    fetch: (async (url: any, init: any) => {
      const reply = h.call(new URL(String(url)).pathname, {
        method: init.method || "GET",
        headers: Object.fromEntries(new Headers(init.headers)),
        body: init.body ? JSON.parse(init.body) : undefined,
      });
      return Response.json(reply.data, { status: reply.status });
    }) as typeof fetch,
  };
  const first = new SessionClient(config);
  await first.demo(demoCredentials.email, demoCredentials.password);
  assert.equal(first.current?.actor.demo, true);
  const second = new SessionClient(config);
  await second.restore();
  assert.equal(second.current?.actor.id, first.current?.actor.id);
  assert.equal(second.current?.actor.demo, true);
  assert.equal((await second.request("/inventory")).ok, true);
  await second.logout();
  assert.equal(second.current, null);
  assert.equal(h.productionCalls(), 0);
});

test("staff demo: complete inventory, accounts, checkout, global payments, orders, reports and role isolation", () => {
  const h = harness();
  const signIn = (email: string) =>
    h.call("/auth/demo/login", {
      method: "POST",
      body: { ...demoCredentials, email },
    }).data;
  const admin = signIn("demo-admin@laplayita.example"),
    seller = signIn("demo-vendedor@laplayita.example");
  assert.equal(admin.actor.role, "admin");
  assert.equal(seller.actor.role, "seller");
  const headers = { authorization: "Bearer " + admin.accessToken };
  const sellerHeaders = { authorization: "Bearer " + seller.accessToken };
  const mutate = (
    path: string,
    body: any,
    method = "POST",
    key = randomUUID(),
  ) =>
    h.call(path, {
      method,
      body,
      headers: { ...headers, "idempotency-key": key },
    });
  const initial = h.call("/inventory", { headers }).data;
  const v = {
    name: "Producto ficticio",
    kind: "weight",
    weightUnit: "kg",
    priceCop: 2000,
    costCop: 1000,
    minimum: 1000,
    visible: true,
    initialStock: 5000,
    presentations: [],
    purchasePresentations: ["Kilo", "Bulto"],
  };
  const created = mutate("/inventory", v);
  assert.equal(created.status, 201);
  const id = created.data.id;
  assert.equal(
    mutate("/inventory/" + id + "/adjustments", {
      delta: 1000,
      version: 1,
      reason: "Ingreso ficticio",
    }).status,
    200,
  );
  assert.equal(
    h.call("/inventory", { headers }).data.find((p: any) => p.id === id).stock,
    6000,
  );
  const old = h
    .call("/inventory", { headers })
    .data.find((p: any) => p.id === id);
  assert.equal(
    mutate("/inventory/" + id + "/adjustments", {
      delta: -7000,
      version: 2,
      reason: "Prueba inválida",
    }).status,
    409,
  );
  assert.deepEqual(
    h.call("/inventory", { headers }).data.find((p: any) => p.id === id),
    old,
  );
  assert.equal(
    h.call("/inventory", { headers: sellerHeaders }).data.length,
    initial.length,
  );
  assert.equal(h.call("/auth/users", { headers: sellerHeaders }).status, 403);
  assert.equal(
    h.call("/inventory", { method: "POST", body: v, headers: sellerHeaders })
      .status,
    403,
  );
  const accounts = h.call("/credit/clients", { headers }).data;
  const client = accounts.find((c: any) => c.creditEnabled);
  assert.equal(client.balanceCop, 10000);
  const egg = initial[1];
  const lines = [
    {
      productId: egg.id,
      presentationId: egg.presentations[0].id,
      quantity: 1,
      expectedPriceCop: 650,
    },
  ];
  const sale = mutate("/credit/checkout", {
    lines,
    mode: "auto",
    clientId: client.id,
    cashReceived: 0,
    expectedTotalCop: 650,
    expectedBalanceCop: 10000,
    expectedCreditEnabled: true,
  });
  assert.equal(sale.status, 201);
  assert.equal(sale.data.creditClientId, client.id);
  assert.equal(
    h.call("/credit/clients/" + client.id, { headers }).data.balanceCop,
    10650,
  );
  const key = randomUUID();
  const payment = mutate(
    "/credit/clients/" + client.id + "/payments",
    { amountCop: 10300, expectedBalanceCop: 10650 },
    "POST",
    key,
  );
  assert.equal(payment.status, 200);
  assert.equal(payment.data.allocations.length, 2);
  assert.equal(payment.data.balanceCop, 350);
  assert.deepEqual(
    mutate(
      "/credit/clients/" + client.id + "/payments",
      { amountCop: 10300, expectedBalanceCop: 10650 },
      "POST",
      key,
    ).data,
    payment.data,
  );
  assert.equal(
    h.call("/credit/clients/" + client.id, { headers }).data.balanceCop,
    350,
  );
  assert.equal(
    mutate("/credit/clients/" + client.id + "/payments", {
      amountCop: 351,
      expectedBalanceCop: 350,
    }).status,
    409,
  );
  const order = h
    .call("/orders", { headers })
    .data.find((o: any) => o.status === "confirmed");
  for (const action of ["accept", "ready", "pay_cash", "deliver"])
    assert.equal(
      mutate("/orders/" + order.id + "/actions", { action }).status,
      200,
    );
  const schedule = h.call("/settings", { headers }).data;
  assert.equal(
    mutate("/settings", { ...schedule, override: "closed" }, "PUT").status,
    200,
  );
  assert.equal(h.call("/settings", { headers }).data.override, "closed");
  assert.equal(
    mutate("/settings", { ...schedule, override: "open" }, "PUT").status,
    409,
  );
  const newAccount = h.call("/auth/users/assign-role", {
    method: "POST",
    headers,
    body: {
      email: "ficticio@demo.example",
      role: "buyer",
      creditEnabled: true,
      openingBalance: { amountCop: 500, note: "Saldo de prueba" },
    },
  });
  assert.equal(newAccount.status, 200);
  assert.equal(
    h
      .call("/auth/customers", { headers })
      .data.find((c: any) => c.email === "ficticio@demo.example").openingBalance
      .amountCop,
    500,
  );
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
  }).format(new Date());
  const report = h.call("/reports/business?from=" + day + "&to=" + day, {
    headers,
  });
  assert.equal(report.status, 200);
  assert.ok(report.data.salesCop >= 650);
  assert.ok(h.call("/audit?page=1", { headers }).data.items.length > 0);
  assert.equal(
    h.call("/reports/business?from=" + day + "&to=" + day, {
      headers: sellerHeaders,
    }).status,
    403,
  );
  assert.equal(h.productionCalls(), 0);
});

test("buyer demo exposes only its own fictional opening credit profile", () => {
  const h = harness(),
    a = h.login().data;
  const headers = { authorization: "Bearer " + a.accessToken };
  const profile = h.call("/credit/me", { headers });
  assert.equal(profile.status, 200);
  assert.equal(profile.data.id, a.actor.id);
  assert.equal(profile.data.creditEnabled, true);
  assert.equal(profile.data.opening.balanceCop, 10000);
  assert.equal(h.call("/credit/clients", { headers }).status, 403);
  assert.equal(h.productionCalls(), 0);
});
