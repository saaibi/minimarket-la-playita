import { Router } from "express";
export type PublicContact = { owner: string; email: string };
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ]!,
  );
export function publicPages(contact?: PublicContact) {
  const router = Router();
  if (!contact) return router;
  if (
    !contact.owner.trim() ||
    contact.owner.length > 200 ||
    !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(
      contact.email,
    )
  )
    throw Error("Invalid public contact");
  const owner = escape(contact.owner),
    email = escape(contact.email);
  const mail = `<a href="mailto:${email}">${email}</a>`;
  const privacy = `<h1>Política de privacidad</h1><p>Minimarket La Playita · Actualizada el 22 de diciembre de 2026</p>
<h2>Responsable y contacto</h2><p>${owner} gestiona la aplicación de Minimarket La Playita. Para consultas sobre tus datos personales o para ejercer tus derechos, escribe a ${mail}.</p>
<h2>Información que usamos</h2><ul><li><strong>Cuenta:</strong> identificador de usuario, correo electrónico y datos de identificación que proporciona Google o Apple al iniciar sesión. Apple permite usar una dirección privada de retransmisión. Si la cuenta tiene un teléfono o nombre registrado por la tienda, también se utiliza para identificar al cliente.</li><li><strong>Pedidos y operaciones:</strong> productos, cantidades, presentaciones, precios, estados de pedido, ventas, pagos registrados, créditos habilitados por la tienda, saldos y abonos.</li><li><strong>Uso como invitado:</strong> se crea un identificador de sesión para asociar la canasta y los pedidos a ese navegador o dispositivo.</li><li><strong>Fotografías:</strong> el personal autorizado puede seleccionar o tomar fotos de productos. No accedemos a la cámara para otras finalidades.</li><li><strong>Información técnica:</strong> sesiones, controles de acceso, registros de operación y datos necesarios para seguridad y funcionamiento. En Android, si habilitas notificaciones, se registra un identificador del dispositivo para entregarlas.</li></ul>
<h2>Para qué se utiliza</h2><p>La información permite identificarte, gestionar la canasta y los pedidos, registrar ventas y movimientos de crédito, mostrar tu historial, aplicar los permisos asignados por la tienda, atender consultas y proteger el servicio frente a accesos indebidos. El crédito es administrado por la tienda; la aplicación no realiza una evaluación automática para concederlo.</p>
<h2>Acceso a la información</h2><p>Los compradores consultan su propia información. El personal autorizado de la tienda accede a la información necesaria para gestionar pedidos, ventas y cartera, según su rol. No debes compartir tu sesión ni tus credenciales.</p>
<h2>Servicios externos</h2><p>Usamos Google y Apple para identificar usuarios; la aplicación no recibe la contraseña de esas cuentas ni solicita acceso a Gmail o contactos. Render aloja la aplicación y su base de datos. Firebase Cloud Messaging se utiliza para las notificaciones de Android cuando están activadas. Las solicitudes a estos proveedores pueden procesarse fuera de tu país. Consulta también las políticas de <a href="https://policies.google.com/privacy">Google</a>, <a href="https://www.apple.com/legal/privacy/">Apple</a> y <a href="https://render.com/privacy">Render</a>.</p>
<h2>Sesiones y almacenamiento local</h2><p>La web utiliza cookies de sesión y seguridad. La aplicación guarda localmente preferencias de visualización, información de sesión mediante almacenamiento seguro cuando está disponible, caché de productos y operaciones pendientes de sincronización. Estos datos permiten recuperar la sesión y evitar duplicar operaciones. Cerrar sesión en un dispositivo no elimina por sí solo la cuenta ni los registros de pedidos.</p>
<h2>Conservación y solicitudes de eliminación</h2><p>La información se conserva mientras sea necesaria para gestionar la cuenta, los pedidos y la relación con la tienda. Puedes solicitar acceso, corrección o eliminación escribiendo a ${mail} desde el correo de tu cuenta, o indicando que usas una cuenta invitada. Verificaremos tu identidad antes de entregar o modificar datos. Los registros que deban conservarse para obligaciones legales, operaciones pendientes o atención de reclamaciones se tratarán separadamente y con acceso restringido. La eliminación de una cuenta no equivale a anular una compra, un pago o un saldo pendiente. Las copias de seguridad y los registros de los proveedores tienen sus propios ciclos de conservación.</p>
<h2>Tus opciones</h2><p>Puedes corregir tus datos solicitándolo al contacto anterior, cerrar sesión y gestionar los permisos de cámara o notificaciones desde el dispositivo. Si usas Apple, también puedes gestionar la autorización de La Playita en los ajustes de tu cuenta Apple. No envíes contraseñas, códigos de acceso ni datos de tarjetas por correo.</p>
<h2>Cambios</h2><p>Las actualizaciones de esta política se publicarán en esta página indicando la fecha de actualización. Puedes contactar con la tienda si necesitas aclaraciones.</p>`;
  const support = `<h1>Soporte de La Playita</h1><p>Para ayuda con tu cuenta, acceso, pedidos, créditos o datos personales, escribe a ${mail}.</p><p>Incluye una descripción del problema y, si corresponde, el identificador del pedido. No envíes contraseñas, códigos de verificación ni datos de tarjetas. Para solicitudes sobre datos personales, escribe desde el correo de tu cuenta para que podamos verificar tu identidad.</p><p>Los horarios, disponibilidad, pedidos y créditos son gestionados por Minimarket La Playita.</p>`;
  for (const [path, title, content] of [
    ["/privacy", "Política de privacidad", privacy],
    ["/support", "Soporte", support],
  ]) {
    router.get(path!, (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      );
      res
        .type("html")
        .send(
          `<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · La Playita</title><style>body{margin:0;background:#f6f7f1;color:#263b33;font:17px/1.65 system-ui,sans-serif}main{max-width:800px;margin:24px auto;padding:24px;background:#fff;border-radius:16px}h1,h2{color:#153e31;line-height:1.25}h2{font-size:1.2em;margin-top:28px}a{color:#005092;overflow-wrap:anywhere}nav{display:flex;gap:20px;flex-wrap:wrap}li{margin:10px 0}@media(max-width:600px){main{margin:0;padding:20px;border-radius:0}}</style></head><body><main><nav aria-label="Navegación"><a href="/login">La Playita</a><a href="/support">Soporte</a><a href="/privacy">Privacidad</a></nav>${content}</main></body></html>`,
        );
    });
  }
  return router;
}
