# Validación de Lumaplexa 1.0.0 — 26/12/2026

## Puertas de calidad y revisión independiente
Investigación de competidores y reseñas, alcance de composición por capas, diseño de identidad y arquitectura independiente; implementación, integración Android, refinamiento, pruebas y correcciones. Revisión crítica independiente 86/100 provisional (antes de documentación y recursos finales); evaluación final local 88/100: profundidad 9, función 9, móvil 8, identidad 9, motion 8, valor 9, arquitectura 9, persistencia 9, privacidad 9, QA 9. No computa como aprobación de Play Store ni de un dispositivo físico.

## Evidencia ejecutada
- Node 24.24, Chromium 158 y SDK37/JDK21. 26 pruebas unitarias reales (18 dominio, 6 gestos y 2 validación raster), typecheck, compilación de producción Angular, dos suites de interacción y captura con fixtures sintéticos originales. Sin errores de consola ni solicitudes externas.
- Crear desde foto, PNG transparente superpuesto, editar posición/dimensiones/opacidad/rotación, voltear, cambiar orden y bloqueo, mover mediante puntero, redimensionar y pinch, deshacer/rehacer, exportar PNG y JPEG. PNG de 800×600 mantiene esquina RGBA [0,0,0,0]; JPEG fondo [255,221,157,255]. Exportación real 12 MP (4000×3000) conserva dimensiones y transparencia; archivo raster malformado, SVG/animación no admitidos. Lienzo fuera de límite bloqueado. 
- CRUD, duplicado, búsqueda, guardado, respaldo JSON correcto y corrupto sin pérdida, tema y persistencia. Regresión: atrás del navegador, eliminar y volver hacia delante no resucita proyecto. Exportación visible en pantalla corta.
- 320×568, 390×660, 768, 1024, 1440 px en claro/oscuro. Capturas reales pobladas 1170×2079; inspección visual de galería, editor, capas, inspector, exportación, oscuro y ajustes. Recursos propios (sin imitaciones, marcas, imágenes de usuarios ni licencia ajena).
- Copia aislada del proyecto: npm ci, typecheck, 26 pruebas, build, Capacitor sync, Gradle assembleDebug y assembleDebugAndroidTest exitosos. APK debug firmado: 5.182.255 bytes, SHA-256 `6d1c72b42d6d7cab3b4f3cfe2ea2663b1eeecbb2a51e5309ec635ea7110cfe84`, dev.osmanjimenez.lumaplexa, 1.0.0/code1, SDK37/min26, sin Internet ni almacenamiento amplio, VIBRATE y receiver interno; backup automático deshabilitado. Sin publicar APK.
- Test instrumentado del WebView con fixture controlado e interacción real, atrás, persistencia y recreación compilado; ejecución CI AOSP API35 requerida antes de fusionar. No sustituye prueba física del selector nativo de imágenes, destino de compartir, teclado y calidad de animación a 60fps.

## Plan para testers
1. Importa un PNG transparente propio, ubícalo encima de una foto sin perder alfa. Cambia tamaño/posición y compara PNG/JPEG exportados en otro visor.
2. Edita capas y texto, comprueba deshacer/rehacer, persiste al cerrar y volver; atrás cierra primero el modal.
3. Duplica, borra con confirmación, respalda y restaura; prueba respaldo inválido sin sobrescribir lo existente.
4. Verifica tema, rotación/dispositivo chico, accesibilidad (reducir movimiento), teclado y exportación nativa compartida. Usa modo avión y comprueba edición; 16 MB archivo individual, 48 MP decodificados total y 20 MP lienzo. No utilizar información sensible.
5. Reporta versión, dispositivo, pasos y error sin datos, imágenes ni backups personales. La selección del archivo y compartir con otra app son acciones voluntarias.

