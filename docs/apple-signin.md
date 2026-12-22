# Inicio con Apple (iOS nativo)

## Contrato

`GET /auth/options` añade `apple: {available, clientId?}`. Solo disponible con `APPLE_IOS_CLIENT_ID` configurado. Apple nativo usa el bundle ID `co.laplayita.minimarket`; no se habilita un flujo web incompleto.

`POST /auth/apple/challenge` con body `{}` y cabecera `X-Playita-Client: native`: devuelve `challengeId`, `nonce`, `clientId`, `proof`. Vence a los cinco minutos, máximo cinco intentos, prueba ligada al dispositivo. Web recibe 403.

`POST /auth/apple/verify` acepta `{challengeId, proof, credential}`. Verifica el ID token con las claves públicas oficiales de Apple y JOSE: algoritmo RS256, emisor https://appleid.apple.com, audiencia iOS configurada, expiración, antigüedad de 10 minutos, sub, nonce y correo verificado. Rechaza tokens inválidos, caducados o reutilizados. No recibe correo, rol ni identidad declarados por el cliente.

Devuelve la misma sesión nativa opaca que Google. El sub de Apple es la identidad permanente. Una cuenta nueva entra como comprador. Una cuenta existente sin otra identidad social puede conservar su rol asignado por el administrador; si ya tiene identidad Google u otra identidad Apple, devuelve 409 ACCOUNT_EXISTS_USE_EXISTING_LOGIN en vez de fusionar cuentas. La dirección privada de Apple es una cuenta separada y no revela el Gmail ni comparte su crédito. Las cuentas desactivadas no acceden. El servidor controla los permisos.

Estados: 200 éxito, 400 campos inválidos, 401 credencial/challenge inválidos, 403 origen/plataforma o cuenta desactivada, 409 cuenta existente, 429 límite, 503 proveedor sin configurar. Apple no habilitado no afecta Google.

## Verificación y configuración

Añadir capacidad Sign in with Apple al App ID y entitlement `com.apple.developer.applesignin: [Default]`; regenerar perfil y archivo iOS. Utiliza AuthenticationServices del sistema, nonce y state por solicitud, sin solicitar contraseña Apple dentro de la app. La nueva versión necesitará probarse en iPhone y cargarse como build 2. No requiere una clave privada de servidor para verificar el ID token nativo; web, revocación y eliminación de cuenta son flujos distintos que deben implementarse antes de publicar en App Store.

Postman CLI no está instalado en este equipo: no se consultó Context Graph ni se vinculó otro workspace. Contrato y pruebas del repositorio conservan la evidencia local. Referencias oficiales: https://developer.apple.com/documentation/signinwithapple/verifying-a-user y https://developer.apple.com/documentation/signinwithapple/authenticating-users-with-sign-in-with-apple
