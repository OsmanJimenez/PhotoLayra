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
