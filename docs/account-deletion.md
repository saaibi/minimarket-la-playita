# Eliminación de cuenta para publicación iOS

GET /auth/account/options exige sesión y comunica si la identidad Apple necesita confirmación, si el revocador está configurado y el identificador Google propio para limpiar únicamente su sesión SDK local.

POST /auth/account/delete exige sesión, CSRF en web, confirmation=ELIMINAR y expectedUserId igual al usuario de la sesión. Nunca acepta eliminar una cuenta distinta. El último administrador debe transferir la gestión antes de eliminar su acceso.

Para Apple: challenge de cinco minutos ligado a cookie HttpOnly o prueba nativa, identidad y nonce validados en servidor y código de autorización de una confirmación nueva. Se canjea el código con Apple, se vuelve a comprobar la identidad del token canjeado y se revoca el token recibido. La clave privada permanece en el servidor y no se almacena el código ni el refresh token Apple en la base. Si Apple falla no se elimina el perfil; el usuario debe confirmar de nuevo para reintentar.

Tras confirmar, se borran sesiones, identidades sociales, dispositivos de notificación, lecturas y notificaciones personales, respuestas de reintento propias y desafíos telefónicos. Se elimina correo, teléfono y credencial del perfil y se marca su eliminación. Se conserva un identificador sin acceso para las referencias de negocio. Solo cuando existen operaciones comerciales se conserva por separado una identificación mínima de la contraparte en retained_customer_records. Pedidos, inventario, pagos, trazabilidad y saldos no se modifican. El personal puede seguir registrando abonos al registro comercial, pero una cuenta eliminada no puede entrar ni recibir crédito nuevo. Volver a registrarse crea otra cuenta, sin recuperar permisos, crédito o historial automáticamente.

El dispositivo bloquea la operación si tiene operaciones propias por resolver. Al confirmar borra caché y cola SQLite exclusivamente del propietario, elimina la sesión del vault y, en iOS, limpia el SDK Google solo si coincide con su identidad. Una respuesta tardía no puede cerrar la sesión de otro usuario.

Configuración: APPLE_SIGNIN_TEAM_ID, APPLE_SIGNIN_KEY_ID, APPLE_SIGNIN_PRIVATE_KEY (PEM ES256 oficial de Apple). Una misma clave debe estar asociada al App ID primario de La Playita y su Services ID web. Nunca guardar claves ni tokens en Git, capturas o logs.

La migración 017 no elimina ninguna cuenta por sí misma. Las pruebas deben usar esquemas PostgreSQL aislados; no se probará eliminación con las cuentas reales del propietario.

Referencias: https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple y https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/
