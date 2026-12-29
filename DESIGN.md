# PhotoLayra · Estudio compositivo

**Capas libres, imágenes propias.** Identidad distinta de las apps financieras: neutral marfil/charcoal, lienzo como protagonista, violeta iris para acciones y lavanda para selección. Iconos de trazo 1,8–2px originales; símbolo de tres planos y capa de imagen, original, sin logos ajenos. Icono Play 512×512 RGBA, adaptive icon monocromo y fondo iris, gráfico 1024×500 original.

| Token | Claro | Oscuro |
|---|---|---|
| Fondo | #F4F4F8 | #11131B |
| Mesa | #E4E5EC | #161923 |
| Superficie / elevada | #FFFFFF / #F0F0F5 | #1C202C / #292D3B |
| Texto / secundario | #1D2032 / #565D72 | #F3F4FA / #B6BED1 |
| Primario / sobre primario | #4B3BC4 / #FFFFFF | #B7AAFF / #1D154F |
| Línea | #D7DBE6 | #454C60 |
| Éxito | #176547 | #87DBB5 |
| Advertencia | #89500E | #FFCF87 |
| Peligro | #A32D47 | #FFABBB |

Fuentes del sistema, números tabulares; tokens de Atralume y tres atributos sincronizados. UI 14–16 y títulos 20; márgenes 8/12/16. Galería vacío único útil (importar foto, crear lienzo, importar respaldo como acciones distintas), luego biblioteca buscable con miniaturas reales. Editor full-screen con top 55px: Atrás, nombre/estado guardado real y Exportar. Barra compacta Undo/Redo/fit/zoom/vista/pan. Stage Canvas2D, modo edición y visualización limpia, transparencia checkerboard solamente en vista, nunca exportada. Mobile cuatro herramientas Añadir/Capas/Ajustar/Lienzo, sheets contextuales; escritorio capas e inspector al lado del lienzo, no teléfono flotante. 

Una pulsación abre añadir imagen/selector; al importar una superposición se centra, conserva aspecto y queda seleccionada. Drag y handles con geometría pura, pinch de vista no cambia datos, pointercancel restaura. Aspecto bloqueado por defecto, X/Y/ancho/alto/grados/opacidad/flip precisos y feedback de cambios. Capas top primero, selección, miniatura, acciones de orden/visibilidad/bloqueo/duplicación/Undo. El gestor de proyectos muestra "Guardado" solo tras transacción. Volver con un guardado fallido no sale ni sobrescribe datos.
 
Exportación en sheet dedicado formato y dimensiones, botón de acción fijo en pie; copia editable distinta de imagen final. Tamaños originales, preset 50%, 200% solo si permitido; JPEG exige salida opaca y matte cuando corresponde. Información de archivo incompatible o memoria explícita, sin cambios silenciosos. Ajustes tema, JPEG, privacidad/ayuda. Targets >=48dp en operaciones clave, no selects/alertas HTML crudos, foco, Escape/Atrás primero hoja y teclado. Microinteracciones 110–240ms transform/opacity y reduced-motion; sin mediciones físicas de frames. 

Capturas reales de proyecto y composición poblada con fixtures originales generados para prueba, capas, inspector, exportación, oscuro, ajustes. No usar fotos reales del titular ni mockups de funciones inexistentes.


## Evolución 1.1: precisión sin desplazar el lienzo
- El inspector muestra seis anclajes compactos 3×2, de 48 px, icono original y texto visible: izquierda, centro horizontal, derecha, arriba, centro vertical e inferior. El título explica que los bordes rotados delimitan la capa. El usuario no calcula coordenadas; el botón aplica una sola edición y feedback háptico. El grupo no existe sin selección o con capa bloqueada.
- El marco existente conserva sus esquinas cuadradas de escala y añade un mango circular con flecha, separado 34 px del borde en pantalla y target de 48 px. Si el lado superior no es alcanzable, se prueba un lado alternativo; si ninguno es visible, el campo Rotación sigue siendo accesible. El círculo controla el ángulo relativo a su centro: no mueve ni escala la capa y no altera el zoom de vista. Cerca del centro se congela la rotación para evitar saltos; se muestra el grado durante el arrastre. El ajuste magnético utiliza incrementos de 15° en la tolerancia de 3°, y se puede desactivar con el control de guías existente.
- Foco visible en lienzo, flechas para mover, corchetes para giro en incrementos de 1° (Mayús: 15°), campos numéricos conservados. El pointercancel y el inicio de pinch revierten el giro provisional sin persistencia. El gesto confirmado es una sola transacción y conserva selección, activos, alfa, orden/volteo, historial y composición. Sin nueva dependencia, animación artificial ni cambios a temas, navegación, import/export o almacenamiento.

## 1.2 · Fotografía como tarea primaria, capas como ventaja
La foto es el centro: abrir desde Home recibe mayor jerarquía que importar respaldo; el lienzo ocupa el espacio disponible. La barra móvil Estilos / Herramientas / Capas / Exportar sustituye la lista de composición; la edición anterior se encuentra en Herramientas > Composición. Edición fotográfica contextual oculta paneles y guías, muestra nombre de herramienta/capa, comparar manteniendo el botón y cancelar/aplicar. Pestañas, slider y valores numerados son alternativa accesible a los gestos; el control de comparación es operable por teclado. Dos dedos mantienen zoom sin cancelar la receta en curso. El modo oscuro, violeta propio, iconos vectoriales propios y diseño responsive se preservan. Estilos muestran miniaturas calculadas sobre la foto real, no muestras decorativas. Curva tonal explícita y recorte reversible. Las operaciones que afectan a la imagen se guardan solo al aplicar.

## 1.3 · Selector de herramientas PhotoLayra
Nombre visible elegido por propietario, marca gráfica original conserva capas; catálogo visual 3 columnas, iconos lineales originales de 32 px, tiles de 83 px (cada target supera 48 px) y secciones legibles en 320/390. Se evita la cuadrícula de tarjetas de descripción larga; se destaca la capa activa y las herramientas disponibles. Balance de blancos y giro abren contexto directamente; comparar antes/después, cancelar/aplicar, deshacer y gestos permanecen. Foco retorna a Herramientas o Estilos al salir, sin nuevo contexto de proyectos. No se añade un destino de perspectivas o pincel ficticio.

## 1.5 · Exportación WebP
Tres opciones de formato en una cuadrícula compacta, con nombre breve, semántica clara (PNG sin pérdida/alfa, JPEG compacto/opaco, WebP compacto/alfa) y targets de al menos 48 px. PNG sigue activo por defecto. Solo JPEG muestra relleno de transparencia; JPEG y WebP comparten control de calidad accesible con etiqueta específica. No cambia el flujo de exportación, el pie fijo, las dimensiones ni el tema. El texto de WebP explica cuándo usar PNG sin pérdida. El lienzo y el proyecto original no se modifican.
