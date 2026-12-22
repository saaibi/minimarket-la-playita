import React, { useEffect, useRef, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { SessionError } from "@playita/mobile";
import { loadAppleSdk, type AppleWebSdk } from "./apple-web-sdk.js";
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
  const native = Capacitor.isNativePlatform();
  const web = useRef<{
    sdk: AppleWebSdk;
    challenge: Awaited<ReturnType<typeof auth.prepareApple>>;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const supported =
    !native ||
    (Capacitor.getPlatform() === "ios" &&
      Capacitor.isPluginAvailable("PlayitaApple"));
  useEffect(() => {
    if (!supported) return;
    let active = true;
    const refresh = !native
      ? setTimeout(() => setAttempt((value) => value + 1), 240000)
      : undefined;
    void auth
      .appleOptions()
      .then(async (options) => {
        if (!options.available) return;
        if (!native) {
          const sdk = await loadAppleSdk();
          if (!active) return;
          const challenge = await auth.prepareApple();
          if (!challenge.redirectUri) throw Error("APPLE_NOT_CONFIGURED");
          sdk.auth.init({
            clientId: challenge.clientId,
            scope: "email",
            redirectURI: challenge.redirectUri,
            state: challenge.challengeId,
            nonce: challenge.nonce,
            usePopup: true,
          });
          if (active) web.current = { sdk, challenge };
        }
        if (active) setAvailable(true);
      })
      .catch(() => {
        if (active)
          setError(
            "No fue posible preparar el acceso con Apple. Vuelve a intentarlo.",
          );
      });
    return () => {
      active = false;
      web.current = null;
      clearTimeout(refresh);
    };
  }, [attempt]);
  if (!supported || (!available && !error)) return null;
  async function signIn() {
    onBusy(true);
    setError("");
    try {
      if (native) {
        await auth.apple(
          async (challenge) => (await AppleNative.signIn(challenge)).credential,
        );
      } else {
        const prepared = web.current;
        if (!prepared) {
          setAttempt((value) => value + 1);
          return;
        }
        // Start the popup directly from the click, before any asynchronous request.
        const result = await prepared.sdk.auth.signIn();
        if (result.authorization.state !== prepared.challenge.challengeId)
          throw Error("APPLE_STATE_MISMATCH");
        await auth.completeApple(
          prepared.challenge,
          result.authorization.id_token,
        );
      }
    } catch (e) {
      if (
        (e instanceof Error && e.message === "APPLE_CANCELLED") ||
        (typeof e === "object" &&
          e !== null &&
          "error" in e &&
          e.error === "popup_closed_by_user")
      )
        return;
      setError(
        e instanceof SessionError &&
          e.code === "ACCOUNT_EXISTS_USE_EXISTING_LOGIN"
          ? "Esta cuenta ya tiene otro acceso. Entra con Google para conservar tus pedidos y tu crédito."
          : "No fue posible entrar con Apple. Inténtalo de nuevo.",
      );
    } finally {
      onBusy(false);
      if (!native) {
        web.current = null;
        setAvailable(false);
        setAttempt((value) => value + 1);
      }
    }
  }
  return (
    <div className="apple-login">
      <Button
        className="apple-button"
        aria-label="Iniciar sesión con Apple"
        title="Iniciar sesión con Apple"
        disabled={disabled || (!native && !web.current && !error)}
        onClick={() => void signIn()}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="24"
          height="24"
          fill="currentColor"
        >
          <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.77 3.08.83 1.18-.24 2.31-.96 3.57-.87 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.98-2.53 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
        </svg>
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
