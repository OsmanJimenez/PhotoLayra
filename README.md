# PhotoLayra
Editor de composición, capas y transparencia. Trabaja localmente con PNG/JPEG/WebP, texto, formas y controles precisos. Exporta imagen en PNG con alfa, WebP con transparencia y calidad ajustable, JPEG con fondo explícito o copia editable. Sin backend, cuentas, anuncios ni red de producto.

**1.1 — Precisión:** seis anclajes al rectángulo del lienzo, incluidos giros y volteos, y mango circular de giro libre en el lienzo con snap angular opcional de 15° (tolerancia 3°). El inspector conserva controles numéricos. En teclado, [ y ] giran 1°; con Mayús, 15°. Un gesto confirmado es una entrada de Undo; cancelarlo no cambia el proyecto.

## Independencia
Node 24/npm, JDK 21, SDK 37.0/build-tools 36.0.0. Cada proyecto puede copiarse fuera del repo:
```sh
npm ci
npm test
npm run typecheck
npm run build
npm run test:e2e   # CHROMIUM_EXECUTABLE_PATH cuando se usa Chromium externo
npm run android:sync
cd android && bash gradlew assembleDebug
```
APK debug solo QA interno, sin firma de producción ni publicación Play. Demo bajo /apps/lumaplexa/, bundle Capacitor raíz /. 

El historial de edición es por sesión; proyectos y assets se guardan en IndexedDB. Puedes exportar la composición o copia JSON v1 editable. Conserva tu copia antes de borrar datos. 20 MP exportación/48 MP assets decodificados; si la memoria de Undo está llena, guardar/cerrar/reabrir. El canal alfa y dimensiones se conservan según formato seleccionado. No procesa SVG ni imágenes animadas. Ver PRODUCT.md, DESIGN.md, TESTING.md y marketing.

### 1.2: edición fotográfica no destructiva
Selecciona una capa raster visible y desbloqueada. Usa Estilos (6 recetas, miniaturas reales) o Herramientas > Luz y color, Detalle, Curvas, Viñeta, Luz selectiva. Desliza horizontalmente para cambiar valor y verticalmente para cambiar ajuste; también se puede usar el slider/pestañas. Mantén el botón de vista para comparar con la foto antes de esta herramienta. Cancelar descarta; Aplicar guarda una revisión. Recortar altera el lienzo y conserva las fuentes. Modos de fusión raster en Ajustar. Los proyectos anteriores v1 y sus copias importan sin perder píxeles, con receta neutra y mezcla normal; los nuevos respaldos son v2. Los archivos íntegramente locales y el PNG alfa se conservan. Véase PRODUCT.md para cobertura y brechas frente a Snapseed; no se promete paridad total.

### PhotoLayra 1.3
PhotoLayra es el nuevo nombre visible de Lumaplexa. Conserva ruta `/apps/lumaplexa/`, identificador Android estable, misma base local y formato de respaldo. No migres ni vuelvas a importar proyectos por el cambio de nombre. Desde **Herramientas** toca una de las once opciones en cuadrícula; Balance de blancos abre calor/matiz y Girar capa permite giro táctil, ±90°, volteos, comparar y confirmar o cancelar. Estilos y Capas mantienen sus accesos separados.

