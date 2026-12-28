# Firma persistente de la distribución Android de PhotoLayra

La publicación beta debug efímera 1.3.0 tiene un certificado distinto de otras compilaciones previas. Android exige mismo applicationId + certificado y código de versión creciente para actualizar. **Nunca desinstalar sin guardar y verificar antes un respaldo editable de cada proyecto fuera de la app.** PhotoLayra 1.4 sigue siendo compatible con el mismo esquema local y el mismo origen WebView. No se promete migración in-place desde beta debug antigua con otra firma. Las instalaciones Play son otro canal (Play App Signing); no se presupone que su certificado coincida con el de distribución directa.

## Una vez, bajo custodia exclusiva del propietario
1. En un equipo propio, elegir keystore existente o generar uno con JDK, por ejemplo:
   `keytool -genkeypair -v -keystore photolayra-release.jks -alias photolayra -keyalg RSA -keysize 3072 -validity 10000`
   Las contraseñas se solicitan interactivamente y se guardan de forma segura. No enviarlas por chat, Git ni documentación. Copia cifrada offline del keystore. No crear una llave nueva en cada build.
2. Consultar el fingerprint público: `keytool -list -v -keystore photolayra-release.jks -alias photolayra`; copiar el SHA-256 del certificado, no el archivo privado.
3. GitHub → Settings → Environments → New environment: **photolayra-signing**. Restringir deployment branches a `main`, preferentemente con protección de rama y reglas que eviten cambios no revisados. Los jobs pull_request no acceden a este environment. Revisión manual del environment es opcional y depende de las preferencias del dueño.
4. En ese environment añadir cuatro **Environment secrets** (el prefijo en GitHub es ANDROID):
   - ANDROID_KEYSTORE_BASE64: bytes del .jks codificados Base64, sin saltos de línea. Desde Linux, con GitHub CLI autenticada y repo exacto: `base64 -w0 photolayra-release.jks | gh secret set ANDROID_KEYSTORE_BASE64 --env photolayra-signing --repo OsmanJimenez/PhotoLayra`. No imprimir/salvar la cadena en Git/chat. En otro sistema usar su Base64 equivalente sin saltos.
   - ANDROID_KEYSTORE_PASSWORD: solicitar por interfaz secret o CLI interactiva.
   - ANDROID_KEY_ALIAS: alias usado (ej. photolayra).
   - ANDROID_KEY_PASSWORD: contraseña de la clave (no necesariamente la misma que keystore).
   Las variables no deben exponerse a PRs ni workflows de terceros. No usar un token de permisos excesivos.
5. Settings → Secrets and variables → Actions → Variables: crear variable pública de repositorio **ANDROID_SIGNING_CERT_SHA256** con fingerprint del paso 2, con o sin dos puntos; **ANDROID_STABLE_BETA_ENABLED** inicialmente `false`. Solo establecerla `true` tras configurar la custodia y advertir a quienes tengan una beta previa que comprueben sus respaldos.
6. El flag `publish_apk=true` de workflow dispatch en main exacto es el único disparador de release owner. `build/android` ejecuta únicamente build y QA privadas, sin firma ni publicación. No activar una release real hasta haber completado la vía de respaldo y la verificación del certificado. Main push normal sigue publicando solo web.

## Validación y publicación

La rama/flag ejecuta un job separado bajo environment protegido; verifica SHA exacto main antes del paso de firma, compila APK debug de prueba + APK androidTest, re-firma ambas con mismo certificado del propietario, comprueba apksigner y fingerprint (exactamente un firmante), verifica que todos los archivos del ZIP de ambos APK salvo sus firmas conservan SHA-256, ejecuta AOSP en esas dos APK **ya firmadas**, y sube solo APK app y metadatos públicos de firma. No sube keystore, contraseñas ni APK instrumentación. Si falta cualquier variable/secret, fingerprint difiere, falla QA o main cambia, no publica.

El job de release comprueba commit/versionCode/version/bytes/SHA/fingerprint del artefacto firmado contra sus datos exactos, publicación inmutable, vuelve a verificar HTTPS pública y checksums. La beta sigue siendo una build debug de pruebas, no una distribución Play ni una llave de producción Play. El Store enlaza solo el APK real validado. No se actualiza automáticamente desde una APK Play.

Esta automatización de firma puede quedar preparada sin credenciales: ningún secreto real fue creado ni configurado aquí; ningún APK de firma persistente se declara publicado hasta el primer job real firmado y verificado. El LiveUpdate web tiene anclajes y llaves independientes, consulte [contrato OTA](ota-signed-manifest-contract.md); todavía no se habilita red ni updater.
