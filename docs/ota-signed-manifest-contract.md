# Contrato nativo de manifiesto OTA firmado (base preparatoria, no activada)

Este módulo Java interno **no descarga, instala ni publica nada**, no expone métodos al WebView y no incluye anclas o claves de producción. Su objetivo es autenticar el manifiesto antes de permitir cualquier operación de actualización. Las 22 pruebas JVM usan pares de claves P-256 efímeros en memoria.

## Formato de transporte

- Objeto JSON UTF-8 de hasta 32 KiB, exactamente dos campos: `payload` y `signature`.
- Ambos valores base64url canónico **sin padding**. El payload decodificado puede ocupar hasta 8 KiB. La firma es ECDSA P-256/SHA-256 en DER ASN.1 (no P1363), calculada sobre **los bytes exactos** del payload UTF-8, incluidos espacios si se usan.
- El payload es un objeto JSON plano. Solo los campos previstos, valores string ASCII literales (sin escapes) o enteros decimales positivos/cero sin signo, exponentes, decimales ni ceros iniciales. Duplicados/desconocidos, bytes inválidos y contenido posterior se rechazan.
- Campos obligatorios:

| Campo | Formato |
| --- | --- |
| protocol | 1 |
| applicationId | dev.osmanjimenez.lumaplexa |
| channel | sideload (OTA no habilitada en canal Play) |
| dataSchema | 2 |
| revision | entero > high-water mark nativo persistente |
| version | versión semántica de tres números sin prefijos ni ceros iniciales |
| commit | exactamente 40 hex minúsculos |
| nativeMin / nativeMax | enteros positivos de versionCode; binario actual dentro del intervalo |
| issuedAt / expiresAt | epoch UTC segundos; vigencia máxima de 30 días, emisión no más de 300 s futura y expiración estrictamente futura |
| bytes | longitud del ZIP cifrado ≤10 MiB, positiva y múltiplo de 16 |
| sha256 / plainSha256 | SHA-256 del ZIP cifrado / original, hex minúsculo de 64 caracteres cada uno |
| checksumV4 | salida RSA2048 Capgo V4, hex minúsculo de 512 caracteres |
| sessionKey | IV base64 estándar 16 bytes + ':' + sesión RSA cifrada de 256 bytes base64 estándar; padding exacto, 369 caracteres |
| url | literal HTTPS: https://github.com/OsmanJimenez/PhotoLayra/releases/download/ota-v{version}-r{revision}-{commit12}/PhotoLayra-ota-{version}-r{revision}.zip.enc |

El emisor renombra el ZIP cifrado de Capgo a ese nombre de Release inmutable. La firma ECDSA se crea fuera del dispositivo con la llave privada del propietario; solo una llave pública EC SPKI base64url sin padding anclada al binario nativo se admite. El verificador no descarga claves, no permite URL arbitraria, y no acepta llave del manifiesto.

Fuentes de formato Capgo V4 verificadas en CLI 8.132.6, commit e41171169808f68301064b925f9b2e2412ded623:
- https://github.com/Cap-go/capgo/blob/e41171169808f68301064b925f9b2e2412ded623/cli/src/api/crypto.ts
- https://github.com/Cap-go/capgo/blob/e41171169808f68301064b925f9b2e2412ded623/cli/src/bundle/encrypt.ts

## Integración futura y guardas

1. Obtener el manifiesto del origen fijo por HTTPS con límites mientras se descarga (no solo comprobar tamaño tras descargar), timeout estricto, sin cookies/telemetría/URL de JS y controlar redirecciones. La verificación no implementa transporte.
2. Pasar a `verify` la llave pública de configuración binaria inmutable, versionCode nativo, reloj UTC nativo y high-water mark duradero. Si falta cualquier precondición, fallar cerrado y continuar offline con versión local. No cambiar el high-water mark al solo verificar manifiesto.
3. Descarga nativa acotada por longitud firmada y tope real de flujo; `verifyEncryptedBundle` valida lectura exacta, ausencia de byte extra y SHA-256. Mantener el mismo archivo inmutable y privado verificado hasta instalación, no re-descargar desde otra ruta. Las redirecciones HTTPS necesarias del CDN de GitHub requieren allowlist explícita. El verificador únicamente valida la URL inicial; no sigue redirecciones.
4. Capgo 9.1.9 debe verificar el segundo anclaje RSA, formato V4, ambos SHA-256, descifrado y contenido. La validación aquí comprueba el **formato** del checksum/sessionKey, no sustituye esas comprobaciones criptográficas de Capgo. Limitar descompresión a 64 MiB/512 archivos/ZIP web-only; bloquear código nativo y rutas maliciosas. No confiar en checksum suministrado por JavaScript.
5. Tras verificar bundle completo, staging privado y transacción nativa, avanzar duraderamente el high-water mark; rollback local por salud **no** debe bajar ese contador. Si un revision falla la activación, el siguiente release OTA debe incrementar el revision. Mantener versión sana previa y notificar ready solo tras bootstrap y persistencia sana. Antes de habilitar, prueba AOSP real del proveedor criptográfico Android API26+, del origen y persistencia IndexedDB, sin red Capgo, de rollback y del canal Play deshabilitado.
6. APK estable inicial y custodias del propietario siguen pendientes. No se activa, publica ni permite descarga OTA con claves de muestra. Esta fase no habilita INTERNET ni agrega dependencia Capgo.

Resultado de esta fase: `javac --release 8` + JUnit 4.13.2 local aislado, 22 pruebas aprobadas. No se afirma cobertura del proveedor Android ni el updater hasta ejecutar las pruebas nativas de integración.

## Transporte nativo aislado (segunda fase, sin activación)

