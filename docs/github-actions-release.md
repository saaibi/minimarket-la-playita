# Compilaciones y producción desde GitHub Actions

Después de cada push a `main` aprobado por `verify`, el workflow compila **ambas
plataformas**. El lanzamiento manual también compila las dos; ya no hay selector
que pueda dejar Android omitido por elegir solamente iPhone. Una reejecución de
solo los jobs fallidos conserva el comportamiento propio de GitHub.

Cada compilación usa el SHA exacto verificado y genera APK/AAB Android y un IPA
App Store. Los artefactos duran 14 días. Los jobs de producción dependen de la
compilación de su plataforma y utilizan los artefactos del mismo run.

## Entornos y secretos

`playita-release`, limitado a main, guarda:

| Secreto | Contenido |
| --- | --- |
| ANDROID_UPLOAD_KEY | PKCS12 de La Playita, base64 |
| ANDROID_SIGNING_PROPERTIES | signing.properties, base64; el runner sustituye storeFile |
| ANDROID_GOOGLE_SERVICES | google-services.json de La Playita, base64 |
| APPLE_CERTIFICATE | Apple Distribution con clave privada, P12 compatible con macOS, base64 |
| APPLE_CERTIFICATE_PASSWORD | Contraseña del P12 |
| APPLE_PROFILE | Perfil App Store de co.laplayita.minimarket con Sign in with Apple, base64 |

`playita-production`, también limitado a main, guarda APPLE_API_KEY (PEM),
APPLE_KEY_ID y APPLE_ISSUER_ID. Es una clave App Manager autorizada por el
propietario: Apple aplica las claves de equipo a todas sus apps, pero el código
verifica bundle co.laplayita.minimarket y app 6850850413 antes de operar. No se
reutilizan credenciales de Delipiña, THUN ni la clave de Sign in with Apple.

Variables **de repositorio**:

- ANDROID_AUTOMATION_ENABLED=true e IOS_AUTOMATION_ENABLED=true: compilar ambas.
- IOS_PRODUCTION_AUTOMATION_ENABLED=true: cargar el IPA y enviarlo a revisión para
  producción. Se configura publicación automática después de la aprobación de Apple.
- ANDROID_PRODUCTION_AUTOMATION_ENABLED: apagado mientras Google no autorice acceso
  a producción. Para futuras actualizaciones requiere identidad federada propia,
  PLAYITA_PLAY_PRODUCTION_PROVIDER y PLAYITA_PLAY_PRODUCTION_SERVICE, autorizada en
  Play Console. No se crea ni reutiliza una cuenta de servicio de otra app.

## Estado y límites de las tiendas

El 31 de diciembre de 2026 se confirmó iPhone 1.0.1 READY_FOR_SALE. En Google Play,
La Playita sigue en prueba cerrada: el panel indica 0 participantes inscritos,
requiere 12 durante 14 días continuos y tiene Solicitar acceso a producción
inhabilitado. La compilación Android sigue activa; el bloqueo es de publicación.

Apple tarda en procesar el IPA y revisa cada actualización. El job espera el build
VALID. IOS_USES_NONEXEMPT_ENCRYPTION=false conserva la clasificación ya declarada
en producción 1.0.1 (6), verificada por la API. Antes de aplicarla se comprueba que
las dependencias, configuración de SQLite y código nativo no hayan cambiado desde
la revisión 40554ed9. Si cambian, el flujo se detiene para revisar esa declaración.
No se altera la implementación de cifrado ni se omite una declaración pendiente.
Después prepara la nueva versión con los metadatos heredados, comprueba las
capturas y envía la revisión. No modifica países, privacidad ni acuerdos.

Los reintentos detectan builds ya cargados y envíos existentes. Antes de descargar y
subir el IPA, el job consulta si otra versión está en revisión o pendiente de publicar.
En ese caso emite una anotación **warning** con el título «Publicación iPhone no
ejecutada», termina el job de publicación en **error**, omite la subida y el envío,
y conserva los artefactos. GitHub Actions no admite un estado final warning para un
job; por indicación del propietario se usa error y nunca un éxito para este caso.
Las compilaciones que terminaron bien conservan su propio resultado correcto. Esto no indica que la versión nueva se
haya publicado ni crea una cola automática. Cuando la versión anterior esté publicada,
ejecutar **Run workflow** en Compilaciones móviles (o hacer el siguiente push a main)
para enviar la última compilación. No se retira ni reinicia la revisión existente.
El script vuelve a comprobar el estado después del procesamiento por si alguien
presentó otra versión mientras tanto. Los errores de autenticación, firma y metadatos
siguen siendo fallos reales. Si otra compilación está asociada a la ficha o existe
un borrador con otros elementos, el flujo se detiene para conservarlos. Google también conserva entregas
activas y países. Su automatización solo actualiza una producción ya existente;
la primera publicación y el acceso inicial se completan en Play Console.

## Versiones

`scripts/ci/version.mjs` toma como base el commit 77621e58 (Android 1.0.5, código198).
Cada commit de la primera línea de main incrementa versión y build: el siguiente
es 1.0.6 (199) para ambas plataformas. El mismo SHA mantiene los mismos números al
reintentar. No reescribir la historia de main ni borrar la base. Esto evita que futuras
actualizaciones intenten reutilizar una versión de App Store ya publicada.

## Render

El servicio existente srv-dbp4vj0m7kps739ritb0 usa **Auto-Deploy: After CI Checks Pass**
en Render, conectado al repositorio saaibi/minimarket-la-playita y la rama main.
Render observa los checks de GitHub y despliega cuando todos pasan; también acepta
conclusiones neutral/skipped. Un check fallido impide el despliegue automático.
No se usa un workflow adicional ni un deploy hook desde GitHub. Se retiraron
RENDER_AUTOMATION_ENABLED y RENDER_DEPLOY_HOOK_URL de GitHub porque ya no se utilizan.

La documentación oficial de Render describe esta integración:
https://render.com/docs/deploys#integrating-with-ci

Comprobar el despliegue en Render y su endpoint /health. No activar On Commit ni
reintroducir el workflow del hook, porque duplicaría los mecanismos de despliegue.

La foto de tienda se obtiene de /app/assets/tienda.jpg sin añadir el archivo privado
a Git. Los runners eliminan las claves temporales y no las incluyen en artefactos.
La firma Android es la clave de carga; Play usa su propio certificado de distribución.