## Recursos
95b7fa9d1e45053835a44b780c6fe0560d75db09f413a094c8ceb40dcda1e850  marketing/screenshots/01-proyectos.webp
63e5f5d1567a7c80df9647e597707dd944e7a5407b6d36a412d261d530208053  marketing/screenshots/02-editor.webp
a23713ba9f95e92130a143bf358b8e3b7ccbd358fb79db74cb425132cdb079ce  marketing/screenshots/03-capas.webp
f85e662c404688483b04ece9bd46a134c24aa621e20e556884ee0dc74bb3ab0f  marketing/screenshots/04-inspector.webp
cc056f2b9ed6ccffaf32d9f8f264f80fd65b5560218a57eecbda527b9bc542de  marketing/screenshots/05-exportar.webp
8be03c5b33408e168f83e8f1b7c885560e41827ba1b0fe67643953dc42bc5580  marketing/screenshots/06-oscuro.webp
3fe71dd8687f226cdf0f535ea52832b6226ebfc625762de6d20aae975d71b5af  marketing/screenshots/07-ajustes.webp
5c70b6f2e6e8652efe6b6e8be54f79ec8ee5a81d21bfc700e7a3c30305215d99  marketing/play-store/screenshots/01-proyectos.jpg
468b06b8403f33520415bf29b946c9d9dd25fb03089f8481f131707908d23fa9  marketing/play-store/screenshots/02-editor.jpg
616c4196cfc7f64092b9b4c4e82977c14b71be0ade45433e07fd79ea4c4b73db  marketing/play-store/screenshots/03-capas.jpg
6fa5f4c4106bbe20184f2605ff6b883366f66606ed9e9bcd15208c8e514ded30  marketing/play-store/screenshots/04-inspector.jpg
def8bf9a9f0eb0b029c8bad923633fc42f9a14d7b2b68efced5919a11908ec69  marketing/play-store/screenshots/05-exportar.jpg
cd022cea9ee517c4598d9064628da090a447967ce95cd96342f8543af092ca60  marketing/play-store/screenshots/06-oscuro.jpg
720c695607a8e5bc4787f1945ec4310809c4fff4b2ef234366d7453de05c9793  marketing/play-store/screenshots/07-ajustes.jpg
7c2f0f8ceff8d32d0a7c3134dd9816cda0977a48c3a2ebc403d62645cdf0c2e0  marketing/play-store/icon-512.png
b432ecfc831ecbe8bbe545082aed7dce5fbdb150fc9d05f6646e03e082af25bd  marketing/play-store/feature-graphic.png

## Dependencias y riesgo
Atralume 0.2.5 (MIT), Angular/Capacitor (MIT), Taiga UI/Dexie/RxJS (Apache-2.0), tslib (0BSD); el build genera el inventario third-party. `npm audit --omit=dev` reporta 12 nodos (7 high transitivos y 5 moderate, 0 critical), propagados por parse5 GHSA-wp8c-jm64-5g84 y minimatch GHSA-g3hv-75wg-m249 bajo Atralume/Taiga; sin arreglo compatible ofrecido. Se inspeccionó metafile real de `ng build --stats-json`: parse5, minimatch, ng-morph, ts-morph y multimatch aparecen 0 veces en inputs y outputs del bundle web; no son rutas de ejecución de esta app. No se declara «cero vulnerabilidades». Pendiente del upstream, no forzar actualización incompatible; revisar en próxima revisión de apps. Bundle inicial 783,86 kB, transferencia estimada 145,04 kB, editor lazy 81,76 kB; no medición de fps real Android.

# Validación de precisión 1.1.0 — 28/12/2026

## Alcance y puertas (sin cambio de dependencias ni de esquema)
Main reconciliada en `3b98ec3499a4695041af661b587ed44f6fead2f2`, 51 archivos fuente/lock/documentación del producto coincidieron por SHA de blob antes de modificar. Leídos AGENTS.md, README, docs/FACTORY.md, docs/CLOUDFLARE.md, docs/OPPORTUNITIES.md; los 8 contratos de rules/ (README y 01–07) y los 6 de rules/subagentes (README y 01–05) vigentes; árbol remoto verificado. Investigación complementaria y roadmap en PRODUCT.md. No se cambian reglas, infra, identidad, esquema JSON v1 ni dependencia alguna.

1. Contratos e investigación: leídos los 19 documentos anteriores, benchmark y referentes en PRODUCT.md, paridad y alcance verificables.
2. Ecosistema: patrones Konva/Fabric/miniPaint revisados; implementación pura propia, sin nuevas dependencias.
3. UX: seis anclajes contextuales de una pulsación; selección y nombre, posición, tamaño, rotación, opacity/flip se conservan. Mango circular a 34 px del borde, 48 px target, fallback de lado y valor mostrado durante giro. Teclado alternativo, snap configurable. Sin quitar la edición precisa anterior.
4. Revisión de identidad real comparada con Moneda, Ciclenza y Repnexo: lienzo protagonista, controles contextuales y paneles laterales distinguen al editor aun sin color/logos. Capturas de 320 px (los 6 targets tienen al menos 48 px de ancho/alto dentro del viewport), escritorio 1440 (lienzo amplio con dos laterales) y oscuro 390 revisadas. No medición de fps físicos ni latencia humana.
5. Arquitectura: geometría de dominio/viewport pura, inspector y stage existentes; transacción única por gesto, cancelar/pinch descarta preview, conservar IndexedDB y snapshots/activos originales.
6. Nativo: APK e instrumentación reproducibles en copia independiente; prueba AOSP de toques y persistencia exigida en CI. Back, selector y compartir existentes preservados. Dispositivo físico pendiente.

