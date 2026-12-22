import React, { useEffect, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { SessionError } from "@playita/mobile";
import { auth } from "./session.js";
import { Button } from "./material.js";
const AppleNative = registerPlugin<{
  signIn(options: { nonce: string }): Promise<{ credential: string }>;
}>("PlayitaApple");
export function AppleLogin({
  disabled,
  onBusy,
}: {
  disabled: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const [available, setAvailable] = useState(false),
    [error, setError] = useState("");
  const supported =
    Capacitor.getPlatform() === "ios" &&
    Capacitor.isPluginAvailable("PlayitaApple");
  useEffect(() => {
    if (!supported) return;
    let active = true;
    void auth
      .appleOptions()
      .then((options) => {
        if (active) setAvailable(options.available);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  if (!supported || !available) return null;
  async function signIn() {
    onBusy(true);
    setError("");
    try {
      await auth.apple(
        async (challenge) => (await AppleNative.signIn(challenge)).credential,
      );
    } catch (e) {
      if (e instanceof Error && e.message === "APPLE_CANCELLED") return;
      setError(
        e instanceof SessionError &&
          e.code === "ACCOUNT_EXISTS_USE_EXISTING_LOGIN"
          ? "Esta cuenta ya tiene otro acceso. Entra con Google para conservar tus pedidos y tu crédito."
          : "No fue posible entrar con Apple. Inténtalo de nuevo.",
      );
    } finally {
      onBusy(false);
    }
  }
  return (
    <div className="apple-login">
      <Button
        className="apple-button"
        aria-label="Iniciar sesión con Apple"
        title="Iniciar sesión con Apple"
        disabled={disabled}
        onClick={() => void signIn()}
      >
        <span aria-hidden="true"></span>
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
