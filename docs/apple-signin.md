# Inicio con Apple (iOS nativo)

## Contrato

`GET /auth/options` añade `apple: {available, clientId?}`. iOS disponible con `APPLE_IOS_CLIENT_ID`; web con `APPLE_WEB_CLIENT_ID` y `APPLE_WEB_REDIRECT_URI`. Apple nativo usa el bundle ID `co.laplayita.minimarket`; web usa el Services ID asociado al mismo App ID.

`POST /auth/apple/challenge` con body `{}` y cabecera `X-Playita-Client: native`: devuelve `challengeId`, `nonce`, `clientId`, `proof`. Vence a los cinco minutos, máximo cinco intentos, prueba ligada al dispositivo. Web devuelve redirectUri y guarda proof solo en cookie HttpOnly SameSite=Strict; requiere origen autorizado y cabecera web.

`POST /auth/apple/verify` acepta `{challengeId, proof, credential}`. Verifica el ID token con las claves públicas oficiales de Apple y JOSE: algoritmo RS256, emisor https://appleid.apple.com, audiencia iOS configurada, expiración, antigüedad de 10 minutos, sub, nonce y correo verificado. Rechaza tokens inválidos, caducados o reutilizados. No recibe correo, rol ni identidad declarados por el cliente.

Devuelve la misma sesión nativa opaca que Google. El sub de Apple es la identidad permanente. Una cuenta nueva entra como comprador. Una cuenta existente sin otra identidad social puede conservar su rol asignado por el administrador; si ya tiene identidad Google u otra identidad Apple, devuelve 409 ACCOUNT_EXISTS_USE_EXISTING_LOGIN en vez de fusionar cuentas. La dirección privada de Apple es una cuenta separada y no revela el Gmail ni comparte su crédito. Las cuentas desactivadas no acceden. El servidor controla los permisos.

Estados: 200 éxito, 400 campos inválidos, 401 credencial/challenge inválidos, 403 origen/plataforma o cuenta desactivada, 409 cuenta existente, 429 límite, 503 proveedor sin configurar. Apple no habilitado no afecta Google.

## Verificación y configuración

Añadir capacidad Sign in with Apple al App ID y entitlement `com.apple.developer.applesignin: [Default]`; regenerar perfil y archivo iOS. Utiliza AuthenticationServices del sistema, nonce y state por solicitud, sin solicitar contraseña Apple dentro de la app. La nueva versión necesitará probarse en iPhone y cargarse como build 2. No requiere una clave privada de servidor para verificar el ID token nativo; web, revocación y eliminación de cuenta son flujos distintos que deben implementarse antes de publicar en App Store.

Postman CLI no está instalado en este equipo: no se consultó Context Graph ni se vinculó otro workspace. Contrato y pruebas del repositorio conservan la evidencia local. Referencias oficiales: https://developer.apple.com/documentation/signinwithapple/verifying-a-user y https://developer.apple.com/documentation/signinwithapple/authenticating-users-with-sign-in-with-apple

## Evidencia del 22 de diciembre de 2026

50 pruebas locales aprobadas; CI 51159278462 aprobó también 6 pruebas de integración con PostgreSQL, incluido Apple. CI 51159895899 aprobó la corrección de presentación nativa. Render desplegó el commit 16f8dd6 y aplicó la migración 015; GET /auth/options confirma Apple y Google disponibles, y POST /auth/apple/challenge nativo devuelve 200. No se inició una sesión Apple real en un iPhone.

Xcode archivó 0.10.0 (2), firmado por el equipo FJD6DR78JV, con entitlement com.apple.developer.applesignin=[Default]. Build 2 cargado y visible en App Store Connect como Processing. Xcode mostró Uploaded with warnings: falló un archivo auxiliar DTAppAnalyzerExtractorOutput.zip y omitió una validación de red. La recepción del binario está confirmada por el registro de cargas de App Store Connect; procesamiento y prueba real siguen pendientes. Grupo interno «Pruebas La Playita» creado con distribución manual y el Apple ID del propietario agregado con autorización explícita. La incorporación al grupo no confirma que la invitación esté utilizable hasta asignar una compilación disponible.

## Acceso web

Services ID: co.laplayita.minimarket.web. Dominio de producción playita-api.onrender.com; retorno HTTPS /login. Se usa Apple JS oficial con popup, scope email, state y nonce por challenge. El SDK se carga antes del clic y la ventana se abre directamente desde el botón; no se interceptan contraseñas. El servidor verifica la audiencia Services ID separada de iOS y liga el challenge a la cookie HttpOnly de ese navegador. El token se valida con las claves públicas oficiales; no se necesita guardar una clave privada para este flujo de identidad. El código de autorización no se canjea ni se conserva un refresh token Apple. Revocación y eliminación de cuenta siguen como pendientes de publicación pública.

Migración 016 permite challenges web y nativos separados. No cambia ventas, créditos ni asignaciones de rol. El flujo conserva la identidad por sub y la regla de no fusionar cuentas sociales por correo.

Referencia: https://developer.apple.com/documentation/signinwithapple/configuring-your-webpage-for-sign-in-with-apple

## Verificación web del 22 de diciembre de 2026

Services ID y dominio guardados en Apple con autorización del propietario. CI 51171446371 aprobó 51 pruebas unitarias/UI y 6 pruebas de integración con PostgreSQL. Deploy dep-dcleh08m7kps73brkph0 del commit 03db129 quedó live, con migración 016 aplicada al arranque y /health correcto. /auth/options web devuelve Apple disponible con Services ID y retorno /login. La comprobación real en navegador mostró el icono y abrió appleid.apple.com con el título «Use your Apple Account to sign in to La Playita Web». Cerrar la ventana vuelve a habilitar los botones. No se introdujeron credenciales ni se creó una cuenta real durante la comprobación; el acceso completo del propietario sigue pendiente de prueba.