## Pruebas ejecutadas
- `npm ci --offline` con lockfile 1.1 y caché previamente verificada, `npm run typecheck`, `npm test`: 31/31. 5 nuevas pruebas de precisión (6 anclajes × 4 rotaciones × flips × tamaños incluido sobresaliente; historia intacta, validación, mango alternativo independiente de zoom/flip y discontinuidad angular).
- `npm run build`, Chromium 158 `node src/app/features/editor/editor-smoke.mjs` y `node scripts/e2e.mjs`: verdes. Seis anclajes sobre capa rotada y flip; arrastre del mango con mouse 90→135°, toque real CDP 90→120°, Undo/Redo de un único gesto/cancelación táctil; teclado 90→91° y persistencia tras recarga. Regresión arrastre, esquina y pinch 200%; importar raster/PNG transparente, multi-capas, editar, voltear, bloquear, duplicar, ocultar, eliminar, respaldos/recuperación, tema y atrás. PNG real 12 MP con alfa, PNG 800×600 [0,0,0,0], JPEG fondo [255,221,157,255]. 10 combinaciones 320/390/768/1024/1440 en claro/oscuro; cero errores consola, peticiones externas o HTTP fallidos.
- `npx cap sync android`; `gradlew --offline --no-daemon assembleDebug assembleDebugAndroidTest` completados en JDK Temurin 21.0.13.1, Gradle 9.8.2, SDK37. APK QA debug 5.184.191 bytes, SHA256 `19953ac573408a252529e1c5b4067817ac04499673dd59fe6eb7d63b0d075278`, id dev.osmanjimenez.lumaplexa, versionName 1.1.0/code 2, min26/target37. Permisos AAPT: VIBRATE y receiver interno, sin INTERNET ni almacenamiento amplio. Test nativo incluye toques reales de alineación izquierda y superior, comprueba persistencia después de Back/recreación. La ejecución AOSP API35 depende de CI; APK físico pendiente.
- `npm audit --omit=dev --json`: idénticos 12 nodos transitivos (7 high, 5 moderate, 0 critical) que 1.0; parse5/minimatch en cadena de herramientas Atralume/Taiga no utilizados por código de runtime según auditoría de bundle anterior. No se afirma cero vulnerabilidades, ni se fuerza una actualización incompatible. Lockfile solo modifica versión raíz. Sin SDKs publicidad, cuentas, red, telemetría ni cambios en privacidad.
- 7 capturas promocionales 1170×2079 tomadas desde la aplicación 1.1 ejecutada con fixtures locales (WebP y JPEG); la captura de inspector muestra la nueva cuadrícula y la de editor el mango. Se sincronizan los bytes de producto/catálogo; icono 512 y feature graphic originales conservados. Pruebas de selector nativo, compartición, teclado físico y teléfono pendientes para beta; no publicar APK ni Google Play todavía.

## Scorecard crítico local (pendiente CI exacta)
| Dimensión | Puntos | Evidencia y criterio |
|---|---:|---|
| Profundidad | 9 | Composición alfa/transparencia, herramientas 1.1 útiles para usuario de PNG. |
| Fricción | 9 | Un toque por anclaje y arrastre directo de giro; no cronometraje humano. |
| Sensación nativa | 8 | 48 px, gesto, control de zoom y back; AOSP requerido. |
| Identidad/modo oscuro | 9 | Capturas propias comparadas y tres atributos tema sincronizados. |
| Motion | 8 | Vista interactiva, guía y etiqueta angular, cancelación reversible; sin fps físico. |
| Valor visual | 9 | Marco rotado, anclaje exacto y preservación de resolución. |
| Arquitectura | 9 | Separación pura y sin nuevas dependencias; 31 pruebas. |
| Persistencia/offline | 9 | Estado sobrevive reload y export 12MP; JSON v1 intacto. |
| Privacidad/licencias | 9 | Auditoría sin critical, cero solicitudes externas y permisos mínimos. |
| QA/Android/Play | 9 | Chromium amplio, APK/test compilados, 7 recursos reales; exigir CI Android + Store seguras. |
| Total | **88/100** | Todas >=7; no se identifica bloqueador local; **merge condicionado** a puertas completas y CI exacta. |

## Hashes de capturas de 1.1
e632d026b47b089516ebaa4cb078d14a5e98eea698857c9ad571f50310615d78  marketing/screenshots/01-proyectos.webp
85213cfb8845ad0ce26ce1b5514bd79350f912448164200b783be0a82ebabae0  marketing/screenshots/02-editor.webp
c23511090a0b351ec1a6bcb3427b19258caf87512717e05c70af38227869c753  marketing/screenshots/03-capas.webp
20e1bfa08703ca96836713b6e13c5c2fdea54419eb0727fe30062ccb24654024  marketing/screenshots/04-inspector.webp
5e4857f66dbc8c084ff48e1e6b461091c66bf91c7ea434839c4afd377855309b  marketing/screenshots/05-exportar.webp
8bcc507d770b2fd63523dac21b68b8c46c2e086ab3cc1a5bf509496c88535827  marketing/screenshots/06-oscuro.webp
13dd4efda5fcccbad78e6490dc9899e2b4526edb6cf32d74569c39f6df30440b  marketing/screenshots/07-ajustes.webp
556b44d48f1ad4bb90a480ec958c2c17b30b2e09bc9c89fd1ecdd528ac60edef  marketing/play-store/screenshots/01-proyectos.jpg
b96a832d72e2e197bc3beab184804664e480e45e5eb9cad2d7dafb9ccad50043  marketing/play-store/screenshots/02-editor.jpg
0f9a35e718bf859c87fd835c5333fb422470085718484c394817e6242c179e85  marketing/play-store/screenshots/03-capas.jpg
64b6e96cd9cc81ccaca0cd2ff76a529f1771413d0ae4ba36907b7e52ce55c5d7  marketing/play-store/screenshots/04-inspector.jpg
8f5b73ef598d706f93b3431cc8d7d281e78cc46a6db37fabd1fd8e95ceb9033d  marketing/play-store/screenshots/05-exportar.jpg
f2eac1ea4655e4f489ecb2a705147b5c290b37e9710ce0bb745af9e0fa5b66bc  marketing/play-store/screenshots/06-oscuro.jpg
6e0e7c3bd55d680d7ac46dbb7c9f708d343ee808474bdf78b3d857d91697b3fa  marketing/play-store/screenshots/07-ajustes.jpg

