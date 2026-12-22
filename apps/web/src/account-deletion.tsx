import React, { useEffect, useRef, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { auth } from "./session.js";
import { Button } from "./material.js";
import { Modal } from "./ui.js";
import { loadAppleSdk, type AppleWebSdk } from "./apple-web-sdk.js";
import { SessionError } from "@playita/mobile";
const AppleNative = registerPlugin<{
  signIn(options: {
    nonce: string;
  }): Promise<{ credential: string; authorizationCode: string }>;
}>("PlayitaApple");
const GoogleNative = registerPlugin<{
  signOut(options: { subject: string }): Promise<void>;
}>("PlayitaGoogle");
export function AccountDeletion({
  owner,
  beforeDelete,
  cleanup,
}: {
  owner: string;
  beforeDelete: () => Promise<void>;
  cleanup: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const prepared = useRef<{
    apple: boolean;
    googleSubject?: string;
    challenge?: Awaited<ReturnType<typeof auth.prepareApple>>;
    sdk?: AppleWebSdk;
  } | null>(null);
  const native = Capacitor.isNativePlatform();
  useEffect(() => {
    if (!open) return;
    let active = true;
    setReady(false);
    setError("");
    void (async () => {
      await beforeDelete();
      const options = await auth.accountOptions();
      if (!options.available)
        throw Error(
          "El acceso con Apple aún necesita completar la configuración de eliminación. Contacta con soporte.",
        );
      let challenge, sdk;
      if (options.apple) {
        challenge = await auth.prepareApple();
        if (!native) {
          sdk = await loadAppleSdk();
          if (!active) return;
          if (!challenge.redirectUri) throw Error("Apple no está configurado.");
          sdk.auth.init({
            clientId: challenge.clientId,
            scope: "email",
            redirectURI: challenge.redirectUri,
            state: challenge.challengeId,
            nonce: challenge.nonce,
            usePopup: true,
          });
        }
      }
      if (active) {
        prepared.current = {
          apple: options.apple,
          googleSubject: options.googleSubject,
          challenge,
          sdk,
        };
        setReady(true);
      }
    })().catch((e) => {
      if (active)
        setError(
          e instanceof Error
            ? e.message
            : "No fue posible preparar la eliminación.",
        );
    });
    return () => {
      active = false;
      prepared.current = null;
    };
  }, [open]);
  async function remove() {
    const p = prepared.current;
    if (!p) return;
    setBusy(true);
    setError("");
    try {
      let apple;
      if (p.apple && p.challenge) {
        let credential, authorizationCode;
        if (native) {
          const result = await AppleNative.signIn(p.challenge);
          credential = result.credential;
          authorizationCode = result.authorizationCode;
        } else {
          const result = await p.sdk!.auth.signIn();
          if (result.authorization.state !== p.challenge.challengeId)
            throw Error(
              "La respuesta de Apple no corresponde a esta solicitud.",
            );
          credential = result.authorization.id_token;
          authorizationCode = result.authorization.code;
        }
        if (!authorizationCode)
          throw Error(
            "Actualiza la aplicación para confirmar la eliminación con Apple.",
          );
        apple = {
          challengeId: p.challenge.challengeId,
          credential,
          authorizationCode,
          ...(p.challenge.proof ? { proof: p.challenge.proof } : {}),
        };
      }
      await auth.deleteAccount(owner, apple, async () => {
        if (p.googleSubject && Capacitor.getPlatform() === "ios")
          await GoogleNative.signOut({ subject: p.googleSubject });
        await cleanup();
      });
    } catch (e) {
      if (
        e instanceof SessionError &&
        e.code === "LAST_ADMIN_TRANSFER_REQUIRED"
      )
        setError(
          "Asigna primero otra cuenta administradora para mantener la gestión de la tienda.",
        );
      else
        setError(
          "No fue posible confirmar la eliminación. Cierra esta ventana y vuelve a intentarlo. Si el problema continúa, contacta con soporte.",
        );
      setReady(false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel account-deletion">
      <h2>Tu cuenta</h2>
      <p>
        Puedes eliminar tu perfil y sus accesos. Los registros comerciales y
        saldos pendientes se conservan por separado.
      </p>
      <Button tone="error" onClick={() => setOpen(true)}>
        Eliminar mi cuenta
      </Button>
      {open && (
        <Modal
          title="Eliminar mi cuenta"
          close={() => {
            if (!busy) setOpen(false);
          }}
        >
          <p>
            Esta acción es permanente: elimina tu perfil, cierra todas tus
            sesiones y quita el acceso a tu historial desde esta cuenta.
          </p>
          <p>
            Los pedidos, ventas, pagos y saldos pendientes permanecen como
            registros comerciales de la tienda. Eliminar la cuenta no anula una
            deuda ni cancela un pedido pendiente.
          </p>
          <p>
            Si entras con Apple, deberás confirmar tu cuenta en la ventana
            oficial para retirar su autorización. Necesitas conexión.
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="photo-actions">
            <Button
              tone="error"
              disabled={!ready || busy}
              onClick={() => void remove()}
            >
              {busy ? "Confirmando…" : "Eliminar definitivamente"}
            </Button>
            <Button disabled={busy} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
