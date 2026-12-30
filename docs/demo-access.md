# Acceso de demostración

El login ofrece una demostración pública con tres roles. No requiere una cuenta de Google. El formulario muestra el usuario `demo@laplayita.example` y la contraseña pública de ejemplo `Playita-Demo-2026`.

Cada entrada genera una identidad temporal distinta, con dos productos ficticios, existencias separadas y pedidos propios. El middleware no recibe conexiones de base de datos ni servicios de notificaciones y termina todas las solicitudes con tokens demo antes de la autenticación de producción. Las credenciales públicas seleccionan únicamente roles dentro de la demo; nunca cambian permisos de cuentas reales. Las rutas desconocidas se rechazan.

Los datos están en memoria: desaparecen al salir, eliminar la sesión de muestra, vencer las 24 horas o reiniciar el servidor. No representan ventas reales, no afectan el inventario de la tienda y no producen cobros ni entregas. El acceso regular con Google/Apple conserva su comportamiento. Los accesos vendedor y administrador permiten probar caja, inventario, pedidos, créditos, ajustes, cuentas e informes con datos ficticios. Las herramientas y registros reales del personal siguen fuera de esta sesión.

Para revisión: abrir «Acceso de demostración», escribir la contraseña pública y pulsar «Entrar a la demostración». Se puede consultar el catálogo, agregar productos a la canasta, enviar y cancelar pedidos ficticios y revisar Mis pedidos. La cabecera indica explícitamente que es una demostración.

Cuentas de prueba: `demo@laplayita.example` (comprador), `demo-vendedor@laplayita.example` (vendedor) y `demo-admin@laplayita.example` (administrador). Comparten la contraseña pública de muestra. El formulario permite elegir el rol antes de entrar.

La demo administrativa incluye un pedido pendiente, una venta ficticia y un saldo anterior para facilitar la revisión. Los permisos del vendedor permanecen limitados como en la app real. Se simulan operaciones comerciales; no se envían notificaciones push externas ni se realizan cobros reales.

Verificación: tests/demo.test.ts comprueba aislamiento entre sesiones, bloqueo de rutas administrativas, CSRF/origen, expiración, sesión nativa, cantidades y precios, reintentos y cancelación.