## Puerta 10 verificada localmente
- Reconstrucción de la rama main exacta del Store para build: hash Git de 612 archivos no-Lumaplexa necesarios de web, contratos, assets y wrappers contrastados contra el árbol remoto; las demás nueve entradas del catálogo son idénticas. `node scripts/build-hosting.mjs --test --install-if-missing` terminó correctamente: 8 compilaciones (marketplace + 7 apps, sin restauración de caché), 223 pruebas verdes (12 marketplace, 7 Moneda, 19 Ciclenza, 31 Lumaplexa, 104 Repnexo, 24 Rodavium, 9 Sumivox y 17 Voltrazo), 10 páginas HTML estáticas de privacidad, 7 rutas SPA y cabeceras Cloudflare verificadas.
- Servidor local del resultado (no dev server): 76 comprobaciones Chromium acerca del catálogo + editor en 390/1440 claro y oscuro, 10 políticas HTTP 200, 7 demos HTTP 200 y 7 capturas HTTP de bytes idénticos. Repetición del flujo focalizado disponible con `STORE_URL=http://127.0.0.1:4173/ CHROMIUM_EXECUTABLE_PATH=... node scripts/store-e2e.mjs` (servidor de hosting desde raíz: `node scripts/serve-hosting.mjs --no-build`).
- Las 11 puertas locales quedan sin bloqueo; CI exacta y AOSP API35 obligatorios antes de merge, y comprobación del despliegue real después. No confundir build local con publicación.
- Revisión visual independiente final: comparativa con tres productos existentes, vista de 1440 y 390 oscuro y 320 legible; se verificó además la última fila del panel en 320×568 mediante toque/click efectivo del anclaje inferior, valor real 520 px y restauración del valor previo. Sin bloqueador visual. Smoke focalizado reproducible: 59 comprobaciones verdes.

# Validación 1.2.0 fotografía por capas — 28/12/2026

Base exacta main `bf5e3609a0385eff1a03f4f278b0ea977c22a55e` (versión 1.1 ya desplegada). Se leyeron/reconciliaron AGENTS.md, README.md, docs/FACTORY.md, docs/CLOUDFLARE.md, docs/OPPORTUNITIES.md, los ocho contratos rules/README y 01–07 y los seis rules/subagentes/README y 01–05 de esa revisión (19 documentos coincidentes por contenido). Sin alteración de reglas, CI, infraestructura, privacidad, identificadores ni dependencias. Se separa alcance vigente (PRODUCT.md) del roadmap: no paridad completa con Snapseed.

## Puertas, evidencia ejecutada y pendiente de CI
1. Contratos: 19 documentos verificados en base vigente.
2. Mercado: 4 competidores de 1.0 y 3 referentes de 1.1; ficha y guías oficiales Snapseed actualizadas en 1.2, alcance y brechas documentados. Stacks no son capas espaciales.
3. Ecosistema/licencia: Angular/Atralume/Capacitor/Dexie existentes, Canvas2D y PointerEvents; ninguna dependencia nueva. Lockfile solo versión raíz. Recursos geométricos originales y fotografía real CC0 del Huila con SHA-1 de origen verificado y ficha LICENCIAS.md, sin datos de usuario.
4. UX/UI: Home prioriza foto; cuatro acciones de barra inferior, herramienta contextual con compare y aplicar/cancelar, sliders estilizados y pestañas; transformaciones originales y capas preservadas. Lienzo y paneles adaptativos; herramientas de fotografía se abren en dos toques. No se afirma tiempo humano o fps físico medido. Revisión independiente del diseño por el orquestador sin veto.
5. Arquitectura: receta de foto pura por raster, validación estricta, esquema v2 con migración determinística v1; alpha exacta, original neutral intacto, historial congelado y snapshot por Apply, caché de vista 4 MP con entrada ≤1 MP, exportación ≤20 MP, sin nuevos blobs si no se importa una imagen. Vista/miniatura/exportación comparten procesamiento; mezcla y recorte se conservan.
6. Nativo: Capacitor y permisos mínimos; se añadió cancelar foto con Android Back antes de navegar, háptica en Aplicar, foco/teclado, safe area, estado persistente. Test instrumental incluye selección de brillo con toque, Back cancela y reapertura; ejecución AOSP exacta requerida en CI. Teléfono físico, selector nativo, compartir y fps reales pendientes.
7. Movimiento: vista y comparación inmediatas, orientación de gestos y pinch sin descartar receta; reducción de movimiento heredada; estados y feedback existentes. No se declara 60 fps sin medición física.
8. Pruebas: local `npm ci --offline`, `npm run typecheck`, 40 unitarias verdes (nueve pruebas nuevas de foto/migración/recorte/fusión), NG build (bundle inicial aproximado 793 kB, editor lazy ~110 kB). Chromium real ejecutó gesto horizontal y vertical, pinch, compare por mantener, aplicar/cancelar, undo/redo y persistencia tras reload, estilos, curvas, recorte reversible; CTA Aplicar visible en 320 px. Las regresiones de precisión/transformación/CRUD/12 MP, respaldo v1 real migrado, JPEG/PNG, rutas, tema claro/oscuro (320/390/768/1024/1440) pasan, 0 errores de consola y 0 peticiones externas. 
   Caso del propietario: foto base opaca [52,86,172,255]; PNG con borde alfa radial, gira/resize con mouse/touch, cierra/reabre proyecto y vuelve a editarlo. Al ocultar base/texto/forma, export PNG **800×600**, alfa mínimo 0, máximo 166 (opacidad 65%), **167 niveles distintos** de alfa más JPEG matte aislado contrastado. No sustituido por captura promocional.
