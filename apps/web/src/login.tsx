import { Button, Input } from "./material.js";
import React from "react";
import { useState } from "react";
import { Navigate } from "react-router-dom";
import { auth, useSession } from "./session.js";
import { SessionError } from "@playita/mobile";
import { AppleLogin } from "./apple-login.js";
import { GoogleLogin } from "./google-login.js";
import { PublicLinks } from "./public-links.js";
import { Brand } from "./ui.js";
export function Login() {
  const session = useSession(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [demoOpen, setDemoOpen] = useState(false),
    [demoEmail, setDemoEmail] = useState("demo@laplayita.example"),
    [demoPassword, setDemoPassword] = useState("");
  if (session) return <Navigate to="/app" replace />;
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (error) {
      setError(loginErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <header className="login-brand">
        <Brand />
        <h1>Bienvenido a tu tienda</h1>
        <p>
          Compra para recoger. Entra con tu cuenta o continúa como invitado.
        </p>
      </header>
      <section className="panel">
        <h2>Entrar a la tienda</h2>
        <Button disabled={busy} onClick={() => void act(() => auth.guest())}>
          Continuar como invitado
        </Button>
        <small>
          La primera entrada requiere conexión. La sesión invitada pertenece a
          este navegador o app; no permite recuperar pedidos desde otro
          dispositivo.
        </small>
        <div className="social-login-actions">
          <GoogleLogin disabled={busy} onBusy={setBusy} />
          <AppleLogin disabled={busy} onBusy={setBusy} />
        </div>
        <Button
          disabled={busy}
          onClick={() => setDemoOpen(!demoOpen)}
          aria-expanded={demoOpen}
        >
          Acceso de demostración
        </Button>
        {demoOpen && (
          <form
            className="demo-login"
            onSubmit={(event) => {
              event.preventDefault();
              void act(() => auth.demo(demoEmail.trim(), demoPassword));
            }}
          >
            <p>
              Prueba la tienda con el rol que elijas. Los productos y pedidos
              son ficticios; no se realizan cobros ni entregas.
            </p>
            <div
              className="demo-role-options"
              role="group"
              aria-label="Rol de demostración"
            >
              {(
                [
                  ["demo@laplayita.example", "Comprador"],
                  ["demo-vendedor@laplayita.example", "Vendedor"],
                  ["demo-admin@laplayita.example", "Administrador"],
                ] as const
              ).map(([email, label]) => (
                <Button
                  key={email}
                  type="button"
                  disabled={busy}
                  aria-pressed={demoEmail === email}
                  onClick={() => setDemoEmail(email)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <label>
              Usuario de demostración
              <Input
                type="email"
                autoComplete="off"
                required
                value={demoEmail}
                onChange={(event) => setDemoEmail(event.target.value)}
              />
            </label>
            <label>
              Contraseña de demostración
              <Input
                type="password"
                autoComplete="off"
                required
                value={demoPassword}
                onChange={(event) => setDemoPassword(event.target.value)}
              />
            </label>
            <small>Contraseña de prueba pública: Playita-Demo-2026</small>
            <Button type="submit" disabled={busy}>
              Entrar a la demostración
            </Button>
          </form>
        )}
      </section>
      {error && (
        <p role="alert" className="status">
          {error}
        </p>
      )}
      <PublicLinks />
    </main>
  );
}
export function Protected({
  children,
  admin = false,
}: {
  children: React.ReactNode;
  admin?: boolean;
}) {
  const session = useSession();
  if (!session) return <Navigate to="/login" replace />;
  if (
    admin &&
    (session.actor.role !== "admin" || session.mode !== "authenticated")
  )
    return <Navigate to="/app" replace />;
  return children;
}

export function loginErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.startsWith("NATIVE_STORAGE_"))
    return "No se pudo leer la sesión segura del dispositivo. Cierra y vuelve a abrir la app, sin borrar sus datos.";
  if (error instanceof SessionError) {
    if (error.code === "SESSION_STORAGE_UNAVAILABLE")
      return "El acceso fue validado, pero no se pudo guardar la sesión segura en este dispositivo. Cierra y vuelve a abrir la app sin borrar sus datos.";
    if (error.code === "NETWORK_UNAVAILABLE")
      return "No se pudo conectar con la tienda. Revisa la conexión del teléfono y vuelve a intentar.";
    if (error.code === "REQUEST_TIMEOUT")
      return "La tienda tardó demasiado en responder. Espera unos segundos y vuelve a intentar; el servidor puede estar despertando.";
    if (error.status === 401)
      return "No fue posible verificar tu sesión. Vuelve a intentar el acceso.";
    if (error.status === 429)
      return "Hay demasiados intentos de acceso. Espera unos minutos antes de reintentar.";
    if (error.status >= 500)
      return "El servicio de acceso no está disponible en este momento. Vuelve a intentar en unos segundos.";
  }
  return "No fue posible completar el acceso en este dispositivo. Cierra y vuelve a abrir la app, sin borrar sus datos.";
}
