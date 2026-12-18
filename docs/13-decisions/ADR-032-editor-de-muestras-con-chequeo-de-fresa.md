# ADR-032 · Editor de muestras con chequeo de fresa por píxeles

Fecha: 2026-12-18. Estado: **implementada en código** (sin desplegar); falta probar el recorrido completo de «Generar mockup» con sesión iniciada.

## Problema

Lo que más tiempo lleva al armar un programa es corregir vectores: letras que se pegan, ojos que se tapan, detalles que la fresa no saca. Se descubren tarde (al vectorizar o en Aspire), cuando el cliente ya aprobó la muestra, y entonces cualquier cambio es «tocarle el logo» sin que lo vea.

Los vendedores hacen las muestras en **Photoshop**, no en el Generador de Mockups, porque necesitan tocar detalles y el generador era cerrado: la IA limpiaba el logo y solo se podía aprobar o rehacer. El generador trabaja con imágenes, no con SVG, y vectorizar cada muestra no tiene sentido por costo (conversación con el dueño, 2026-12-18).

## Decisión (dueño, 2026-12-18)

- La parte de arriba de **Mockups** pasa a ser un **editor de muestras** («Photoshop chico»): pestañas con varias muestras, pincel, goma, selección rectangular y lazo, mover, engrosar/afinar 0,05 mm, invertir, deshacer, IA (limpiar/simplificar desde el original), zoom. Abajo queda el **Historial** como estaba. Las cuatro tarjetas se sacaron.
- El editor trae el **chequeo de fresa por píxeles**, el mismo criterio que el de vectores (`analyzeBlackRegion`) llevado a una grilla (`src/lib/fresa/raster/`): apertura del blanco con un círculo del espacio mínimo (0,45 mm con repaso), ojos por el círculo más grande que entra, y la misma clasificación (esquina, ángulo, letras que se pegan con largo de contacto, rincón). Corre en un Web Worker a cada una de las tres medidas y se actualiza solo al editar.
- La imagen se lleva a una grilla de trabajo de 0,02 mm por píxel (máx. 2400 px), así el chequeo no depende del tamaño del archivo. Si la imagen tiene menos de ~0,075 mm por píxel a esa medida, avisa que es aproximado.
- Cada medida muestra precio y resultado («sale bien» / graves / se nota) y la app busca **desde qué lado largo sale sin graves**.
- «Generar mockup» sube el original y el **dibujo del editor como optimizado** (negro sobre blanco), cotiza, arma los mockups y los deja en el historial. El aviso por WhatsApp (`mockups_listos`) quedó **apagado** a pedido de Julián hasta armarlo con la API de Meta ([Q-MOCK-004](../14-open-questions/comercial-web.md#q-mock-004)). No hay paso de aprobación aparte: el editor es la aprobación. Con graves se genera igual, con lo que no sale rellenado (ver la actualización abajo).
- El resultado del chequeo por medida se guarda en `mockup_solicitudes.validacion.chequeo_fresa` (sin migración: es un JSON que ya existía).
- «Afinar» no afina trazos finos (de menos de ~0,4 mm, `MIN_BLACK_WIDTH_MM`) que están lejos de una parte gruesa, igual que la corrección de vectores.

## Validación

- `analyzeRaster.test.ts`: figuras dibujadas como polígonos (dos letras a 0,25–0,7 mm, ojos de 0,3/0,55/0,9 mm, letras que se tocan en un punto, una V, una ranura) dan **lo mismo** que el chequeo de vectores, a 0,02 y 0,035 mm por píxel.
- `casosReales.raster.test.ts`: tres logos reales (`4708`, `la-maria-toro`, `magui-lucero`) a 25 y 40 mm dan casi los mismos lugares que vectores (La María Toro a 25 mm: vectores 14 graves / 15 se nota, píxeles 13 / 15). Las diferencias son casos al límite de la grilla.
- Tiempo: ~250 ms por medida con una imagen de 4000 px.

## Alternativas descartadas

- **Plugin de Photoshop (UXP)**: los vendedores tienen versiones distintas y no todas originales; los paneles se instalan con el instalador de Adobe que viene con Creative Cloud y en esas copias suele no andar. Además habría que mantener otro código e instalarlo en cada PC.
- **Página de chequeo aparte** (exportar PNG de Photoshop y arrastrarlo): es el paso intermedio; el dueño eligió directamente el editor en Mockups.
- **Corregir solo con IA de imágenes** (gpt-image): no es exacta en décimas de mm y puede cambiar la esencia del logo. Queda como botón («Limpiar/Simplificar con IA»), siempre con el chequeo después.
- **Vectorizar cada muestra para usar el chequeo de vectores**: caro e innecesario.

## Consecuencias

- `src/app/mockups/MockupSlotCard.tsx` y `mockupSlotDraft.ts` se eliminaron. Los borradores ahora se guardan en el navegador (IndexedDB `alcohn-muestras`), por computadora.
- La solicitud se crea recién al generar (antes se creaba al analizar). Ya no se usa `validateLogoForMockup` ni el estado `pendiente_aprobacion` desde la app.
- Clic derecho en el historial: **Abrir en el editor** (carga el optimizado como una muestra nueva).
- Si la muestra ya sale bien a la medida que se vende, el vector que llega a Vectorización debería necesitar mucho menos retoque. Medirlo con el registro de ediciones ([ADR-028](ADR-028-registro-de-ediciones-de-vectores.md)).

## Actualización (2026-12-18, pedido de Julián)

- Las imágenes salen del **generador de muestras de la web** (escenas, texturas y productos; repo «Alcohn Web») por el puente `api/mockup-web.js`, no del generador viejo del navegador. Más materiales (12) y muestras **en productos** (27).
- Con problemas de fresa **se genera igual, rellenado**: el dibujo se manda «como sale» a la medida elegida (lo que la fresa no alcanza queda negro). Cierra [Q-MOCK-003](../14-open-questions/comercial-web.md#q-mock-003).
- El chequeo muestra **«se rellena X %»** por medida (baja al agrandar). El conteo de lugares subía con la medida porque a medida chica los detalles se juntan en pocas manchas grandes; se reportó como error.
- En el lienzo, solo la pintura roja/naranja (sin círculos ni números).

## Actualización 2 (2026-12-18, pedido de Julián)

- Herramientas nuevas: **texto** con fuentes (recto y en arco arriba/abajo), **formas** (rectángulo, círculo, línea), **pluma** (trazado con curvas) y **colores** (ver el original en colores y elegir qué colores van a negro y cuáles a blanco). Son objetos editables hasta «Aplicar»; después son tinta como el resto. **Empezar en blanco** para sellos solo de texto.
- La muestra se ve **en grande en el centro** («Ver muestra») y se arma **en vivo**: cada cambio vuelve a pedir las imágenes (con caché) y en productos se ve al instante la foto con el logo superpuesto, como en la web. «Guardar» reusa esas imágenes y sube todo en paralelo: antes tardaba porque armaba las imágenes de a tres después de crear la solicitud y de esperar el nombre de la IA.
- En la muestra se rellena **solo lo grave** (rojo). Lo naranja («se nota») se marca en el editor pero sale como está dibujado: son detalles que se hacen igual y no hace falta mostrarlos rellenados (Julián, caso «Arte en Cuero»). La medida muestra «se rellena X %» solo por lo grave, o «N detalles finos» si solo hay naranja.
- Líneas finas grises del original: se leen enteras (umbral con histéresis) y no en pedacitos que el chequeo marcaba como graves. Las rendijas cerradas de 0,35–0,45 mm son «se nota», no graves (en el chequeo de vectores no cambió).

## Actualización 3 (2026-12-18, pedido de Julián): capas y versiones

- **Capas**: texto, formas y pluma quedan como vector editable encima del dibujo (antes se pasaban a píxeles al aplicar). Se puede pasar una capa al dibujo cuando hace falta retocarla con pincel.
- **Versiones**: cada «Guardar» crea una versión nueva de la misma muestra con el proyecto editable; nunca se pisa ni se borra la de otro. Pensado para que un compañero retome la muestra de otro cuando el cliente pide un cambio. Se guarda en `validacion` (jsonb) y en el bucket `foto`: no hizo falta cambiar la base.