9. Build Android independiente: `npx cap sync android` y `bash gradlew --offline --no-daemon --max-workers=2 assembleDebug assembleDebugAndroidTest` verde (3m42s) para iteración local previa al último refinamiento UI/test nativo. APK debug v1.2.0/code3, SDK37/min26, hash d4a0aad22617d01c84b7a56859d3d9332fc24771fca567eedeefe7238582a67a, AAPT solo VIBRATE y receiver interno; sin INTERNET ni almacenamiento amplio. Se requiere rebuild final y test instrumental en CI exacto, no se publica APK.
10. Seguridad/catálogo: sin cambio de lockfile salvo versión, mismas 12 alertas transitivas auditadas en 1.1 (0 critical; no se alega cero vulnerabilidades, sin cambio de exposición de runtime); política permanente intacta, capturas 8× WebP y JPEG reales 1170×2079 con comprobación por hash. La compilación Store completa y evaluación de rutas se registran al terminar la verificación local; CI exacta pendiente.
11. Scorecard crítico local provisional, no autorización de merge.

| Dimensión | Puntos | Evidencia |
|---|---:|---|
| Profundidad | 8 | Ajustes sustanciales y composición irremplazable; faltan máscara/perspectiva/RAW/LUT/batch. |
| Fricción | 9 | Foto primaria, herramientas en 2 toques; aplicación reversible. |
| Sensación nativa | 8 | Contexto, gestos, slider, tocar y Back; AOSP final obligatorio. |
| Identidad / oscuro | 9 | Capturas auténticas, una foto real, identidad distinta, revisión sin veto. |
| Motion | 8 | Preview/compare, pinch, reducción de movimiento; no fps físicos. |
| Valor visual | 9 | Miniaturas de foto, curva interactiva y edición selectiva, alfa suave y capas. |
| Arquitectura | 9 | Motor y validaciones puras, cache acotada, migración y separación. |
| Persistencia/Offline | 9 | Pruebas reales, 12 MP, respaldo antiguo, receta por capa y transparencia. |
| Seguridad/licencias | 9 | Sin red/ads, licencias verificadas, permiso mínimo, alertas transitivas conocidas. |
| QA/Android/Play | 9 | Suite web extensa, APK/test compilados previamente, capturas reales. CI exacta necesaria. |
| Total | **87/100** | Todas ≥7; preparación no es aprobación de merge ni publicación. |