## Repositorio independiente · publicación
Este repositorio contiene fuente completa del editor, build web independiente y Android Capacitor. La versión de prueba anterior se conserva en [Store](https://store.osmanjimenez.dev/apps/lumaplexa/), misma URL y mismo almacenamiento local. El sitio independiente esperado tras habilitar y desplegar Pages es `https://osmanjimenez.github.io/PhotoLayra/` (no se afirma publicado hasta verificar HTTP 200). El nombre cambió, no los identificadores técnicos.

### Desarrollo
Node 24, `npm ci`, `npm test`, `npm run test:e2e` (Chromium de Playwright), `npm run build`. Android SDK37/JDK21, `npm run android:debug` para pruebas. Instalar Chromium con `npx playwright-core install chromium`. Los IDs de paquete, formato de copia y base local son estables, no se borran datos por actualizar la aplicación.

### GitHub Pages
1. En Settings → Pages del repo elegir Source **GitHub Actions** una sola vez (GitHub exige permiso administrativo; workflow no intenta inventar PAT).
2. CI de `main` construye `/PhotoLayra/` y publica con GitHub Pages después de typecheck/unit/E2E. PRs solo prueban; no despliegan.
3. El nuevo sitio independiente tiene un origen diferente al Store: no ve proyectos guardados en el otro origen. Exporta una copia editable JSON en la app original e impórtala voluntariamente en el nuevo origen si lo deseas. La ruta original se mantiene, no es redirección automática.

### Publicar APK beta explícitamente
En Actions → “PhotoLayra · Web, Android QA y beta” → Run workflow → branch `main` → activar **publish_apk** (booleano, por defecto false). Con ese flag se adjuntan APK y build de espejo a una pre-release GitHub versionada por versión y commit. Los PR ejecutan un build debug privado necesario para instrumentación AOSP, sin publicar APK. Push normal a main no construye ni publica APK. La rama dedicada `build/android` ejecuta build y QA privadas, nunca firma del propietario ni publicación APK. Para publicar la beta se requiere siempre el flag manual `publish_apk=true` en main exacto, firma del propietario y ambos QA verdes. No publica Pages en la rama de build.

La pre-release contiene `PhotoLayra-<version>-debug.apk`, `.sha256`, `apk-manifest.json` (URL real, bytes, hash, versión, commit, firma), `PhotoLayra-store.zip` y SHA-256, `store-manifest.json` (base href /apps/lumaplexa/, versión/commit, hash/bytes). El workflow exige 40 tests y E2E, runtime AOSP real, APK válido con permisos mínimos, main aún en commit exacto y verifica HTTPS público y hashes después de publicación. No sobreescribe una beta existente.

**Firma:** debug del runner, no firma de distribución ni Play Store; dos builds en runners distintos pueden tener certificados distintos. No se entrega ni almacena clave de producción; para actualización estable futura configurar clave de firma administrada por el propietario, sin subirla al repositorio. No prometer actualización in-place de APK debug anterior sin comprobar certificado. Exporta el respaldo editable antes de desinstalar. Ninguna integración de Google Play, anuncio ni servicio pagado.

### Store como espejo seguro
Tras la primera pre-release y verificación HTTPS, Store puede fijar la URL del asset **PhotoLayra-store.zip**, commit, versión y SHA-256 de su manifiesto, verificar bytes y descomprimir únicamente dentro de la ruta histórica `/apps/lumaplexa/`. Así mantiene origen, identidad, datos locales y enlaces sin mantener una segunda fuente. Esta integración pertenece a Apps Factory y se aprueba en su propio PR; deja la ruta anterior intacta hasta entonces. No usar una URL supuesta para APK: el catálogo solo enlaza un archivo público descargado y verificado realmente.

## Archivos Android y primera apertura (1.4)
La guía inicial es opcional y puedes continuar sin abrir una foto. El selector AndroidX PickVisualMedia usa Photo Picker o fallback de documentos del sistema (API 26+), sin pedir acceso amplio, preservando bytes originales PNG/JPEG/WebP con límite de 16 MB. Cancelar no es rechazar permiso; si el proveedor no concede acceso a una URI seleccionada, puedes elegir otra o reintentar. En Android 10+ la imagen exportada se escribe mediante MediaStore en Pictures/PhotoLayra; en API 26–28 se elige destino con ACTION_CREATE_DOCUMENT. Las copias JSON editables usan ACTION_CREATE_DOCUMENT en todas las versiones. Compartir imágenes usa FileProvider y caché privada. No se cambia aplicación, origen ni esquema IndexedDB. No requiere permiso de Internet en 1.4.

No desinstales una beta firmada con clave distinta sin guardar y verificar antes respaldos editables. Ver [plan LiveUpdate y firma](docs/liveupdate.md); OTA no se activa ni se publica una beta nueva en esta etapa sin firma y QA.

## LiveUpdate (variante sideload opcional)

El build Android ordinario y la web no activan OTA ni piden acceso a Internet. Existe variante nativa opcional y manual, con manifiesto firmado y bundle cifrado; se valida y prepara localmente, no se aplica al descargar, requiere reinicio explícito con cambios guardados, y vuelve a última versión sana si no arranca. La publicación real requiere [firma del propietario](docs/android-owner-signing.md), [anclas y activación OTA](docs/ota-owner-activation.md). Ver [contrato criptográfico](docs/ota-signed-manifest-contract.md) y [rollout](docs/ota-rollout.md). Las claves de QA son solo efímeras de CI, los APKs fixture no salen del runner.

La publicación OTA real se inicia únicamente con el flag manual `publish_ota=true` y [publisher owner protegido](docs/owner-ota-publication.md); la rama Android solo QA privada. El [toolkit reutilizable](docs/ota-toolkit-consumer.md) materializa fuentes piloto inmutables por SHA en otros productos sin duplicar lógica ni activar OTA por defecto.

### 1.5 · Exportación WebP
En Exportar, elige PNG sin pérdida, JPEG de fondo opaco o WebP con transparencia y calidad ajustable. WebP comprime los píxeles RGB; si necesitas mantenerlos sin pérdida, usa PNG. El motor verifica MIME y cabecera y no guarda un PNG con extensión WebP si el dispositivo no soporta el encoder. El guardado Android conserva la extensión y usa MediaStore o el selector de documentos existente; no añade permisos ni cambia proyectos, esquema o copia editable. No se publica una nueva APK hasta firma compatible y QA exacta.
