# La Playita para iPhone

Estado del 22 de diciembre de 2026: archivo iOS 0.10.0 (1) compilado desde Xcode con equipo FJD6DR78JV y firma Apple Development. Validación de App Store Connect completada correctamente; Xcode confirmó que pasó todas las comprobaciones. Carga a App Store Connect completada: Xcode confirmó «App 0.10.0 (1) uploaded» y «Uploaded to Apple». Todavía no hay IPA exportada, pruebas en iPhone ni distribución a testers confirmadas; falta revisar el procesamiento y habilitación en TestFlight. Copia local: outputs/ios/Minimarket-La-Playita-0.10.0-1.xcarchive.

## Preparación reproducible

Bundle ID: `co.laplayita.minimarket`. Versión inicial iOS: `0.10.0` (build `1`). Backend de producción: `https://playita-api.onrender.com`. No cambia datos de producción al compilar.

```sh
PLAYITA_GOOGLE_IOS_CLIENT_ID='<cliente iOS público>.apps.googleusercontent.com' sh scripts/ios-prepare.sh
PLAYITA_APPLE_TEAM_ID='<Team ID>' sh scripts/ios-archive.sh
```

`ios-prepare.sh` compila los recursos web, sincroniza Capacitor y aplica permisos de cámara/fotos y el puente Google oficial 10.1.0. El proyecto generado sigue ignorado; las personalizaciones nativas viven en `apps/web/native/ios` y `scripts/native-ios.py`. No se incluyen llaves privadas ni perfiles en Git.

Google usa el cliente iOS registrado para este bundle y el cliente web que entrega el servidor como audiencia. Conserva el nonce de un solo uso y la verificación en el backend. Sin configuración iOS el botón permanece deshabilitado. No se sustituye la verificación del servidor por datos del teléfono.

## Pendientes para instalar

- Cuenta Apple reautorizada y equipo visible en Xcode, comprobado. Membresía Apple Developer Program y Team ID FJD6DR78JV confirmados en el portal. Xcode muestra certificado Apple Development: Saaibi Florez (LXMMHB6837) y perfil administrado para co.laplayita.minimarket. La comprobación codesign desde el entorno del agente devolvió CSSMERR_TP_NOT_TRUSTED; no se considera evidencia de validación de distribución. La validación oficial posterior en Xcode fue satisfactoria.
- Cliente OAuth «La Playita iOS» creado por el propietario y conectado al proyecto local, con URL de retorno configurada. Google continúa restringido a usuarios de prueba. La configuración debe conservarse localmente o volver a pasarse mediante PLAYITA_GOOGLE_IOS_CLIENT_ID al regenerar el proyecto.
- Compilar y firmar en Xcode; probar sesión, restauración, SQLite, cámara y compartir en un iPhone.
- Ficha creada en App Store Connect, archivo validado y cargado correctamente. Falta revisar el procesamiento y asignar testers en TestFlight.
- Push iOS sigue pendiente: app iOS de Firebase, configuración local, credencial APNs y puente FCM. El código actual ofrece push solo en Android; no registra tokens APNs como si fueran tokens FCM.

La compilación por terminal desde el agente quedó bloqueada al resolver Swift Package Manager con `sandbox-exec: sandbox_apply: Operation not permitted`, incluso después de autorizar las carpetas de caché. No se desactivó la protección ni la validación de paquetes. Usar Xcode directamente para completar esa validación.

## Antes de App Store

Al conservar Google como acceso principal, revisar la regla 4.8 y añadir una alternativa equivalente de privacidad, normalmente Iniciar sesión con Apple. Esto necesita implementación nativa y verificación de identidad en servidor, todavía pendientes. También revisar política de privacidad, eliminación de cuenta, declaraciones de datos/SDK y metadatos de la ficha. No declarar cumplimiento sin revisarlo.

Referencias oficiales:
- [Google Sign-In iOS](https://developers.google.com/identity/sign-in/ios/start-integrating)
- [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview)

## Compilación desde el Mac del propietario

El comando `outputs/ios/Compilar y firmar La Playita.command` prepara y archiva usando el equipo confirmado. Ejecutarlo en Terminal del Mac, fuera del entorno restringido del agente. Guarda el registro en `development/.runtime/ios-owner-build.log`. No sube el archivo a TestFlight ni publica en App Store. Xcode puede pedir acceso al llavero o gestionar el certificado/perfil mediante la cuenta ya iniciada. No hay archivo firmado mientras el comando no termine correctamente.