e1ad8dbf387d4b47d3a033eea25292d9819e3dce0a1bcc958f59f91da9410ff4  marketing/screenshots/01-proyectos.webp
b5164ef3e26367c8bfa6d745a8151ad70d622da4af270605e563d18441ca9a7a  marketing/screenshots/02-editor.webp
40fdcffa2df4ad4e9426cb0a140a7275d7c3e369179a9bcef7a87839e13dabd0  marketing/screenshots/03-capas.webp
1c0ec7cab380728cf868dc8aa1bf310ea66790a36612a7dd1058658a6865ec87  marketing/screenshots/04-inspector.webp
657873fc653481cf9593a3512017e4c49b03fc2df4fd05f70c9b188aa218d715  marketing/screenshots/05-exportar.webp
79b63ead2070322a7031cf007acbb6754ead2fcc0b477362e290f5bc746a6695  marketing/screenshots/06-oscuro.webp
2cc7a3dfb6352627f7d301e3cc54c179f26b1027694f7e8a351b3165af1c8785  marketing/screenshots/07-ajustes.webp
1d0acf669853df7bfa24a7ca67d099f758235b1b731c281278a5d5e41d98666a  marketing/screenshots/08-estilos.webp
997bf4c751bc42366ad246edaa55804f6b77b63522441af0bad70636ddfa51a3  marketing/play-store/screenshots/01-proyectos.jpg
14ed239593f0f13bf417597924378f6ea4372dc47aac159b90bf39899ef6ed92  marketing/play-store/screenshots/02-editor.jpg
657c66752feab6dd455078e4185705a25c7bf82f7d6117fc3be31f4c2fc72d57  marketing/play-store/screenshots/03-capas.jpg
c4fc8fcaabd15eaab7740e73fbe720694f52ff60ca81b3d2512412ad0ffad606  marketing/play-store/screenshots/04-inspector.jpg
1bad3f32a310e9098956aa713d2e622b2892d0665ea5035e2d5e4bc492e15864  marketing/play-store/screenshots/05-exportar.jpg
eb2392ecf838a772cee0d128c949afc37ab9f9634832a8b1914908549347ec35  marketing/play-store/screenshots/06-oscuro.jpg
69b7cee3b871f36a678ba05de6481b2bf69be21b51862f9acd8d5f6b904a78e2  marketing/play-store/screenshots/07-ajustes.jpg
6bad527c717ee17f7ad16d13658beb2b70e377239af3ee9b19eb75705a0cbe7a  marketing/play-store/screenshots/08-estilos.jpg

## Puerta Store local completada
- 6 tests del orquestador Cloudflare/caché verdes; `node scripts/build-hosting.mjs --test --skip-install` ejecutado en staging del árbol exacto con dependencias reproducibles (7 apps locales, 3 externas, 2 builds nuevos y 6 cachés reconciliadas), 10 políticas estáticas y config Pages verificada. Sin modificar apps ajenas.
- `node scripts/store-e2e.mjs` contra formato Store servido localmente: **64 comprobaciones**, detalle de catálogo, foto/editor real, nueva herramienta de luz y color, modo claro/oscuro y escritorio/móvil, enlaces de preview/privacidad, ocho capturas exactas byte por byte, sin APK público ni peticiones externas. App web 792,76 kB inicial / 147,72 kB estimados, editor lazy 111,48 kB.
- Esta evidencia local permite abrir el PR para CI; merge/despliegue requieren CI verde exacta (Store y Android AOSP BundledAppTest) y autorización explícita del propietario. Sin merge automático.

## PhotoLayra 1.3 · independencia y herramientas (28-dic-2026)
Migración del producto anterior exacto main 439c2b92a3d2a8a6da4260bd66b1e6a2b7797837 (145 archivos comparados por Git SHA). Nuevo repo público solicitado por el propietario: OsmanJimenez/PhotoLayra; nombre visible PhotoLayra. Sin migrar datos privados, claves, secretos, historia privada ni otras apps. Se preserva `dev.osmanjimenez.lumaplexa`, DB `lumaplexa-local-v1`, formato `lumaplexa-backup` y esquema v2.

