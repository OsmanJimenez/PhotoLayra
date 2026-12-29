# PhotoLayra · Producto, mercado y alcance

26 de diciembre de 2026. Problema concreto del propietario: superponer un PNG con transparencia sobre una foto, ajustar tamaño/posición y exportar sin perder alfa ni marca de agua. El objetivo es un editor especializado en composición, no otra suite generalista de retoque. Personas que preparan recursos visuales, publicaciones, collages y marcas propias sin conexión. No copia Snapseed ni solicita cuentas.

## Benchmark real

Consulta cualitativa el 26 de diciembre de 2026; reseñas públicas, varias históricas, no se afirma que describan defectos vigentes. Las puntuaciones y descargas son snapshots de la ficha, no volumen de búsqueda ni entrevistas.

| Competidor | Capacidades destacadas | Oportunidad observada |
|---|---|---|
| [PhotoLayers](https://play.google.com/store/apps/details?id=com.handycloset.android.photolayers&hl=en_US) | 4,7 / 185K reseñas visibles, 10M+ descargas; superposición de hasta 11 imágenes y recorte manual. | 28-dic-2018 se solicitó texto; 15-dic-2020 se valoraron recortes reutilizables. Prioridad: capas propias reutilizables y texto ligero. |
| [Multi Layer](https://play.google.com/store/apps/details?id=com.wandapps.multilayerphoto&hl=en-US) | 3,9 / 5,41K reseñas; ordenar, duplicar, bloquear, opacidad, transformaciones, proyectos y PNG alfa. Funciones premium según ficha. | 3-nov-2018 queja por PNG a baja resolución; 1-sep-2026 crítica a créditos de AI en versión pagada. Prioridad: resolución explícita, sin IA ni cuotas encubiertas. |
| [Superimpose Pictures](https://play.google.com/store/apps/details?id=com.psma.superimpose&hl=en) | 4,4 / 28,8K; mezcla, texto, overlays, recorte/marcos. | 18-jun-2022 reseña explícitamente de 1 estrella criticó anuncios a pantalla completa; 25-nov-2019 incomodidad por logo exportado y 25-jul-2020 solicitó Undo/capas/resolución. |
| [Superimpose](https://play.google.com/store/apps/details?id=com.superimposeapp.superimposeapp&hl=en) | 3,9 / 2,82K; fondo y primer plano, máscara y transformaciones. | Reseñas 2019 sobre paridad iOS/Android y capa negra; no se atribuye problema actual. |

La competencia es amplia; descargas verificables y experiencia concreta aportan señal cualitativa, no validación comercial ni estimación de ingresos. Nombre original Lumaplexa (9 caracteres), búsqueda exacta web y Play Store sin colisión evidente; no equivale a registro o estudio jurídico de marca.

## Paridad y límites

- Galería de proyectos locales: importar foto, canvas personalizado o preset, importar copia editable, buscar, paginar, renombrar, duplicar, borrar y deshacer. 
- Lienzo transparente o color sólido, cambio de dimensiones sin destruir capas; muestra dimensiones originales. PNG/JPEG/WebP válidos, hasta 12 capas (raster, texto y rectángulo/elipse) y transformaciones no destructivas: mover, escalar, rotar, flip, opacidad, orden, bloqueo, visibilidad, duplicar, eliminar. Drag, resize proporcional, zoom/pan de vista independiente, ajuste magnético y controles precisos accesibles. 
- Exportación PNG alfa real, JPEG con matte explícito cuando el fondo es transparente; 50%, original y 200% cuando permitido, dimensiones custom y calidad JPEG. Copia editable portable JSON v1 incluye assets. Sin marca de agua, cuentas, anuncios activos, redes, IA, filtros fotográficos avanzados, máscaras complejas ni generación de imágenes. 
- Carga desde selector local, importación validada; 16 MiB/imagen, 24 MP de input, 48 MP de imágenes decodificadas totales y 20 MP de lienzo/export (hasta 8192 px por lado). Una foto normal 4000×3000 se conserva sin redimensionado silencioso. El historial conserva imágenes para Undo hasta cerrar proyecto; si la memoria se ocupa, guardar/cerrar/reabrir para liberarlas. No prometer manejo de todas las fotos de 50 MP.
- Diferenciación: control explícito y reversible del alfa/resolución, experiencia web/Android local con proyectos reutilizables, sin monetización invasiva. La acción recurrente (añadir capa o exportar preset) es accesible en pocos toques; no se mide tiempo humano en el selector ni se afirma 5s si la decodificación de una imagen grande depende del dispositivo. 
- Monetización futura desacoplada no-op, sin ID ni tracking. Antes de activarla, revisión y aprobación independiente.

## Decisiones de ecosistema

- [miniPaint](https://github.com/viliusle/miniPaint) MIT: escena y capas no destructivas/Undo, no copiar UI compleja ni assets.
- [ImageToolbox](https://github.com/T8RIN/ImageToolbox) Apache-2.0: imagen local y experiencia móvil. No adoptar Kotlin/GPU ni recursos del proyecto.
- [Konva](https://github.com/konvajs/konva) MIT; [Fabric](https://github.com/fabricjs/fabric.js) MIT: alternativas para gestos y escena; se elige Canvas2D nativo con geometría pura y PointerEvents, sin motor añadido, porque alcance no necesita una escena 3D ni filtros pesados. 
- Angular 22.3.4 y Atralume 0.2.5 MIT, Capacitor 9.2.1 y App/Haptics/Filesystem/Share MIT, Dexie 4.4.7 Apache-2.0. No fuentes remotas. El selector Android se apoya en el sistema de archivos ([Photo Picker](https://developer.android.com/training/data-storage/shared/photopicker), [SAF](https://developer.android.com/training/data-storage/shared/documents-files)); la exportación Android comparte una copia temporal de caché a un destino elegido, no afirma guardar sin acción del usuario. Web descarga local. 
- Ver TESTING.md para peso real, auditoría y evidencia de 12MP/gestos/backup. 


## 28 de diciembre de 2026 · Evolución 1.1: composición de precisión

La versión 1.0 ya resuelve composición por capas, movimiento, escala proporcional, X/Y y rotación numéricos, guías magnéticas, Undo/Redo, alfa y exportación local. La brecha concreta auditada fue la falta de seis anclajes exactos al lienzo y giro libre por mango (solo centrar, giro fijo de 90° y cálculo manual). Es costoso aproximar un logo, texto o foto rotada. No reimplementar el flujo ni convertirlo en suite genérica.

### Benchmark complementario
Investigación cualitativa 28-dic-2026; categorías de descargas observadas en Play, no instalaciones activas ni ingresos. Reseñas individuales no prueban fallos vigentes de toda la app.

| Referente | Capacidad | Evidencia de fricción observada |
|---|---|---|
| [Snapseed](https://play.google.com/store/apps/details?hl=en_US&id=com.niksoftware.snapseed) (100M+) | Edición no destructiva, recorte, giro y herramientas contextuales | A Google user, 28-jul-2026, 1/5: le resultó más difícil navegación y recorte tras un rediseño. |
| [Canva](https://play.google.com/store/apps/details?hl=en_US&id=com.canva.editor) (500M+) | [Alineación](https://www.canva.com/help/layer-group-align/), [giro](https://www.canva.com/help/flip-and-rotate/) y [coordenadas](https://www.canva.com/en_au/help/moving-elements/) | Battle Rabbit, 17-dic-2024, 3/5: problemas de desplazamiento y navegación en proyectos; verona Athanassious, 2-mar-2026, 1/5: reportó imágenes borrosas aun probando escalado. |
| [Picsart](https://play.google.com/store/apps/details?hl=en_US&id=com.picsart.studio) (1B+) | Capas, composición y herramientas de imagen | Jesse Lopez, 30-abr-2026, 3/5: exceso de IA y dificultad para localizar recursos habituales; Beli J, 1-sep-2026, 1/5: funciones previas fuera del alcance gratuito. |

Los referentes específicos Multi Layer y PhotoLayers anteriores respaldan el caso especializado. Aprendizaje: mantener precisión y controles accesibles, sin pérdida de resolución ni gestos ambiguos; no esconder operaciones comunes ni exigir créditos, cuentas o IA.

### OSS y decisión
[Konva (MIT)](https://github.com/konvajs/konva/blob/master/LICENSE), [mango de giro](https://konvajs.org/docs/select_and_transform/Rotate_Mode.html), [snap angular](https://konvajs.org/docs/select_and_transform/Rotation_Snaps.html); [Fabric.js (MIT)](https://github.com/fabricjs/fabric.js/blob/master/LICENSE), [controles](https://fabricjs.com/docs/core-concepts/) y [snap/bloqueo](https://fabricjs.com/api/interfaces/fabricobjectprops/); [miniPaint](https://github.com/viliusle/miniPaint/blob/master/README.md) MIT para su código, con licencias separadas de modelos IA. Sirven como precedentes conceptuales de transformación e historial; **no incorporar ni copiar código, UI, imagen, IA ni nuevas dependencias**. Se conserva Canvas2D, PointerEvents, dominio puro, Atralume y persistencia existente.

### Aceptación 1.1
- Seis anclajes al rectángulo del lienzo: izquierda, centro H, derecha, superior, centro V e inferior. El límite es el marco rotado de la capa, independientemente de alfa, glifo o flip. No altera tamaño, ángulo, volteo, opacidad, orden ni otras capas. Una pulsación aplica edición; bloqueo/no selección evitan editar. El control es contextual, no ocupa espacio persistente del lienzo.
- Mango táctil de giro visible, centro fijo, ángulo continuo normalizado y snap a múltiplos de 15° dentro de 3° cuando están activadas guías. No confundir mango con esquina, pan o pinch. Control numérico y teclado conservados. Una entrada de Undo por gesto; cancelar restaura estado inicial.
- Sin cambio de modelo, esquema o formato JSON v1. Respeto de persistencia, export PNG/JPEG y alfa/dimensiones originales; prueba de las 6 posiciones, capa normal/rotada/volteada, zoom, giro libre, ajuste angular, cancelar, Undo/Redo, persistencia y regresión del resize/pinch/arrastre. No se afirma rendimiento físico no medido.
- Roadmap posterior (no incluido): ajustes no destructivos de exposición, contraste y saturación por capa raster, previa validación de receta idéntica en lienzo, miniaturas, respaldo y exportación; entonces se requerirían migraciones versionadas, pruebas alfa/memoria y manejo de errores. Luego evaluar recorte de fuente/máscaras. Mantener enfoque local, privacidad, resolución explícita y cero servicios.

## 28 de diciembre de 2026 · Evolución 1.2: fotografía + composición

Cambio de producto solicitado por el propietario: acercar la experiencia móvil a un editor fotográfico de referencia sin perder capas espaciales (diferenciación). Investigación oficial del 28-dic-2026:
- [Ficha oficial Snapseed](https://play.google.com/store/apps/details?gl=us&id=com.niksoftware.snapseed) (actualización observada 16-dic-2026): más de 30 herramientas; ajustes globales y selectivos, curvas, detalle, recorte, perspectiva, RAW, filtros, máscaras, presets/LUT y modos de edición recientes. La ficha es evidencia de capacidades publicitadas, no prueba en dispositivo.
- [Ajustar imagen](https://support.google.com/snapseed/answer/6157802): desplazamiento vertical para cambiar parámetro, horizontal para intensidad; brillo, contraste, saturación, ambiente, sombras, luces y calidez. [Gestos/compare](https://support.google.com/snapseed/answer/6155517?hl=es), [Stacks](https://support.google.com/snapseed/answer/6155543) y [herramientas](https://support.google.com/snapseed/answer/6183571). Stacks son historial/recetas de edición, **no equivalen** a una escena con capas espaciales de Lumaplexa.
- [Recorte](https://support.google.com/snapseed/answer/3112888), [Perspectiva](https://support.google.com/snapseed/answer/6157686), [Pincel](https://support.google.com/snapseed/answer/6157715), [Selectivo](https://support.google.com/snapseed/answer/6157827), [Viñeta](https://support.google.com/snapseed/answer/6181707), [Desenfoque](https://support.google.com/snapseed/answer/6158242). Se retienen flujos útiles, no iconos, marca ni reproducción visual exacta.

| Herramienta / flujo | Implementación 1.2 | Brecha explícita |
|---|---|---|
| Abrir imagen, estilos, herramientas, exportar | Home foto prioritaria; barra inferior estable con Capas adicional; contexto sobre pantalla, aplicar/cancelar | Sin cámara ni batch. |
| Luz y color | 9 ajustes reales: exposición, brillo, contraste, saturación, sombras, luces, calidez, matiz, ambiente; gesto horizontal/vertical y slider | No HSL por canal, Color Grade, histograma ni Dehaze dedicado. |
| Detalle | Estructura local y nitidez, luminancia por vecindario alfa-aware | No equivalencia exacta de algoritmo a Snapseed. |
| Curvas | Curva tonal RGB global de 3 puntos interiores, monotónica y visual | No curvas independientes R/G/B/luminancia ni puntos libres. |
| Viñeta | Intensidad positiva/negativa y radio con transición radial | No centro independiente de viñeta todavía. |
| Selectivo | Una zona de luz localizada suave por capa, centro X/Y/radio y cantidad ajustables, sin borrar píxeles | No punto U-Point por color, pincel de múltiples trazos, máscara de sujetos/fondo ni IA. |
| Estilos | 6 recetas y miniatura realizada sobre imagen real; original, luz suave, película, monocromo, frío, mate | No todos los filtros de catálogo, RAW, LUT/XMP o paquetes importables. |
| Recorte, giro | Recorte no destructivo de lienzo cuatro bordes y proporciones, giro libre/90° y flips existentes | No perspectiva proyectiva ni expansión/relleno inteligente. |
| Capas espaciales | Hasta 12, raster/texto/forma; visibilidad/bloqueo/orden, posición/tamaño/giro/opacidad, 7 modos de fusión raster (normal incluido), alfa real | No máscara libre por capa ni grupos aún. |
| Comparación e historia | Mantener botón para comparar con estado previo a esta herramienta, confirmar una sola revisión, cancelar sin guardar, Undo/Redo | No editor de secuencia reordenable de efectos; receta global por capa. |
| Exportar | PNG alfa, JPEG matte, calidad/resolución y copia editable JSON v2; importación determinística de v1 | v2 no retrocompatible con 1.1, copia v1 sí importa en 1.2; formatos RAW/WebP de exportación pendientes. |

Fases siguientes priorizadas: (1) máscara de pincel no destructiva y selectividad cromática con múltiples zonas, curvas por canal y HSL; (2) perspectiva homográfica y corrección óptica, reparación/clonado, desenfoque y grano, viñeta con centro; (3) RAW/gestión de color, LUT y batch con evaluación de rendimiento/licencias y sin servidores. No se afirma paridad completa: las herramientas de terceros solo sirven de referencia y esta fase tiene valor independiente probado. 

## 1.3 · PhotoLayra, nueva identidad nominal y menú de herramientas directo
El propietario eligió el nombre **PhotoLayra** el 28-dic-2026. Búsqueda preliminar exacta sin competidor obvio (no equivale a disponibilidad jurídica ni registro). El icono fotográfico de capas original no incluía texto y se conserva; portada/promoción actualizan el texto. La identidad técnica `dev.osmanjimenez.lumaplexa`, slug `lumaplexa`, URL `/apps/lumaplexa/`, IndexedDB `lumaplexa-local-v1` y formato de respaldo `lumaplexa-backup` se mantienen intencionalmente para que los proyectos y enlaces anteriores funcionen. No se crea una segunda app ni se promete alias no soportado por el orquestador. Manifest web identifica PhotoLayra en el mismo alcance; no se promete instalación ni offline PWA en navegador sin service worker.

Investigación de interacción: [Empezar herramientas (ayuda oficial)](https://support.google.com/snapseed/answer/6155517?hl=es), [Tune Image](https://support.google.com/snapseed/answer/6157802), [Rotate](https://support.google.com/snapseed/answer/6157702?hl=en). Se adopta un catálogo visual de tres columnas, iconos lineales propios y nombres claros en lugar de tarjetas descriptivas grandes. Dos grupos: Fotografía (Mejorar foto, Detalle, Curvas, Balance de blancos, Luz selectiva, Viñeta) y Composición y capas (Recortar, Girar capa, Transformar, Añadir capa, Lienzo). Estado de capa visible, opciones deshabilitadas coherentes con bloqueo/selección; estilos siguen separados. Tap abre contexto directamente, comparar/gestos y aplicación o cancelación regresan al editor. Balance de blancos separa calidez/matiz ya reales en receta; giro/volteos aplican al layer seleccionado y conservan otros layers; no se implementa perspectiva ni herramientas ficticias. No copia de marca, iconos o diseño pixel por pixel.

## 29 de diciembre de 2026 · Candidato 1.5: exportación WebP
El flujo de creación de recursos transparentes ya admite WebP como fuente, pero solo exportaba PNG/JPEG. Se añade una tercera opción con calidad configurable y alfa, sin confundir compresión con píxeles sin pérdida ni asegurar un tamaño menor en todos los casos. El mismo lienzo, dimensiones, recetas y modos de mezcla alimentan los tres formatos. El usuario puede elegir PNG para integridad de píxeles o JPEG para destino opaco; no se introduce conversión automática, cuota, servicio, dependencia ni cambio de esquema.
Fuentes oficiales: [HTML Canvas](https://html.spec.whatwg.org/multipage/canvas.html) (fallback PNG y calidad); [WebP y transparencia](https://developers.google.com/speed/webp/docs/compression), [contenedor RIFF](https://developers.google.com/speed/webp/docs/riff_container) y [formatos Android](https://developer.android.com/media/platform/supported-formats). No incorporar código ni activos de terceros. Se conserva el benchmark original y su paridad.
Aceptación: export WebP real, sufijo/MIME/cabecera coherentes; calidad 40–100% en UI, límites de dimensiones ya existentes, alfa comparado con PNG de igual escala, error recuperable si el encoder no está disponible. AOSP debe verificar guardado MediaStore, alfa suave, MIME y regresión de foto/PNG. No afirmar paridad completa de Snapseed ni publicación real.