`OtaTransport` consume solo el manifiesto fijo
`https://osmanjimenez.github.io/PhotoLayra/updates/manifest.json`, sin redirects y con cuerpo limitado durante la lectura a 32 KiB. Solo una instancia autenticada de `OtaManifestVerifier.Manifest` permite descargar el bundle. El URL inicial debe ser el asset GitHub fijo y las redirecciones absolutas (máximo tres) solo admiten HTTPS y hosts exactos `release-assets.githubusercontent.com` o `objects.githubusercontent.com`, sin userinfo/fragmentos ni puerto alternativo. Query CDN temporal se conserva y nunca se registra.

No se utiliza una sesión HTTP compartida: socket TLS directo, confianza de plataforma y verificación HTTPS del hostname, sin client keys, gestor de cookies/auth, proxy, referrer, credenciales o redirects automáticos. Se aplican timeout TCP connect y de lectura de 10 s, más límite monotónico de 120 s por respuesta (leer puede finalizar hasta 10 s después si estaba bloqueado). DNS/handshake y comportamiento TLS del proveedor Android deben validarse en AOSP antes de activar; ninguna prueba JVM contactó un endpoint real. Framing HTTP/1.1 acepta body con longitud fija, chunked estrictamente acotado por framing, o hasta cierre; rechaza encabezados críticos duplicados, encoding distinto de identity, HTTP parcial, exceso y truncación.

El caller nativo debe pasar un directorio privado **canónico, existente y exclusivo de la app**. El staging crea un archivo nuevo atómico 0600, transmite como máximo el tamaño firmado sin escribir bytes adicionales, exige EOF/framing y SHA-256 exactos, establece 0400 y devuelve ese archivo verificado para posterior instalación local. Si ocurre error (incluso cierre de conexión fallido), elimina el temporal. No entrega rutas arbitrarias, no vuelve a descargar, no modifica el high-water mark y no activa Capgo; el caller debe mantener la misma instancia de manifest/archivo, proteger frente a modificación concurrente y volver a verificar antes de su uso por el instalador nativo, que debe implementar doble firma, límites ZIP y rollback por separado.

Pruebas JVM de esta fase: 14 casos de transporte con respuestas simuladas y framing HTTP de memoria, más 22 del verificador, total 36/36. No se verificó TLS real, no se activó INTERNET y no existe bridge nuevo. SHA-256 OtaTransport.java 16a34d523ac331c2c63e00e45e92443e62362bc71d0cc9fe7c221ec9be522b03; OtaTransportTest.java 1c7ff460654b93f8da200e6fa2ce2b9957182a0c88e9a69abc63a1b83e07b48b.

## Fachada nativa condicional y ledger (tercera fase)

`PhotoLayraOtaPlugin` se compila únicamente en la variante OTA explícita (`src/ota/java`), con `BuildConfig.PHOTOLAYRA_OTA_ENABLED` y llave pública de manifiesto anclada `PHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY`. Si la llave falta o es inválida/estado local ilegible, devuelve deshabilitado. La variante sin OTA no registra esta fachada ni incluye permisos de red. El build de fixture permite únicamente la inyección **package-private Java nativa** `setFixtureConnector(OtaTransport.Connector)` cuando `PHOTOLAYRA_OTA_FIXTURE` es true; no se expone como método del bridge y no admite datos de prueba suministrados por JS.

API JS reducida y sin URL, path, hash, llave ni bundle id de entrada:

- `status()`: enabled, version (versión nativa), revision (high-water confirmado, no implica versión activa), pending (paquete local preparado), quarantined (reserva incierta), scheduledRevision y activationRequested si corresponde.
- `check()`: available false/reason, o version, revision numérica segura, bytes y token opaco de 256 bits efímero, de un solo uso hasta cinco minutos.
- `downloadAndSchedule({revision,token})`: autoverifica manifiesto firmado ya comprobado, su compatibilidad, token, expiración y contador persistente; descarga una vez, staging privado y Capgo local autenticado. **No establece next ni activa**. El resultado scheduled=true significa preparado localmente; no es restart/instalación activa.
- `activate()`: solo tras botón explícito con flush/close de la edición desde frontend, obtiene el ID desde metadata nativa duradera, comprueba PENDING local y establece next. Devuelve activated=true; frontend llama inmediatamente al reload oficial de Capgo. El motor aplica watchdog y rollback; la app confirma ready después de comprobar bootstrap/IndexedDB/DOM.

El ledger mantiene confirmado, reserva durable y candidato instalado, y el registro de paquete pendiente. Antes de invocar instalación local persiste reserva; tras recibir ID autenticado lo persiste luego confirma high-water y metadata local. Si se interrumpe antes de confirmar, la reserva sigue bloqueando replay, incluso tras muerte de proceso. Una reserva con candidato conocido y aún PENDING local puede recuperarse transaccionalmente. Si estado incierto no se puede comprobar, queda en cuarentena hasta un revision superior. Activación o rollback limpia únicamente metadata pendiente, nunca el high-water. Fallo de commit Android SharedPreferences deja la instancia en modo fail-closed (sin confiar en memoria no durable). Todo trabajo se serializa entre instancias de Activity, sin depender de estado WebView.

No se ejecuta Capgo local a través de URL de JS: se usa el archivo readonly de `stageEncryptedBundle`, verificaciones RSA/ZIP del bridge nativo por separado y limpieza temporal. No hay keys privadas de producción. El test JVM del ledger incluye ocho casos (total 44/44 con los anteriores). Compilación Java 8 de la fachada validada contra Android SDK37 y clases Capacitor cacheadas, con stubs exclusivamente de compilación del contrato Capgo; la comunicación real con el patch y AOSP aún necesitan CI.