### Evidencia 1.3
- Tool palette tres columnas, 11 acciones alcanzables, 6 foto + 5 composición; objetivos >=48 px, prueba real Chromium 320×568 y 390×844 (sin overflow). Nombre de capa y estado, iconos propios, seleccionar Herramientas/editar/aplicar/cancelar/volver; swipe vertical/horizontal, pinch y compare se mantienen. Balance de blancos independiente con cambio de píxeles real. Giro/volteo contextual por layer, queda cancelado mediante Cancelar y persiste giro −90°+volteo vertical tras aplicar y recargar; el resto de capas no cambia.
- 40 unitarias sin cambios de motor/esquema; typecheck/build correctos; suite Chromium real y 10 combinaciones responsive claro/oscuro, 0 errores consola y 0 llamadas externas; foto opaca/PNG de alfa suave tras cerrar/reabrir: 800×600, mínimo 0, máximo 166, 167 niveles; v1 backup migrado y PNG 12 MP. Capturas CC0 reales claras/oscuras y gráfica PhotoLayra, no generadas como mockup.
- Nuevo workflow público separa Web/Pages (PR y push main, deploy solo main) y Android QA en PR/dispatch flag. `publish_apk` booleano false por defecto, job pública beta exclusivamente manual en main tras QA exacta, tag version/commit, APK debug efímero, checksums y manifiesto; verificación de descargas HTTPS. No secretos añadidos, cero publicación automática de APK; sin Play Store. AOSP obligatorio, teléfono físico sigue pendiente. 
- Scorecard local provisional **88/100**: profundidad 8, fricción 9, sensación nativa 9, identidad 9, motion 8, valor visual 9, arquitectura 9, persistencia 9, seguridad/licencias 9, QA/Android/Play 9. CI remota exacta y aprobación explícita pendientes; no declarar release ni paridad completa. 
fdcc6271979c6419fc7dc6e4fd927dfca4e535d8aca9421e2aa7f6adaf49ed2a  marketing/screenshots/01-proyectos.webp
b5164ef3e26367c8bfa6d745a8151ad70d622da4af270605e563d18441ca9a7a  marketing/screenshots/02-editor.webp
40fdcffa2df4ad4e9426cb0a140a7275d7c3e369179a9bcef7a87839e13dabd0  marketing/screenshots/03-capas.webp
ef2db2f6165d77072ef97f8904407b062f64f8bcaba3a0d3d8580f9bbf9189ec  marketing/screenshots/04-inspector.webp
657873fc653481cf9593a3512017e4c49b03fc2df4fd05f70c9b188aa218d715  marketing/screenshots/05-exportar.webp
49b4f7244e01fe2fc4e258d03e449b5f8b9ca2344fb5a8d695a293ffd8d8e4fc  marketing/screenshots/06-oscuro.webp
890f7493165e8ae446a033d21042772d2f5d34b2c2f41522d7ab3fa6da4eb4d9  marketing/screenshots/07-ajustes.webp
1d0acf669853df7bfa24a7ca67d099f758235b1b731c281278a5d5e41d98666a  marketing/screenshots/08-estilos.webp
86d3354b051fe8e435d5d0cd8d6155043b978d55e4ec7286820def57b831fc0a  marketing/play-store/screenshots/01-proyectos.jpg
14ed239593f0f13bf417597924378f6ea4372dc47aac159b90bf39899ef6ed92  marketing/play-store/screenshots/02-editor.jpg
657c66752feab6dd455078e4185705a25c7bf82f7d6117fc3be31f4c2fc72d57  marketing/play-store/screenshots/03-capas.jpg
7765e0da0af1883dc6aa424f9c0ddb0c5f5c11c7f87da33b347006474ef60cd2  marketing/play-store/screenshots/04-inspector.jpg
1bad3f32a310e9098956aa713d2e622b2892d0665ea5035e2d5e4bc492e15864  marketing/play-store/screenshots/05-exportar.jpg
f2ed4137654bf30eda4c4207dcf5d381affa390aa10c358c4d4db034fb082092  marketing/play-store/screenshots/06-oscuro.jpg
56816b92456f2c08ab856de3c4977036cfb162e03893f0b66d55a1572d9b1d96  marketing/play-store/screenshots/07-ajustes.jpg
6bad527c717ee17f7ad16d13658beb2b70e377239af3ee9b19eb75705a0cbe7a  marketing/play-store/screenshots/08-estilos.jpg
4b39e6fcd832a65ede10f67310adb35aacc732f7fbf6b3aadced9c29378f3261  marketing/play-store/feature-graphic.png

### Actualización 1.2 → PhotoLayra 1.3 probada en origen histórico
Se extrajo el artefacto CI **real de 1.2** (Store workflow 52347334295, commit 439c2b92…) y se sirvió en el mismo origen/ruta `/apps/lumaplexa/`; se creó una foto de prueba, exposición 25 y canal alfa 128. Sin borrar storage, se sustituyó el bundle por candidato espejo 1.3. La misma URL del editor abrió PhotoLayra con la misma DB, layer y valor 25; export PNG 256×256 conservó alfa 128 y pixel [96,129,197,128]. 0 errores/llamadas externas. Script reproducible `scripts/rebrand-e2e.mjs` acepta carpetas del bundle legado y candidato.
- Build web `/PhotoLayra/` y espejo `/apps/lumaplexa/` exitosos mediante `scripts/build-web-targets.sh`; ZIP espejo versión 1.3.0, ruta, base de datos e id técnico explícitos, checksum SHA-256. Candidate local no es release publicada.
- Sintaxis de scripts bash verificada; publicación sin flag rechazada antes de llamadas a release. CI remoto debe comprobar workflow y AOSP final. Settings Pages requiere activar fuente Actions una sola vez; se verifica después de aprobación/merge. Sin APK público hasta flag explícito y release real con descarga/huella verificada.

### Trigger Android alternativo (revisión posterior)
La rama `build/android` ejecuta build y QA privada, sin firma owner ni publicación; push normal a main solo web. Para publicar APK beta owner se requiere `workflow_dispatch.publish_apk=true` explícito desde main exacto, validación de certificado y AOSP sobre APK firmadas. No deploy Pages en rama build ni publicación en PR. La prueba de rechazo sin flag o desde cualquier push ocurre antes de `gh`.

### Candidato 1.5.0 — WebP (29 de diciembre de 2026)
Base de desarrollo: `0efaf46c27d0c91465be98b0114d24b22f77acae` (1.4.0), repo independiente. Versiones 1.5.0/code6 sincronizadas en package, lock, app-factory y Gradle. No cambia appId, DB, esquema, historial, formatos de respaldo, permisos ni OTA. No APK público ni modificación de catálogo: el espejo/anuncio de update siguen ligados a una release compatible verificada.

