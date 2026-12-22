import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
test("Apple web: icono accesible, popup directo y estado verificado antes de crear sesión", async () => {
  const dom = new JSDOM("<html><head></head><body></body></html>", {
    url: "https://playita-api.onrender.com/login",
  });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    sessionStorage: dom.window.sessionStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: dom.window.navigator,
  });
  const React = await import("react");
  const { render, fireEvent, waitFor, cleanup } =
    await import("@testing-library/react");
  const originalFetch = globalThis.fetch;
  let verified = 0,
    popup = 0,
    mismatch = true;
  globalThis.fetch = async (input, init) => {
    const path = String(input);
    if (path.endsWith("/auth/options"))
      return Response.json({ apple: { available: true } });
    if (path.endsWith("/auth/apple/challenge"))
      return Response.json({
        challengeId: "challenge-id",
        nonce: "nonce",
        clientId: "co.laplayita.minimarket.web",
        redirectUri: "https://playita-api.onrender.com/login",
      });
    if (path.endsWith("/auth/apple/verify")) {
      verified++;
      assert.equal(
        JSON.parse(String(init?.body)).credential,
        "synthetic-apple-token",
      );
      return Response.json({
        actor: {
          id: "apple-buyer",
          role: "buyer",
          label: "Test",
          guest: false,
        },
        accessExpiresAt: Date.now() + 300000,
      });
    }
    throw Error("Unexpected path: " + path);
  };
  (dom.window as any).AppleID = {
    auth: {
      init: (options: any) => {
        assert.equal(options.nonce, "nonce");
        assert.equal(options.state, "challenge-id");
        assert.equal(options.usePopup, true);
      },
      signIn: () => {
        popup++;
        return Promise.resolve({
          authorization: {
            state: mismatch ? "wrong-state" : "challenge-id",
            id_token: "synthetic-apple-token",
          },
        });
      },
    },
  };
  const append = document.head.append.bind(document.head);
  document.head.append = (...nodes: any[]) => {
    append(...nodes);
    for (const node of nodes)
      if (node instanceof dom.window.HTMLScriptElement)
        queueMicrotask(() => node.dispatchEvent(new dom.window.Event("load")));
  };
  try {
    const { AppleLogin } = await import("../apps/web/src/apple-login.js");
    const view = render(<AppleLogin disabled={false} onBusy={() => {}} />);
    await waitFor(() =>
      assert.ok(view.getByRole("button", { name: "Iniciar sesión con Apple" })),
    );
    assert.ok(view.getByRole("button").querySelector("svg"));
    assert.equal(view.getByRole("button").textContent, "");
    fireEvent.click(view.getByRole("button"));
    assert.equal(popup, 1);
    await waitFor(() => assert.ok(view.getByRole("alert")));
    assert.equal(verified, 0);
    mismatch = false;
    await waitFor(() =>
      assert.equal(view.getByRole("button").hasAttribute("disabled"), false),
    );
    fireEvent.click(view.getByRole("button"));
    await waitFor(() => assert.equal(verified, 1));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
