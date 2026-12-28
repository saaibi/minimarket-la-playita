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

Al conservar Google como acceso principal, revisar la regla 4.8 y añadir una alternativa equivalente de privacidad, normalmente Iniciar sesión con Apple. El flujo nativo y la verificación de identidad Apple ya están implementados en el build 2; falta comprobar el acceso real en iPhone. También revisar política de privacidad, eliminación de cuenta, declaraciones de datos/SDK y metadatos de la ficha. No declarar cumplimiento sin revisarlo.

Referencias oficiales:
- [Google Sign-In iOS](https://developers.google.com/identity/sign-in/ios/start-integrating)
- [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview)

## Compilación desde el Mac del propietario

El comando `outputs/ios/Compilar y firmar La Playita.command` prepara y archiva usando el equipo confirmado. Ejecutarlo en Terminal del Mac, fuera del entorno restringido del agente. Guarda el registro en `development/.runtime/ios-owner-build.log`. No sube el archivo a TestFlight ni publica en App Store. Xcode puede pedir acceso al llavero o gestionar el certificado/perfil mediante la cuenta ya iniciada. No hay archivo firmado mientras el comando no termine correctamente.

## Actualización: inicio Apple y build 2

El backend se actualizó con la migración 015 y APPLE_IOS_CLIENT_ID. Apple y Google están disponibles en producción. Xcode compiló y firmó el build 0.10.0 (2), con la capacidad de inicio Apple incluida. El archivo se conserva en outputs/ios/Minimarket-La-Playita-0.10.0-2.xcarchive. Build 2 recibido por Apple y en Processing (3:23 p. m. hora de Bogotá). La carga terminó con advertencias de un archivo auxiliar de análisis; todavía no se validó este build de punta a punta en iPhone.

TestFlight: app 6850850413, grupo interno Pruebas La Playita, ID d07733eb-2856-4c84-8114-4cffab3016fe. Propietario agregado con autorización al grupo, sin distribución automática de futuras versiones ni compilación asignada aún. Build 1 procesado, bloqueado por Missing Compliance. Se preparó la declaración de biblioteca estándar por SQLCipher y queda pendiente confirmar el territorio de distribución; no se declaró una exención en Info.plist.

## Distribución mundial confirmada

El propietario confirmó distribución mundial, incluida Francia. En App Store Connect se indicó cifrado estándar por la biblioteca SQLCipher y se seleccionó disponibilidad en Francia. Apple exige cargar documentación de exportación/cifrado en App Information y aprobarla antes de obtener el código para Xcode. No se cargó ni se inventó una declaración regulatoria; TestFlight continúa bloqueado por cumplimiento. No se cambió el cifrado ni se alteraron las protecciones para evitar el requisito.

## Actualización: Francia excluida (22 de diciembre de 2026)

El propietario cambió el alcance: todos los territorios salvo Francia. Se guardó App Availability con 174 países o regiones; Francia figura como Not Available. Esta configuración no publica la app ni la envía a revisión.

Para build 1 se completó la declaración de cifrado estándar, con disponibilidad en Francia en No. Apple lo habilitó y se asignó al grupo interno Pruebas La Playita: estado Testing, 1 tester y 1 build. La primera lectura del tester aún mostraba No Builds Available, por lo que no se confirma recepción de la invitación. Build 1 no incluye inicio con Apple; build 2 sí, y su último estado confirmado continúa siendo Processing. No se modificó el cifrado ni Info.plist para omitir requisitos.

Comprobación posterior en App Store Connect: build 2 terminó el procesamiento y figura en el mismo grupo con estado Testing (2 builds, 1 tester). El tester autorizado figura Invited con fecha 22 de diciembre de 2026. Puede probarse 0.10.0 (2), que incluye inicio Apple; la prueba real en iPhone sigue pendiente. Esto sustituye el estado Processing y No Builds Available anotado arriba.

## Compilación 0.10.0 (3) — botones de acceso

Preparada con API de producción y cliente Google iOS existente. Xcode generó el archivo firmado el 22 de diciembre de 2026 a las 16:30 (Bogotá), bundle co.laplayita.minimarket, Team Saaibi Florez. Copia conservada en outputs/ios/Minimarket-La-Playita-0.10.0-3.xcarchive. Se verificaron los recursos del archivo: botones Google y Apple en fila, Apple circular y API de producción.

Se cargó mediante TestFlight Internal Only. App Store Connect muestra build 3 Internal, ID 92ec4716-d4c3-422d-b7f6-2c8454c0e248, estado Testing, grupo Pruebas La Playita y una invitación. Xcode todavía esperaba la respuesta del análisis auxiliar en la última lectura; la disponibilidad de la compilación se confirmó directamente en App Store Connect. La prueba real en iPhone sigue pendiente. Francia continúa excluida de la disponibilidad pública configurada.

La compilación por terminal volvió a detenerse por sandbox_apply al resolver SwiftPM; se completó usando Xcode. No se deshabilitó la validación ni se cambiaron protecciones para compilar.

## Preparación de App Store (pendiente de envío)

El propietario confirmó que la app funciona y autorizó preparar la publicación. Descripción, texto promocional, palabras clave, subtítulo y categoría Shopping guardados. Política https://playita-api.onrender.com/privacy y soporte https://playita-api.onrender.com/support publicados en Render (dd8ec54; dep-dclfe2jtqb8s73dbd5fg live), con el Gmail indicado por el propietario. Contacto privado de revisión guardado en App Store Connect; el teléfono no se publica en las páginas.

El propietario confirmó ausencia de alcohol/tabaco y la exclusión temporal de la Unión Europea. Disponibilidad guardada en 148 territorios, todos los países UE excluidos, sin incorporación automática de futuros territorios. Clasificación calculada y guardada: 4+, sin categoría infantil. App Review sigue vacío, ficha Prepare for Submission; no se ha enviado ni publicado la app.

Eliminación de cuenta implementada en 8536751, con retención comercial separada y abonos preservados, según autorización del propietario. CI 51187487569 aprobó compilación, tipos, 55 pruebas locales y 6 pruebas con PostgreSQL. Todavía NO desplegada ni incluida en la compilación 3. Clave Sign in with Apple preparada en el portal con alcance exclusivo al App ID de La Playita, pendiente de autorización antes de Register y de guardar el secreto en Render. No se han tocado las claves de otros proyectos.

Siguen pendientes: activar credencial y validar revocación real, completar declaración de datos/SDK y contenido, preparar capturas apropiadas y una compilación cargada mediante App Store Connect (la 3 es Internal Only), verificar Google para usuarios nuevos fuera del modo de prueba y revisar los requisitos específicos de China continental antes del envío.

## Publicación: clave y compilación 4 (22 de diciembre de 2026)

El propietario autorizó crear la clave exclusiva de Sign in with Apple y guardarla en Render. Se creó y descargó mediante el portal oficial, con alcance al App ID de La Playita y su Services ID web. El archivo privado queda fuera de Git, con permisos 0600 y respaldo privado en .runtime. No se modificaron claves de otros proyectos.

Render recibió APPLE_SIGNIN_TEAM_ID, APPLE_SIGNIN_KEY_ID y APPLE_SIGNIN_PRIVATE_KEY mediante variables secretas. Despliegue dep-dclh3pflot8c73f6ue40, commit 5cd4997, confirmado live; /health responde ok con PostgreSQL. Incluye migración 017 y eliminación de cuenta con retención comercial. No se eliminó ninguna cuenta real para probarlo.

Xcode archivó 1.0.0 (4), co.laplayita.minimarket, Team Saaibi Florez, a las 19:17 Bogotá. Se distribuyó mediante App Store Connect, sin limitación Internal Only. Xcode confirmó App upload complete a las 19:19. Copia en outputs/ios/Minimarket-La-Playita-1.0.0-4.xcarchive. La ficha 1.0 muestra seleccionada la compilación 4, ID fb5c62a4-dba9-4444-b638-dff48956e127.

Privacidad configurada con 13 categorías, considerando el manifiesto del SDK Google Sign-In y los datos funcionales de la app. El propietario autorizó aceptar y publicar la declaración; App Store Connect confirma Publicada. Todos los datos están vinculados y sin seguimiento publicitario; fines funcionales y analíticos según categoría. Instrucciones de revisión guardadas con acceso de invitado y eliminación en Ajustes.

Aún no enviada a revisión: capturas de iPhone/iPad pendientes, completar/verificar exportación de esta compilación, precio y contenido, Google público y requisitos territoriales. Device Hub está instalado en Contents/Applications y muestra simuladores; la automatización de captura presentó fallos de ScreenCaptureKit y cambios de ventana. No se presentan capturas web como pruebas reales de iOS.

Comprobación posterior: App Store Connect muestra 1.0.0 (4) Lista para enviar y asociada al grupo interno existente. La declaración de privacidad figura Publicada tras autorización explícita del propietario. Calendario de precio inicial preparado en Colombia (COP), $0.00 para todos los territorios, Confirmar y Guardar ejecutados. Xcode ejecutó la app en el simulador iPhone 18 Pro Max; Device Hub muestra el login real. Los controles de Screenshot y el menú Controls > Screenshot no produjeron un archivo PNG exportable en Desktop, Downloads ni las rutas de capturas revisadas. El canal integrado del navegador sigue sin conexión (native pipe path unavailable); el control nativo tuvo cambios de ventana y errores de ScreenCaptureKit. Capturas comerciales y comprobación final del envío siguen pendientes; no se envió a revisión.

## Ajuste previo al envío: pie de Ajustes y login

El propietario pidió mover Eliminar mi cuenta al final de Ajustes, enlaces de privacidad/soporte pequeños en verde principal y al pie, y reorganizar la cabecera del login. Cambios aplicados en la interfaz compartida: cabecera centrada y compacta con espacio seguro superior/inferior, enlaces finales con área táctil accesible. Compilación web aprobada; servidor local 5173 responde con el código nuevo. La revisión visual por navegador no pudo completarse por falta de conexión del navegador integrado y cambios de ventana en el control nativo. No desplegados aún en Render ni incluidos en 1.0.0 (4): preparar una nueva compilación antes del envío público, sin enviar la 4 como si incluyera estos ajustes.

## Web de producción y compilación iOS 1.0.0 (5)

Commit 33f9164b36e8d00c7821895d042fe0c79bf87c10 incluye cabecera compacta del login, espacio seguro de pantalla, enlaces pequeños en verde principal al pie y eliminación de cuenta después de todos los ajustes. Scripts iOS actualizados a 1.0.0 (5). Las 55 pruebas locales pasaron; CI 51210955440 aprobó build, tipos y pruebas locales/integración con PostgreSQL.

Render dep-dclhj3nlot8c73f8kob0 confirmado live el 22 de diciembre de 2026, 19:46 Bogotá, en el mismo servicio y base existentes. Verificación HTTP: /health, /privacy y /support 200. /login sirve index-VPkV2VnK.js e index-CRpBLSBq.css, comprobados con el texto nuevo, enlaces al pie y color primario.

Xcode archivó 1.0.0 (5), bundle co.laplayita.minimarket, Team Saaibi Florez, a las 19:42 Bogotá. Distribución App Store Connect, no Internal Only. Organizer confirma Uploaded a las 19:44. Se comprobó en el archivo el texto nuevo del login, estilos del pie y API de producción. Respaldo: outputs/ios/Minimarket-La-Playita-1.0.0-5.xcarchive.

La consulta posterior a App Store Connect falló por cambios de ventana y timeout del control de Chrome; no se confirma todavía habilitación de la 5 en TestFlight ni selección en la ficha pública. No volver a cargar la misma compilación. La ficha conservaba seleccionada la 4 antes de este cambio; sustituirla por la 5 cuando termine de procesarse y completar exportación si Apple lo solicita. Capturas y verificaciones finales de la ficha siguen pendientes; no se envió a revisión pública.

## Capturas y selección pública verificadas — 22 de diciembre de 2026

Se copiaron las capturas proporcionadas por el propietario desde Devices a outputs/ios, sin modificar los originales. Se cargaron tres por plataforma: iPhone 19.47.27, 19.48.29, 19.48.33 (1320×2868) e iPad 19.52.51, 19.53.15, 19.53.20 (2064×2752). Login, catálogo y pedidos; se excluyeron las imágenes con correos de clientes, deudas y ventas reales. No incorporar esas imágenes sensibles al repositorio.

La ficha pública conserva ahora la compilación 1.0.0 (5): selección y Guardar ejecutados y verificados. La validación Añadir a revisión no señaló problemas de capturas, precio ni compilación. Señaló derechos de contenido y dos declaraciones de China continental. Evaluación de seguridad muestra No guardado; declaración de servicios de IA guardada como No y reabierta para verificar persistencia. La app no ofrece servicios de generación IA ni mensajería E2E. Se mantuvieron los territorios autorizados, sin exclusiones nuevas.

Pendiente confirmación del propietario sobre los derechos/permisos del logo, fotografías y demás contenidos antes de guardar la declaración de derechos de contenido. Pregunta enviada. No se ha enviado a revisión pública ni publicado. Verificar de nuevo la validación final y el estado público de Google antes del lanzamiento.

## Enviada a revisión pública — 22 de diciembre de 2026, 20:22 Bogotá

El propietario confirmó derechos y permisos del contenido y autorizó guardar la declaración y enviar la app. Se guardó en Información de la app: Sí, derechos necesarios sobre contenido de terceros. La validación Añadir a revisión aprobó la ficha y se ejecutó Enviar a revisión. Apple confirmó «1 artículo enviado». La pantalla de detalle muestra «Pendiente de revisión», versión pública 1.0, compilación 1.0.0 (5). ID de envío: 50df569b-f3e6-42e8-a8bc-35d93b324c93. No aprobada ni publicada todavía; publicación automática después de aprobación conservada.

## Nombre público actualizado — 23 de diciembre de 2026

A solicitud del propietario, Nombre en Información de la app cambió de «Minimarket La Playita» a «La Playita». Guardar ejecutado; tras recargar, el selector de Apps muestra «La Playita». La versión 1.0 continúa Pendiente de revisión; no se canceló ni sustituyó la compilación 5. El nombre del icono instalado en esa compilación sigue siendo el original; no se generó otro binario por este cambio de ficha.

## Actualización de nombre instalado — 24 de diciembre de 2026

Nombre La Playita aplicado en Capacitor, título web, CFBundleDisplayName de iOS y etiquetas Android. Scripts nativos mantienen las etiquetas en regeneraciones. iOS preparado como 1.0.1 (6); Android 1.0.1-debug (34). Compilación web y 55 pruebas locales aprobadas, sin cambio de base de datos. APK generada y verificada, misma firma SHA-256 que la anterior, package original y API de producción. Artefacto: outputs/android/La-Playita-1.0.1-debug.apk.

Xcode archivó 1.0.1 (6) a las 21:09 Bogotá. Bundle co.laplayita.minimarket, nombre instalado La Playita; codesign verificado, entitlement Apple preservado. Copia en outputs/ios/La-Playita-1.0.1-6.xcarchive. Distribución App Store Connect iniciada, no Internal Only. Pendiente confirmar recepción y procesamiento de Apple; esta generación no sustituye automáticamente la versión pública 1.0.

Xcode confirmó «App 1.0.1 (6) uploaded» y App Store Connect muestra la carga 1.0.1 (6) en Procesando. Recibida por Apple, sin envío automático a revisión pública.

## Actualización 1.0.1 preparada para publicar — 24 de diciembre de 2026

TestFlight confirmó 1.0.1 (6) Lista para enviar, ID 62945960-d885-40be-a769-c0b36f099e0a. Se creó la versión pública 1.0.1, conservando capturas y configuración heredadas. Texto promocional y descripción usan La Playita. Novedades: «Ahora la app aparece como La Playita debajo del icono en tu iPhone o iPad». Compilación 6 vinculada y ficha guardada. Añadir a revisión validó sin errores; estado Lista para revisión, borrador con 1.0.1 (6) y botón Enviar a revisión disponible. No se ejecutó el envío final: solicitud actual preparar/lista para publicar. Publicación automática tras aprobación conservada. Versión pública anterior continúa disponible.