**Evidencia ejecutada localmente, no simulada:** Node 24.24/npm 11.21, instalación exacta 399 paquetes, typecheck y 72/72 pruebas unitarias completas aprobadas, incluidas regresiones de dominio, fotos, raster, OTA y contratos owner. El proyecto independiente compila con 1 worker (bundle inicial 801.27 kB, transferencia 150.02 kB, editor lazy 119.73 kB); `cap sync android` verde (App, Filesystem, Haptics, Share). Builds de Pages y espejo correctos, manifiesto local de prueba 1.5.0 con base /apps/lumaplexa/, esquema 2 y database estable, ZIP 270139 bytes SHA256 `2b584d0e3c4d6ec4f045d6495bd551f4b6469105508cb785a8402998e15d4dbd` (sin commit de release; no publicado).

**Chromium real** 158.0.8127.0, binario de QA alternativo fijado externamente a @sparticuz/chromium 158.0.1 MIT (CDN oficial de Playwright inaccesible HTTP403 en este ambiente; ninguna dependencia del producto añadida). `node src/app/features/editor/editor-smoke.mjs` y `node scripts/e2e.mjs` verdes sobre el bundle 1.5.0. Las 11 herramientas, gestos/precisión, Undo/Redo, estilos, capas, ajuste fotográfico, giro, crop, backups v1/v2, guardado/recarga, PNG 12MP y JPEG matte pasan. WebP real RIFF/WEBP, sufijo .webp, quality 80, 2000×1500 a 50%; alfa de borde 127 exactamente igual a PNG remuestreado, opaco 255. En composición aislada de alfa suave 800×600, el plano de alfa completo de 480.000 píxeles es idéntico entre WebP y PNG (min0, max166, 167 niveles, SHA256 `e51a4a9114057ee3931afc45d17e0b4e4b99e5fde8f3b10faaa6032aef319f15`). No se promete RGB sin pérdida. Se verificaron 320/390/768/1024/1440 claro/oscuro, formato/tamaño de controles y CTA visible, 0 errores de consola y 0 requests externos. Se corrigieron dos selectores de prueba JPEG obsoletos por el nuevo texto y la prueba de alfa remuestreado compara PNG de igual escala en vez de asumir la posición de un píxel del original.

**Activos:** 05-exportar actualizado con captura auténtica a 390×693 CSS/3× (1170×2079), fixture local original. Revisión visual de 390 claro/oscuro y 320 claro confirma tres opciones legibles, pie fijo y campo de calidad. Las restantes siete capturas previas no cambian de interfaz. Nuevos hashes:
- `66a9dd5a9d55239133f0073264c5ed3c44210bb6e1fbdbd61c2845b029ff34f8` marketing/screenshots/05-exportar.webp
- `c8283d56268ed785f42e31b9ed84219069dbc75d7a201aaa50d277b1b2ffdb65` marketing/play-store/screenshots/05-exportar.jpg

**Puertas y QA:** contratos Store/AGENTS, benchmark incremental y fuentes oficiales, ecosistema sin nuevos paquetes, diseño móvil propio, arquitectura y datos intactos, motion y temas preservados, pruebas completas web, portabilidad mediante instalación/clon independiente, assets y privacidad exactos. Pendientes exclusivamente de CI de la PR: APK debug, prueba instrumentada real de guardado WebP MediaStore 64×64 y alfa suave128, lista MIME permitida, fixture owner/AOSP y OTA real, y CI exacta web en runner. La variante ordinaria sigue offline, la OTA no se activa; no se añaden permisos ni trackers. No ejecutar publicación owner ni APK release. Dispositivo físico sigue pendiente. Scorecard provisional 88/100 (producto8, fricción9, nativo9, identidad9, motion8, valor visual9, arquitectura9, persistencia9, seguridad9, QA9), condicionado al resultado de todas las puertas remotas y revisión final; no declarar aprobado ni fusionar si CI/AOSP/OTA falla.

CI 1.5.0: the exact Android build produced code 6, but isolated signing rejected an outdated fixed registry (code 5). Synchronize PhotoLayra's registry, disposable code-6 OTA fixtures and instrumentation version assertions. Preserve legacy code-5 publication validation and all exact certificate, payload, AOSP, tamper and rollback gates; do not activate or publish OTA or an owner APK on this PR. The new head must pass all CI jobs before deployment.

AOSP run 52535100183: web and actual signed OTA activation/rollback passed individually; both Android variants failed subsequent WebP tap because the successful PNG snackbar was above the modal footer. Fix the product layout: status is now inline in the dialog, retaining dismiss/undo and announcement, with no global overlay over the active dialog. Browser regression verifies a visible status and immediate next export action. Keep mandatory native trusted-tap test unchanged.
Local after layout correction: typecheck, 73/73 unit tests, Angular build, Chromium 158 full editor and persistence E2E green; export notice remains visible while next WebP CTA passes a real hit-test and PNG/WebP alpha matches. Visual review at 320×568 light, 390×693 light and 390×844 dark verifies the status in flow and footer fully visible; web responsive 320–1440 both themes. Physical device still pending; Android AOSP rerun required on the next exact head.
