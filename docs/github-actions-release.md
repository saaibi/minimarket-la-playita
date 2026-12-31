# Compilaciones y despliegue desde GitHub Actions

`verify` sigue siendo la puerta de entrada. Después de un push aprobado a `main`,
`Compilaciones móviles` genera APK/AAB Android y un IPA de App Store para iPhone.
`Desplegar Render` solicita el despliegue del SHA exacto aprobado; omite revisiones
antiguas si main ya avanzó. Las pull requests no reciben credenciales ni despliegan.
El lanzamiento manual de móviles también exige un `verify` exitoso para ese SHA.

## Activación

Crear el entorno `playita-release`, limitado a la rama `main`. Guardar allí:

| Secreto | Contenido |
| --- | --- |
| ANDROID_UPLOAD_KEY | PKCS12 de La Playita, en base64 |
| ANDROID_SIGNING_PROPERTIES | signing.properties en base64; el script sustituye storeFile por la ruta del runner |
| ANDROID_GOOGLE_SERVICES | google-services.json de La Playita en base64 |
| APPLE_CERTIFICATE | Apple Distribution con clave privada, exportado a P12 y codificado en base64 |
| APPLE_CERTIFICATE_PASSWORD | Contraseña del P12 |
| APPLE_PROFILE | Perfil App Store de co.laplayita.minimarket, con Sign in with Apple, en base64 |
| RENDER_DEPLOY_HOOK_URL | Enlace privado del servicio existente srv-dbp4vj0m7kps739ritb0 |

Activar las variables **de repositorio** `ANDROID_AUTOMATION_ENABLED`,
`IOS_AUTOMATION_ENABLED` y `RENDER_AUTOMATION_ENABLED` con valor `true` solamente
cuando estén configurados los secretos correspondientes. Los interruptores están
fuera del entorno porque las condiciones de los jobs se evalúan antes de entrar a él.

Render debe mantener su autodespliegue por push apagado: el workflow dispara el
hook después de verify, evitando un despliegue previo o duplicado. Un hook aceptado
no significa que el servicio esté live; comprobar el despliegue y `/health` en Render.

## Versiones y resultados

Android usa 1.0.5 e iPhone 1.0.2. El número de compilación es 100 más el número de
commits en la primera línea de main: supera Android 37/iOS 6 y es estable al reintentar
el mismo SHA. Mantener la historia de main; no reescribirla. Cambiar las versiones
comerciales en el YAML para posteriores versiones de tienda.

Los paquetes firmados quedan como artefactos durante 14 días. La firma Android es
la clave de carga de Play, distinta del certificado que Play usa para distribuir;
para actualizar una instalación de APK antigua debe coincidir su firma. El IPA es
para distribución mediante App Store Connect, no una instalación directa ad hoc.
Estos workflows no envían versiones a producción ni a Alpha/TestFlight. La subida
a las tiendas requiere un paso adicional y credenciales de sus API.

La foto de tienda se recupera de `/app/assets/tienda.jpg` en el servicio existente,
sin añadir el archivo privado a Git. No se usan credenciales de Delipiña. Las claves
de firma se eliminan del runner incluso al fallar. Los artefactos no incluyen las
claves privadas. No usar la clave de Sign in with Apple como clave de App Store Connect.
El perfil de Apple se valida por equipo, bundle, vencimiento y entitlement. No se
modifican las declaraciones de cifrado/exportación para conseguir una compilación.

## Comprobación

1. Configurar secretos y activar las variables necesarias.
2. Hacer push a main y comprobar verify con PostgreSQL.
3. Confirmar los tres resultados independientes: Android, iPhone y Render.
4. Descargar APK/AAB/IPA y comprobar la instalación/distribución de prueba.
5. Verificar el SHA live en Render y el acceso web antes de dar por publicado el despliegue.
