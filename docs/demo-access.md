# Acceso de demostración

El login ofrece una demostración pública de comprador. No requiere una cuenta de Google. El formulario muestra el usuario `demo@laplayita.example` y la contraseña pública de ejemplo `Playita-Demo-2026`.

Cada entrada genera una identidad temporal distinta, con dos productos ficticios, existencias separadas y pedidos propios. El middleware no recibe conexiones de base de datos ni servicios de notificaciones y termina todas las solicitudes con tokens demo antes de la autenticación de producción. Los permisos de comprador no se amplían. Las rutas desconocidas se rechazan.

Los datos están en memoria: desaparecen al salir, eliminar la sesión de muestra, vencer las 24 horas o reiniciar el servidor. No representan ventas reales, no afectan el inventario de la tienda y no producen cobros ni entregas. El acceso regular con Google/Apple conserva su comportamiento. La demostración no muestra las herramientas privadas del personal.

Para revisión: abrir «Acceso de demostración», escribir la contraseña pública y pulsar «Entrar a la demostración». Se puede consultar el catálogo, agregar productos a la canasta, enviar y cancelar pedidos ficticios y revisar Mis pedidos. La cabecera indica explícitamente que es una demostración.

Verificación: tests/demo.test.ts comprueba aislamiento entre sesiones, bloqueo de rutas administrativas, CSRF/origen, expiración, sesión nativa, cantidades y precios, reintentos y cancelación.
