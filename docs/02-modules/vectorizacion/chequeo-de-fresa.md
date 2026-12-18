# Chequeo de fresa

> **Límites reales de marca** (placa de prueba sellada en cuero y madera, 2026-10-31): qué se separa, qué se tapa y cuándo es grave → [limites-de-marca.md](limites-de-marca.md).

## Chequeo por píxeles (Mockups, 2026-12-18)

✅ `src/lib/fresa/raster/` ([ADR-032](../../13-decisions/ADR-032-editor-de-muestras-con-chequeo-de-fresa.md)). El mismo criterio que `analyzeBlackRegion`, sobre una imagen, para el editor de muestras de Mockups (ahí no hay SVG):

- `checkImage.ts`: la tinta (cobertura ≥ 50 %) se lleva a una grilla de **0,02 mm por píxel** (o más gruesa para no pasar de 2400 px de lado). La escala sale del lado largo del dibujo = lado largo de la medida. Avisa «aproximado» si la imagen tiene más de 0,075 mm por píxel.
- `analyzeRaster.ts`: apertura del blanco con un círculo de `gapOkMm` (transformada de distancia exacta, `grid.ts`); ojos por el círculo más grande que entra; zonas que no alcanza: esquina (área < 0,03 mm² o largo < 0,25 mm sin dos piezas), ángulo (una boca y se angosta), letras que se pegan (dos piezas: espacio más angosto y largo de la «lente» a menos del corte de grave) o rincón. Misma gravedad (`gapSeverity`, ojos, rincón con la fresa casi sin entrar) y mismos lugares (`groupZones`). Perfil: `FRESA_FINA` (con repaso).
- `rellenoPct` (alta / media / total, en % de la tinta) y `unreached` (blanco al que la fresa no llega, incluidos rincones chicos que no se avisan); `machinedCoverage` arma el dibujo para las muestras rellenando solo los lugares graves (`overlay === 2`); lo que «se nota» queda como está.
- **Tinta con histéresis** (`inkFromCoverage`, 2026-12-18): cobertura ≥ 50 % es tinta y además el gris ≥ 31 % pegado a ella. Una línea fina borrosa (≈ 50 % de gris) si no quedaba cortada en pedacitos con espacios de 0,05–0,1 mm, que salían como «partes que se pegan» graves (caso Arte en Cuero: pintar la raya hacía desaparecer el rojo). El borde de lo negro corre a lo sumo medio píxel.
- **Pedacitos** (`fragmento`, 2026-12-18): partes negras de menos de 0,03 mm² o que en ningún lado llegan a 0,1 mm de grosor (una línea finita que se desvanece y queda en pedazos) no cuentan como pieza para «partes que se pegan». Solo en píxeles.
- **Rendija cerrada** (hueco que no es ojo, alargado): se juzga por su ancho como un espacio entre letras (< `gapGraveMm` grave, si no «se nota»). En vectores sigue siendo grave siempre; diferencia buscada para que la misma forma abierta o cerrada no cambie de rojo a naranja.
- Compensación de grilla: el máximo de una distancia medida en centros de píxel queda ~¼ px corto; se suma (`SUBPX`).
- Pruebas: figuras y tres logos reales contra vectores (`analyzeRaster.test.ts`, `casosReales.raster.test.ts`). Diferencias que quedan: casos al límite (una unión finísima que la imagen no dibuja, un rincón justo en el corte de 0,05 mm de profundidad).

## Gravedad por cómo marca (2026-10-31, aprobado por el dueño)

✅ `config.ts` (`markLimits`, `MARK_CONTACT_MAX_RATIO`, `MARK_MIN_LETTER_HEIGHT_MM`, `EYE_MAX_COMPACTNESS`) y `analyze.ts` (`gapSeverity`, `pairContact`). Los perfiles general y principal (Clásico/3 mm) llevan **límites de marca** medidos sellando la [placa de prueba](limites-de-marca.md); Alimento no (no se sella en cuero ni madera: sigue con su referencia de profundidad, POL-085).

| | Con repaso (fina) | Solo primera fresa |
|---|---|---|
| Espacio entre piezas: OK desde | **0,45 mm** | 0,8 mm |
| Espacio: «se nota» (rayita) entre | 0,35 y 0,45 | 0,65 y 0,8 |
| Ojo: OK desde | **0,70 mm** | 0,95 mm |
| Ojo: «se nota» (puntito) entre | 0,45 y 0,70 | 0,75 y 0,95 |

- **Niveles**: `alta` = **grave** (cambia lo que se lee), `media` = **se nota** (se lee igual), `baja` = OK. Etiquetas en `SEVERITY_LABEL`.
- **Espacio entre piezas** (`paso_angosto`): se mide el **espacio más angosto** entre las dos piezas (`pairContact`, búsqueda binaria con offsets) y el **largo del tramo** donde quedan a menos del corte de grave. Por debajo de 0,35 mm es grave, salvo que el tramo pegado sea ≤ 50 % de la altura de la pieza más baja y esa pieza mida ≥ 1 mm: ahí se tocan en un punto y se lee igual («se nota»). Los puentes chicos entre dos piezas (el pie de la R contra la a) ya no se descartan como esquina.
- **Ojos** (`hueco_cerrado` compacto: área ≤ 4 × ancho²): se juzgan por el círculo más grande que entra (`interiorPoint`). Un hueco no compacto (anillo, letra calada) sigue con la regla de antes: grave si entero no llega a la mínima.
- **Profundidad mínima** de la fina: la de un espacio de 0,45 mm (≈ 0,22 mm, antes 0,3); de la principal: la de 0,8 mm (≈ 0,37). La corrección abre espacios hasta 0,45 mm y agranda ojos hasta 0,70 mm.
- **Demasiado chico para esta medida** (`groupTitle`): un lugar grave con 3 o más zonas en piezas de menos de 1 mm de alto se titula así, en vez de listar cada par y cada ojo.
- **Comparación de pasadas**: lo que la 0,2 deja «se nota» no da «Revisar diseño»; solo lo grave.
- `FRESA_ANALYSIS_VERSION` sigue en 6: la selección del repaso no cambió, y el gadget y los programas guardados usan ese número para saber si `fine.pieces` sigue vigente.
- Verificado con la placa: el chequeo marca lo mismo que se vio en las impresiones (A5 grave, A6 se nota, A7 OK; ojos C5–C6 se nota; rayado G2 OK; «Rabeg8» se nota; «Rabe» de 1,0 y 1,3 grave). Mismo tiempo de análisis que antes.

## Repaso por palabras enteras (2026-10-31, pedido del equipo)

✅ `passes.ts` (`repasoSelection`) + `layout.ts` (`layoutWords`): si una letra de una palabra lleva repaso, **lo llevan todas las letras de esa palabra**. Repasar letras salteadas dejaba la marca despareja («o todas las letras de una palabra o ninguna»). Las demás palabras del sello siguen sin repaso si no lo necesitan.

- **Palabra**: letras seguidas de un renglón recto o de un tramo de texto en arco (`buildLayout`), cortadas donde el espacio entre letras es más del doble del habitual del renglón y más de 0,3 del alto de letra. Un texto con letras separadas parejo queda como una sola palabra. Dibujos, marcos y renglones que no son texto no se agrupan.
- Las zonas de repaso no cambian; solo se suman piezas a `fine.pieces`. En Magui Lucero: la I de MAGUI y la L de LUCERO ahora van con su palabra (11 de 16 piezas); la I grande y las patas siguen sin repaso.
- `FRESA_ANALYSIS_VERSION` sigue en 6 (el gadget la compara). Los programas ya guardados conservan su selección anterior hasta que se vuelvan a guardar y chequear.
- **Letras grandes (2026-12-18)**: `buildLayout` deja como «partes de un dibujo» las piezas más de 2,5 veces más altas que la típica, así que un nombre grande sobre un texto chico («DECOREP» sobre «MUEBLES») no formaba palabra y quedaban letras sueltas sin 0,2 (la D y la O). `tallTextWords` arma renglones rectos de 3 letras o más con esas piezas (sin los marcos) y `repasoSelection` las suma a las palabras. Prueba con el vector real en `__fixtures__/decorep-muebles.svg`. La versión sigue en 6.
- **Default (2026-12-14)**: sin elección, el modo es `whole` (Repaso completo) en `checkPreparation`, `RepasoChoice` y la preparación; antes era `auto`. El análisis igual se guarda y, si alcanza con menos, `RepasoChoice` muestra una sugerencia. Pedido de Fede: «por si algo que necesitaba no queda».
- **Editor (2026-12-14)**: tiradores en los lados (escala en un eje, `scaleRefsXY`) y Shift en las esquinas (libre); doble clic adentro de un hueco lo elige solo (`offsetHoles` para + / − Hueco); `serializeEditDoc` agranda el marco (`fittedFrame`) si lo editado se sale del viewBox. En el chequeo: **Cancelar** corta el worker (`cancelarTrabajosFresa`) y **Corregir solo este lugar** corrige las zonas del grupo elegido.
- **Corrección desde la Mesa (2026-12-14, decisión de Julián)**: «Usar y guardar en el sello» aplica el vector al programa y además lo guarda como vector del sello (`guardarVectorCorregido`, prop `onSaveVector` de `MesaArmado`), así Producción ve el mismo y se reusa si se rehace. Antes quedaba solo en el programa («conserva lo vendido»). Excepción: si lo editado viene de la geometría observada en Aspire (`vectorAlreadyMachined`, espejada y girada) sigue quedando solo en el programa. Queda registrado en `vector_ediciones` con origen `programas`.
- **Mesa de armado** (`MesaInspector`, `RepasoChoice`): al elegir un sello, la barra lateral muestra las tres opciones (**Parcial automático**, **Repaso completo**, **Sin repaso**) con la elegida marcada en celeste y su nombre en el título. En la automática dice qué resultó: «La 0,2 pasa por N piezas (palabras enteras)», «Resultó repaso de todo el sello» o «La 0,6 alcanza: resultó sin repaso».

## Selección del repaso 0,2 por ganancia (2026-10-17, POL-090)

✅ `passes.ts` (`fineGainRegion`, `repasoSelection`): la 0,2 se elige **donde talla al menos `REPASO_MIN_GAIN_MM` (0,10 mm) más hondo que la 0,6**, para cualquier profundidad hasta el final del repaso (0,6 mm), y en zonas de al menos 0,03 mm². No depende del tipo de zona: entran ranuras, pasos entre letras, ojos y ángulos cerrados; un vértice abierto, un borde recto o un cuadrado sólido dan poca o ninguna ganancia y no entran. Se seleccionan las **piezas negras que bordean** cada zona (las dos, si es entre letras).

- Reemplaza el criterio anterior, que solo tomaba zonas «alta/media» de la primera fresa: en Magui Lucero dejaba afuera la ranura baja de la E (0,64 mm, la 0,6 llegaba a 0,05 y la clasificaba «baja»). Con la ganancia entran las dos ranuras; la 0,2 pasa por 9 de 16 piezas (no I, L, la primera U, la I grande ni las patas). Probado en `passes.test.ts` con el vector real (`__fixtures__/magui-lucero.svg`).
- 0,10 y 0,15 mm eligen las mismas piezas en ese caso; 0,05 elige casi todo y 0,30 deja afuera pasos reales (U–C, R–O).
- Chequeo individual: un veredicto único («Con el repaso 0,2 se separa todo · pasa por N de M piezas»); se abre en «Qué deja la 0,6» con lo que saca el repaso en verde agua y, en cada lugar, si lo resuelve el repaso.
- Mesa: con «Fresa» activado, cada sello muestra lo que saca la 0,2 (verde agua) y lo que ni la 0,2 resuelve (rojo/ámbar); con repaso «Sin repaso», todo lo que deja la 0,6.
- **Gadget (2026-10-17):** al guardar, cada sello lleva en `fine.pieces` las piezas elegidas, normalizadas a la caja del diseño **ya ubicado** (0 a 1, origen arriba a la izquierda; `placedRepasoPieces`: espejo en X y, si es apaisado, giro 90° antihorario = trasponer; sin cambios si el vector ya está mecanizado). El gadget (`partialFine` en `SyncPreparation.lua`) recorre el grupo del sello y copia a la capa REPASO solo los contornos de esas piezas (el de afuera y sus agujeros). Cada pieza tiene que coincidir con sus contornos a menos de 0,3 mm; prueba también el giro de 180° y, si el diseño es simétrico y no se sabe cuál es, repasa las dos. Si alguna pieza no coincide, **repasa el sello completo** con un aviso (`FINE_FALLBACK`): nunca repasa menos de lo pedido. «Completo» sigue repasando todo y un gadget anterior ignora `fine.pieces` (repasa todo).
- 🔶 Sin probar en Aspire: la capa REPASO, el tallado V de la 0,2 sobre un subconjunto de letras (equivale a lo que el equipo hacía a mano seleccionando en la capa VECTOR) y el sentido del giro de `RotationMatrix2D`. Si el giro fuera el opuesto, el gadget igual lo encuentra con la prueba de 180°. La simulación 3D de la mesa todavía dibuja la 0,2 en todo el sello.

## Comparación de dos pasadas (implementación 2026-10-15)

✅ `passes.ts` compara la principal configurada 0,6 mm / 15° por lado (final Clásico 1,7; 3MM/Alimento 3) con la fina **configurada 0,2 mm**, física 0,1 mm / 30° por lado (final 0,6 en todos; Q-PROG-020). `FRESA_ALIMENTO` usa referencia inferior 0,4 y comparación a 0,5; el 1 mm corresponde a la principal. Análisis **v6**, caché por receta/opciones. Profundidades relativas al planeado previo de 0,5 mm; las plantillas conservan ese inicio y un único Z0.

✅ Se informa beneficio geométrico, rango o diseño pendiente; no se generan trayectorias ni se certifica la selección parcial. En Preparar programa se chequean los SVG al guardar y se usa repaso completo cuando falta análisis vigente. Ver [flujo implementado](../programas/preparacion-visual.md). Las políticas de bloqueo de fresa siguen en Q-VEC-009.

> Lógica: `src/lib/fresa/*` (motor puro + Web Worker) · UI: `src/components/fresa/*` · Sandbox: `/dev/chequeo-fresa` (solo en desarrollo)
> Decisión: [ADR-024](../../13-decisions/ADR-024-chequeo-de-fresa-en-vectorizacion.md) · Datos de la fresa: [Q-CNC-008](../../14-open-questions/produccion-fabricacion.md#q-cnc-008)
> Implementado el 2026-10-14 (rama `feat/chequeo-fresa-vectorizacion`).

## 1. Para qué

✅ Detecta **dónde la fresa más fina no llega a la profundidad mínima** en un vector y lo corrige solo donde hace falta. Era el mayor trabajo manual de Fede en Aspire: agrandar, mover nodos y hacer offsets cuando el texto queda muy junto (Q-CNC-008).

Se hace **al vectorizar**, no en Aspire: el error se ve y se corrige antes de que el sello entre a un programa, y el archivo de Aspire no se carga con capas extra (pedido del equipo: las capas de más generan errores de selección).

**Límite frente a la selección del repaso**: se compara accesibilidad de ambas herramientas configuradas, pero no se calculan trayectorias ni se certifica selección parcial sin contactos. La base C usa perfilados nativos interior/exterior y selección fina manual (Q-PROG-020); no se cambia el tipo nativo por su nombre coloquial V-carve. Fede amplía la selección si toca el resto del sello (Q-PROG-017/POL-082).

## 2. Criterio (✅ `src/lib/fresa/config.ts`)

| Dato | Valor | Fuente |
|---|---|---|
| Fresa más fina | Cónica, física 0,1 mm / **configurada 0,2 mm**, **30° por lado (60° total)** | Q-CNC-008, Q-PROG-020 |
| Toolpath del detalle | **V-carve** en Aspire: donde el blanco se angosta, la fresa sube sola | Q-VEC-011 |
| Profundidad final del detalle | 0,6 mm | Q-CNC-008 |
| Profundidad mínima (entre letras y en ojos) | ~~0,3 mm~~ → límites de marca (espacio 0,45 mm ≈ 0,22 de profundidad; ojo 0,70 mm), ver arriba | Q-VEC-011, placa 2026-10-31 |
| Perfil Alimento | Principal: referencia 1 mm, final 3 mm. Fina: referencia 0,4–0,5 mm, final 0,6 mm | Q-PROG-018, Q-VEC-011 |
| Polaridad | Negro = relieve del sello; blanco = se saca | Q-CNC-008 |

✅ **Q-VEC-011/POL-085**: Alimento idealmente se resuelve con la primera fresa. Si requiere repaso, buscar unos 0,4–0,5 mm. No exigir 1 mm a la fina ni usar el mínimo general de 0,3 como sustitución. El corte rígido y tratamiento de avisos siguen por calibrar (Q-VEC-007/009).

Con la punta configurada a profundidad *d*, el radio es `r(d) = 0,1 + d · tan 30°`. A 0,3 mm: r ≈ 0,273 mm → canal ≈ 0,55 mm (criterio hasta 2026-10-31; ahora el canal mínimo es 0,45 mm, a ≈ 0,22 mm). En Alimento a 0,4 mm: ≈ 0,66 mm; a 0,5 mm: ≈ 0,78 mm. Se modela el margen CAM deliberado, manteniendo el diámetro físico por separado.

**Idea central (2026-10-14):** con V-carve la fresa nunca "deja de pasar": pierde profundidad. Un blanco angosto igual queda marcado, más arriba. Por eso no alcanza con medir distancias: importa **dónde** se pierde profundidad. Entre dos letras distintas y en los ojos de las letras tiene que llegar sí o sí a la mínima (si no, se pegan o se tapan); en rincones, ranuras y ángulos dentro de una misma pieza alcanza con que la punta marque. La versión anterior (0,4 mm y todo lo que no llegaba en gris como problema) marcaba de más: en 12 sellos reales bajó de 116 a 42 lugares.

El tipo de sello sale de `sellos.tipo` / `stampType` y viaja en el `FresaTarget` (`alimento: true`) → `fresaProfile()`.

La medida importa: el chequeo se hace **a la medida de fabricación** (la que usa el gadget para escalar en Aspire). Si no está confirmada, se usa la que va a resultar al confirmar el vector (misma lógica que `saveSelloVector`: medida pedida → `resolveFabricationSize`).

## 3. Cómo detecta (✅ `analyze.ts`)

1. Lee el SVG como pintura (`svgShapes.ts`): `path` (todos los comandos, sintaxis compacta de Illustrator, arcos), `rect`, `circle`, `ellipse`, `polygon`, `polyline`, `line`; transformaciones anidadas; colores por atributo, `style=""` y clases de `<style>`; rellenos blancos restan; trazos (`stroke`) se convierten en relleno. Texto vivo e imágenes incrustadas se avisan (no se pueden analizar).
2. Arma la región negra en micrones enteros (Clipper2, booleanas exactas).
3. Calcula el blanco alrededor del diseño y su **apertura morfológica** con radio r(mínima): todo lo que la fresa talla a la profundidad mínima o más. Lo que queda afuera se talla menos hondo.
4. Clasifica cada zona menos honda según **qué se pierde**:

| Tipo | Qué es | Gravedad |
|---|---|---|
| **Partes que se pegan** (`paso_angosto`) | Un **puente** poco hondo que une **dos piezas negras distintas**: el tramo exacto donde el canal se corta. Si el canal es poco hondo en otros lados pero no se corta, no se avisa | **Alta**; con límites de marca, según el espacio más angosto y el largo pegado (ver arriba) |
| **Hueco que se tapa** (`hueco_cerrado`) | Un ojo de letra donde la fresa no llega a la mínima en casi ningún lado (≥ 85 % del ojo). Con límites de marca, los ojos compactos se juzgan por su ancho | **Alta**; con límites de marca, alta o media según el ancho |
| **Rincón o ranura angosta** (`rincon`) | Ranura o rincón dentro de una misma pieza | **Baja** ("marca menos hondo · OK"). **Media** ("se pierde el detalle") solo si la fresa casi no entra (< 0,05 mm) en ≥ 0,15 mm² |
| **Ángulo** (`angulo`) | Punta que se afina hacia adentro (V entre dos trazos) | **Baja** (igual que rincón) |

5. **Mapa de profundidad** (`depthBands`): franjas de lo que se talla menos hondo que la mínima — no se saca / 0–⅓ / ⅓–⅔ / ⅔–mínima. En el visor se ve como degradé azul ("Ver qué tan hondo baja la fresa"), en lugar del gris de "no llega".

Las esquinas normales (zonas < 0,03 mm² o de largo < 0,25 mm) y las esquinas del dominio de cálculo (afuera del diseño) no se informan. También estima el ancho del hueco y a qué profundidad baja la fresa ahí (niveles de 0,05 mm; 0,1 mm en Alimento). Zonas cercanas de igual gravedad se agrupan en "lugares" para la lista.

Umbrales en `DEFAULT_ANALYSIS_OPTIONS` (calibrados con 10 vectores reales de octubre 2026). ❓ Ver [Q-VEC-007](../../14-open-questions/vectorizacion.md#q-vec-007).

## 4. Cómo corrige (✅ `fix.ts`, `layout.ts`, `moveSvg.ts`, `exportSvg.ts`)

Objetivo: **adaptar el diseño para que la fresa pase**, como lo haría Fede, eligiendo la operación por lugar. Nunca se "muerde" el diseño con un círculo (la primera versión lo hacía y rompía las letras; reemplazada el 2026-10-14).

**Armado del diseño** (`layout.ts`): las piezas negras se agrupan en letras (una letra con sus partes sueltas, p. ej. la i y su punto) y renglones. De cada renglón se calcula si es **recto** (letras de alto parecido sobre una misma base; un texto en arco no lo es) y su **alineación** (izquierda / derecha / centrada, comparando solo renglones rectos). Los marcos, contornos y dibujos grandes quedan **fijos**.

**Texto en arco** (✅ 2026-10-14): antes de armar renglones se buscan **círculos por los que pasan los centros de varias letras** (típico de los sellos redondos: un texto arriba, otro abajo, estrellas entre los dos, todo sobre el mismo círculo). Se acepta un círculo si tiene al menos 3 letras seguidas encima, si de verdad se curva y si no corta un renglón recto por la mitad (así un bloque de texto recto nunca se toma por arco). Las letras del círculo se ordenan por ángulo y se cortan en **tramos** donde hay un salto grande (en "Rockets Butchery": ROCKET'S, BUTCHERY y cada estrella). De cada tramo se guarda centro, radio y el radio del borde de adentro (donde las letras quedan más juntas).

**Operaciones, en este orden:**

1. **Ángulos** (`angulo`, gravedad baja): punta que se afina hacia adentro. Se aceptan así: la fresa no baja a la profundidad mínima pero igual pasa a ~0,1 mm y queda marcado (confirmado por el equipo, [Q-VEC-010](../../14-open-questions/vectorizacion.md#q-vec-010)). No se tocan.
2. **Partes que se pegan** (`paso_angosto` entre letras distintas): se **mueven letras enteras**, sin cambiar su forma.
   - Si en un renglón ≥ 40 % de los pares de letras están justos, se **abre el espaciado de todo el renglón por igual** (hasta 0,5 mm entre letras): queda parejo, no "CE RRO".
   - Si son pares sueltos, se separa solo ese par.
   - **Bloques de texto** (✅ 2026-10-15): si el renglón forma bloque con otros (mismo ancho y ambos bordes alineados, como un nombre y su tagline; o, al abrir todo el renglón, misma alineación y ancho a menos de 5 %), esos renglones **se ensanchan en la misma proporción** para que el bloque siga parejo. Separar un par suelto solo arrastra a renglones justificados. Si con el bloque no se puede, se prueba el renglón solo.
   - La alineación manda qué se mueve: alineado a la izquierda → se corre lo de la derecha; a la derecha → lo de la izquierda; centrado → los dos lados por igual. Entre renglones, los de arriba suben y los de abajo bajan.
   - **Texto en arco**: lo mismo, pero a lo largo del arco (las letras giran alrededor del centro del círculo; se mide la apertura en el borde de adentro). Si una letra del arco está pegada a **otra cosa** (un aro, el dibujo), **todo el tramo se acerca o se aleja del centro** en sentido radial, como achicar o agrandar el radio del arco. Si no hay lugar (el tramo está encajado entre dos aros y otra letra choca del otro lado), se corre **solo esa letra** hacia el centro o hacia afuera: queda un poco fuera de la curva de sus vecinas. Tope: 8 % del alto de la letra, entre 0,15 y 0,35 mm (dueño, 2026-10-15: "lo que se necesite sin deformarlo mucho"; [Q-VEC-012](../../14-open-questions/vectorizacion.md#q-vec-012)). Las letras se trasladan, no se giran: en décimas de mm no se nota.
   - Corrimiento máximo 0,8 mm. Solo se aplica si mejora (menos lugares con problema, ninguno nuevo), si no encima piezas y si **no acerca dos piezas que ya estén a menos del hueco mínimo** (se mide la distancia real: junto a una punta filosa, como la de una estrella, el análisis informa el mismo ancho aunque la punta casi toque). Piezas fijas: no se mueven. Para el espaciado parejo se prueban varios pasos y queda el que más resuelve (en un arco el hueco entre letras es una cuña).
3. **Ojos chicos** (`hueco_cerrado`): offset paralelo del ojo hacia afuera, lo justo.
4. **Ranuras** (`rincon`, `paso_angosto` dentro de una pieza): se ensanchan en paralelo.
   - En 3 y 4 **ningún trazo negro puede quedar por debajo de 0,4 mm** (`MIN_BLACK_WIDTH_MM`, confirmado por el equipo). Si para abrir el hueco habría que afinar de más, ese lugar queda para editar a mano.

Siempre: **nunca cambia la topología** (no parte piezas, no une huecos, no borra detalles) y **nunca empeora**: si el resultado tiene más lugares con problema que el original, no se propone ningún cambio.

**Mantener la medida** (✅ 2026-10-15): abrir espacios puede dejar el diseño más ancho o más alto. El gadget escala cada vector por su **lado largo** a la medida de fabricación, así que un diseño que creció se achicaría en Aspire y los huecos se volverían a cerrar. Por eso, después de corregir:
1. Si el diseño creció, se **encaja en la caja original** con una escala pareja (sin deformar): todo, ícono incluido, se achica lo mismo. En el SVG es un grupo con `transform` marcado `data-alcohn="encaje-medida"`; el `viewBox` y el `width`/`height` no cambian.
2. Se chequea así, como va a quedar fabricado. Si al achicar vuelven a aparecer problemas, se **re-planifica sobre el diseño achicado** (los espacios se abren lo necesario para que, después de encajar, sigan alcanzando). Hasta 4 vueltas; queda la mejor.
3. Ningún lado queda más grande que el original. Al guardar el vector de un sello que ya tiene medida de fabricación (Pedidos, Producción, Programas), se guarda la medida del resultado, para que coincida con el dibujo y el gadget no lo vuelva a escalar. En Revisión y Asignar SVG la medida se calcula sola al confirmar.

**Agrandar como último recurso** (✅ 2026-10-15, Q-VEC-010): si después de todo quedan lugares, se prueba agrandar **todo el sello** de a 1 % hasta 6 % (`MAX_SCALE_UP`, provisorio) y sin pasar el tope de la planchuela (si no se sabe la planchuela de un sello ya fabricable, no se ofrece). Si con eso se resuelve todo, el diálogo lo ofrece como **"Último recurso: agrandar a A × B mm y usar"**: nunca se aplica solo, lo confirma quien revisa, y cambia la medida de fabricación del sello.

**SVG resultante**: las letras movidas se trasladan **en sus propias curvas** (comandos absolutos, nada pasa a polígono). Solo las figuras con offset pasan a polígonos finos (error < 2 µm), marcadas `data-alcohn="corregido-fresa"`; lo demás queda byte a byte. El movimiento solo se aplica si el SVG es "pintura simple" (sin rellenos blancos ni trazos); si no, se aplican solo los offsets. El archivo final (con el encaje) se **vuelve a chequear** a la misma escala que el original.

Resultado con vectores reales (oct. 2026): textos con letras justas (OliFlowers, Cerro Colorado, Samadhi) se resuelven moviendo letras, sin sacar negro. **Rockets Butchery** (40 mm): de 18 lugares a 13; se resuelven las 5 letras pegadas al aro (C, O, ' y S de ROCKET'S, corridas solas 0,04–0,09 mm hacia adentro porque abajo tienen el círculo interior; BUTCHERY entera 0,10 mm hacia adentro). Lo que queda no es texto en arco que se pueda mover: las estrellas están a 0,22 mm del aro **y** del círculo (la suma no alcanza para que pase la fresa de los dos lados: habría que achicarlas), y el resto es el lobo, los cuchillos y el círculo interior (piezas fijas, ojos con trazos finos). Siguen para edición manual: ojos rodeados de trazos finos (sacar más afinaría por debajo de 0,4 mm) y piezas encajadas sin lugar.

## 4 bis. Edición manual (✅ 2026-10-15, `editDoc.ts`, `curveFit.ts`, `FresaEditor.tsx`)

Botón **Editar…** en el diálogo del chequeo: edita **la versión que se está viendo** (Editar el original / Editar el automático / Seguir editando a mano). Abre un editor en el mismo lugar del visor, con el **chequeo de fresa recalculado al soltar cada cambio** (lugares en rojo/amarillo y la medida actual del dibujo).

**Modelo** (`editDoc.ts`): el SVG se pasa a nodos con manijas (como Illustrator), en unidades del viewBox y con las transformaciones aplicadas; arcos, círculos, elipses y rectángulos redondeados pasan a curvas cúbicas. Una **pieza** es un contorno lleno con sus agujeros directos (una letra con su ojo); lo que está adentro de un agujero (las letras dentro de un aro) es otra pieza. Solo funciona con SVG de rellenos oscuros (sin blancos ni trazos), que es lo que sale de Vectorizer.AI e Illustrator; si no, avisa.

| Herramienta | Qué hace |
|---|---|
| **Barra de herramientas** (izquierda, como Illustrator, 2026-10-20) | Pedido del equipo: reemplaza el «sin herramientas» del 2026-10-15. **Selección (V)**: clic elige (al pasar se resalta), arrastrar mueve, arrastrar en el fondo **o adentro de un aro** elige varias (el agujero cuenta como fondo: `EditPiece.holes`), **tiradores de las esquinas** escalan parejo (Alt: desde el centro), **doble clic** en una pieza pasa a Selección directa. **Selección directa (A)**: se ven los nodos de lo elegido y de la pieza bajo el mouse; arrastrar un nodo o manija lo mueve; arrastrar en **cualquier otro lado** (también sobre una pieza o adentro de un aro) hace el rectángulo, que elige los nodos de **todas** las piezas que toca; clic sin arrastrar elige la pieza. **Añadir nodo (+)**: clic en un borde agrega un nodo ahí sin cambiar la forma (de Casteljau; un punto azul muestra dónde, `insertNode`/`nearestSegment`). **Eliminar nodo (−)**: clic en un nodo lo borra. **Convertir nodo (Shift+C)**: clic esquina ↔ suave. **Rectángulo (M) / Elipse (L)**: arrastrar dibuja una pieza nueva (Shift: parejo; Alt: desde el centro; `addShape`), sirve para tapar o, con **Restar**, cortar. **Cuchillo (C)**: arrastrar una línea recta (Shift: de a 45°) parte en dos lo que cruza de lado a lado (lo elegido, o todo si no hay nada elegido); una pieza en la que la línea entra sin salir queda igual. El corte saca 4 µm de ancho (nada para la fresa) y cada parte queda como pieza aparte (`knifeCut`). **Girar (R)**: arrastrar alrededor del centro de lo elegido (Shift: de a 15°). **Medir (I)**: arrastrar mide en mm (total, ↔ y ↕), se engancha en los nodos (Shift: de a 45°). **Mano (H)** y **Zoom (Z)** (clic acerca, Alt+clic aleja, rectángulo encuadra). Esc vuelve a Selección. Con cualquier herramienta: **rueda** zoom, **apretada** o Espacio + arrastrar: moverse. **Derecho**: menú contextual (pieza: nodos, acercar, ±1 %, engordar/afinar, simplificar, buscatrazos, borrar; nodo: esquina, suave, borrar; fondo: elegir todo, ver todo, deshacer, rehacer). Flechas del panel o del teclado con paso elegible (0,02–0,5 mm; Shift ×10). |
| **Buscatrazos** (2026-10-20, `booleanPieces`) | Con 2 piezas o más, como en Illustrator: **Unir** (Ctrl+G, lo de antes: solo junta las que se tocan), **Restar** (a la de más abajo, la que se pinta primero, se le saca todo lo que tiene encima), **Intersecar** (queda lo común a todas), **Excluir** (se saca donde se pisan), **Dividir** (cada parte que se forma al cruzarse queda como pieza aparte, para mover o borrar). Booleanas exactas con Clipper (en µm) y contornos devueltos con curvas como en Afinar/Engordar (error 0,01 mm); restos de menos de 0,0005 mm² se descartan. Cada parte conexa queda en su propio trazado. Panel «Buscatrazos» y clic derecho. Para abrir un corte: rectángulo encima → elegir los dos → Restar. |
| **Diseño entero** (2026-10-23) | Pedido del equipo. **Medida**: ancho × alto en mm del dibujo entero, con candado de proporción (abierto: deforma, con aviso); Enter o «Aplicar» escala desde el centro (`mapRefs`). **Girar** todo el diseño: deslizador libre de −180° a 180° (se ve en vivo y se aplica al soltar), ±90° y grados exactos con «Girar todo» (`rotateRefs` sobre todos los contornos). «Ver todo» encuadra el dibujo como está ahora (también girado o agrandado). |
| **Varias piezas** | Rectángulo en el fondo, Shift+clic (sumar/sacar), Ctrl+A. Todas las operaciones se aplican a la selección (tamaño desde el centro del conjunto; grosor pieza por pieza, calculado sobre el original). |
| **Guías e imán** (G) | Al arrastrar, la caja de lo elegido se imanta (6 px en pantalla) a bordes y centros de las demás piezas y al centro del diseño, con guía violeta; Shift restringe a un eje; Ctrl suelta el imán. Los nodos se imantan a la x/y de los otros nodos de la pieza (`editTools.ts`). |
| **Relieve 3D** | Simulación del V-carve (`vcarveRelief.ts`): en cada punto del blanco, profundidad = distancia al negro / tan(flanco), con tope en la profundidad final (0,6 mm; Alimento 3 mm); el negro queda arriba. Grilla de hasta 700 celdas sobre lo que se ve (más un margen del radio de la fresa), transformada de distancia exacta (Felzenszwalb) y luz rasante (hillshade, relieve exagerado ×3) en colores de bronce. Se recalcula al soltar cada cambio y al terminar de hacer zoom; mientras se arrastra se ve el dibujo normal. Es una simulación aproximada (no reemplaza la vista previa de Aspire). |
| **Medidas** | Desplazamiento en vivo al arrastrar y cotas en mm al vecino más cercano de cada lado (cajas que se enfrentan). |
| **Alinear / Espaciar parejo** | Un renglón de íconos (con tooltip). Con 2+: alinear bordes o centros. Con 3+: mismo espacio entre piezas, sin mover las de los extremos. |
| **Tamaño** | −1 % / +1 % o un porcentaje; parejo (sin deformar), desde el centro de lo elegido. |
| **Grosor**: Afinar / Engordar | Offset interior / exterior en paralelo (Clipper), devuelto con el mismo método que «Simplificar» (`fitClosedRing` → `simplifySub`: esquinas reales, curvas controladas contra el contorno exacto), error 0,01 mm. **Bug corregido (2026-10-15)**: antes las curvas se ajustaban sin control y en letras con esquinas se salían de la forma (0,3–3 mm en logos reales; la «a» se rompía al afinar). Ahora el desvío medido contra el offset exacto es ≤ 0,024 mm. |
| **Nodos** (Selección directa: doble clic, botón o A) | Ver y arrastrar nodos y manijas de lo elegido; en un nodo suave, mover una manija gira la otra para que no quede quiebre. Si en pantalla quedan a menos de 9 px se muestran como puntos (no se pueden tocar) y la ayuda pide acercarse. **Esquina** (`setNodeCorner`: sin manijas) y **Suave** (`setNodeSmooth`: manijas alineadas de vecino a vecino, un tercio de cada tramo), en el panel y en el clic derecho. Supr borra el nodo elegido. "Todos los nodos" los muestra en todo el dibujo. |
| **Quitar nodos de más** | Saca nodos repetidos y nodos en medio de una recta. **No cambia la forma.** Los nodos de más se ven en naranja. |
| **Simplificar** | El botón dice antes cuántos nodos quedan ("577 → 22 nodos"). Muestrea el contorno, saca la forma mínima con **Douglas-Peucker** (en una recta llena de nodos, con nodos casi encimados o con el zigzag de la vectorización, quedan solo las dos puntas) y detecta las esquinas reales midiendo el giro con un tramo a cada lado (no nodo contra nodo). Las esquinas apenas redondeadas (el giro repartido en 2-3 nodos muy juntos) se miran como grupo. Entre esquinas: recta si es recta; si no, pocas curvas (Schneider, el mismo de `simplify` en Paper.js y VectorCraft). **Control final**: cada tramo se compara con el original en los dos sentidos; si se va más de 1,5× el error, se usa la forma mínima (rectas), así nunca se deforma. **Error máximo elegido** (0,005–0,05 mm). |
| **Borrar** (tacho en el encabezado de «Pieza», Supr) **/ Borrar motas (N)** | Borra lo elegido, o todas las piezas sueltas de menos de 0,05 mm² (restos de la vectorización). |
| **Zoom** | Control −, +, «Ver todo» y ancho en mm abajo a la izquierda del lienzo, igual al del visor del chequeo. |
| **Ver** | Tecla 0 o botón: ver todo. Tecla F o botón: acercar a lo elegido. |
| **Deshacer / Rehacer** | Ctrl+Z / Ctrl+Y (hasta 80 pasos). **Descartar** pide confirmación si hay cambios. |

El panel muestra el estado en vivo con **Ir a: 1 2…** (acerca la vista a cada lugar), la medida del sello y avisos de cada acción; la ayuda debajo del lienzo cambia según la herramienta y lo elegido, y **Atajos** lista el teclado. El zoom se conserva al cambiar de herramienta (solo "ver todo" o la tecla 0 reencuadran).

**Panel estable (2026-10-15)**: el panel tiene estructura fija para que nada se corra al tocar un botón (pedido: tocar «+1 %» dos veces seguidas sin que el botón se mueva). Todos los controles están siempre (deshabilitados si no aplican), los textos que cambian tienen alto fijo, los avisos flotan sobre el dibujo y se van solos, el estado de la fresa muestra el último resultado mientras re-chequea («actualizando»), la referencia del relieve y los atajos flotan sobre el lienzo (no lo achican), y «Terminar edición / Cancelar» quedan fijos abajo aunque el panel tenga scroll. El conteo de «Simplificar» se calcula 350 ms después del último cambio (cada clic bloquea ~12 ms en vez de ~200 ms con 776 nodos). El teclado escucha en todo el editor, no solo en el lienzo.

**Terminar edición** devuelve el resultado al diálogo como la versión **Editado a mano** ("Se hizo N cambios a mano"), re-chequeada a la misma escala. Es una versión aparte: no reemplaza al automático ni al original (sí a una edición a mano anterior). Queda marcada como **no elegida** hasta tocar **Usar el editado a mano**; si se cierra el diálogo sin elegirla, pregunta («Usar el editado a mano» / «Cerrar sin usarla»). Si el dibujo cambió de medida respecto de la versión de la que se partió (Diseño entero, tiradores, giro), el diálogo muestra **Medida nueva** y `FresaApplyOptions.customSize` avisa a quien la usa: en Revisión y Asignar SVG se guarda como `fabricationOverrideMm` (archivo y `ancho_mm`/`largo_mm` con esa medida, sin popup).

**VectorCraft**: se tomó la idea (el método de simplificación de su `pathops` es el de Schneider), no el código: se escribió en TypeScript para no sumar Rust/WebAssembly. Su editor (Rust/egui) no se puede reusar en la app.

## 4 ter. Corrección automática al vectorizar (✅ 2026-10-15, `chequeoFresa.ts`, `RevisionTab.tsx`)

Cada vector que entra a **Revisión** pasa solo por `autoCorregir` (en segundo plano, de a uno, cacheado por contenido + medida):

1. Chequeo de fresa a la medida con que se va a guardar.
2. Si hay lugares (`revisar`), `corregirSvg` (sección 4).
3. Siempre, `simplificarSinDeformar`: modelo editable (`editDoc.ts`) → `removeRedundant` → `simplifyDoc` con error **0,02 mm**; se re-chequea a la misma escala y se acepta solo si **no cambia la medida (±0,05 mm) ni empeora el chequeo**; si no, prueba **0,01 mm**; si no, no simplifica. Pide ahorrar al menos 5 % de nodos. Queda como operación `simplificar` ("Se simplificó de N a M nodos sin cambiar el diseño").

`corregirYSimplificar` es lo mismo sin el chequeo inicial; lo usa el botón **Corregir automáticamente** del diálogo en todas las pantallas (si la fresa ya llega, el botón dice **Simplificar nodos**).

**Elegir versión** (Revisión): `ReviewItem.originalSvg` guarda el vector como salió (o el cargado con «Cambiar») y `ReviewItem.fresaChoice` qué versión es `svg`: `original`, `auto` o `manual`. Si la automática cambió algo y todavía no se eligió, **queda elegida**, salvo en los sellos de **3 mm**, que nunca se modifican automáticamente (Q-VEC-016: se puede elegir a mano, pero no queda elegida sola ni se usa al «Confirmar todos»); la tarjeta muestra **Guardar: Original | Automático | A mano** y **Ver / editar** abre el diálogo con las versiones ya hechas: la automática (`initialFix`) y la última edición a mano (`initialManual`, guardada aparte en `ReviewItem.manual`: elegir Original o Automático no la borra; «Cambiar» sí). **Versiones separadas (2026-10-23)**: antes había una sola "corregida" y editar el original reemplazaba al automático; si se cerraba sin «Usar el corregido» la edición se perdía y quedaba el automático, y al reabrir no aparecía la edición. Ahora el diálogo tiene pestañas **Original / Automático / Editado a mano** (✓ en la elegida, `chosen`), la casilla **Qué cambia**, y un solo botón que usa, edita, descarga o descarta **la versión que se ve**. Confirmar guarda `svg`, leído del store en ese momento; mientras la automática corre, Confirmar espera (y **Confirmar todos** toma la automática de los que no tienen versión elegida). «Cambiar» deja el archivo nuevo como original **y elegido tal cual** (`fresaChoice: 'original'`, confirmado por el equipo 2026-10-20): la automática se calcula y se puede elegir, pero no lo reemplaza sola. La corrección automática y el diálogo trabajan siempre a la medida del pedido; la versión agrandada (último recurso) sigue siendo una decisión manual en el diálogo, y elegir Original o Automático vuelve a la medida del pedido.

## 4 quater. Herramientas del editor (✅ 2026-10-18, `editCorners.ts`, `unionPieces`)

- **Redondear vértices**: arrastrando el círculo dentro del vértice elegido (radio en vivo), con «Redondear vértice» o, para una pieza, «Redondear internos» (puntas blancas donde la fresa no entra; incluye ojos en forma de hoja de dos nodos). Arco circular exacto entre tramos rectos o curvos; si el radio no entra, el máximo posible.
- **Copiar / cortar / pegar / duplicar** (Ctrl+C/X/V/D, Ctrl+Shift+V en el mismo lugar), también entre sellos (se reescala a mm). Los agujeros de cada pieza se buscan **solo en su propio trazado** (`computePieces`): pegar una letra encima de otra (por ejemplo un «4» corrido 0,5 mm) ya no le pasa el agujero de la de abajo ni mezcla las dos.
- **Girar** (90° o libre) y **espejar**; **unir** lo que se pisa (Ctrl+G).

## 4 quinquies. Comparación con el original (✅ 2026-10-21, `comparacionOriginal.ts`, `originalOverlay.ts`)

Pedido del equipo: Vectorizer.AI borró el punto de algunas «i» y en la revisión no se vio. Ahora el vector se compara con la imagen que se vectorizó.

- **Máscara del original**: luminancia con umbral de Otsu (acotado 60–200), transparente = fondo; si el borde queda casi todo negro, se invierte (negativo).
- **Alineación** (`alignOriginal`): escala uniforme + corrimiento. Arranca de las cajas (ancho, alto y media) y busca la superposición máxima (F1) con una muestra de 4000 píxeles de tinta contra el vector rasterizado, en tres pasadas cada vez más finas. No depende del recorte, del achique en la hoja ni del «se achicó 3 %» de la corrección, y una pieza perdida en el borde no la corre. Con F1 < 0,6 queda «sin alinear» y no se afirma nada (vector rehecho a mano, otro diseño).
- **Diferencias** (`compararMascaras`), con tolerancias en mm (escala del chequeo de fresa): pieza del original cubierta < 35 % por el vector → **falta una pieza**; si es chica, redonda y tiene un trazo angosto debajo → **punto de una i** (con más de 4 piezas perdidas se considera un patrón —manchas, puntillado— y no se llama «punto de i»). Lo que queda afuera con 0,15 mm de tolerancia y tiene al menos 0,1 mm de grosor y 0,12 mm² → **falta una parte** o, al revés, **algo que no está en el original** (ojo tapado). Así no cuentan los bordes ni lo que corrige la fresa.
- No hay OCR: el «punto de i» se reconoce por la forma (punto + palito debajo), no leyendo la palabra.
- **Dónde**: chip violeta en cada tarjeta de **Revisión** («Falta un punto de i», «Puede faltar algo · N»; verde «Original» si coincide); clic → abre el editor. Confirmar (uno o todos) con diferencias pregunta antes. En el diálogo del chequeo, aviso «Comparado con el original» con **Ver**. En el **editor**, casilla **Original** (tecla O) con opacidad: la imagen en violeta debajo del vector (lo que se ve en color quedó afuera); marcas A, B… con **Ir a** y un panel que se actualiza al soltar cada cambio («No falta nada del original» cuando se arregla).
- Solo donde se conoce la imagen vectorizada: hoy **Revisión** (la imagen preparada de la hoja). Pedidos, Producción, Programas y Asignar SVG no pasan el original todavía.
- Rendimiento: ~0,5 s por vector en el navegador (en cola, de a uno); en el editor solo se recompara (~60 ms) 300 ms después de cada cambio.
- Prueba con 13 vectores reales guardados (2026-10-21): 8 OK, 2 sin alinear (vector distinto del base), y 4 con diferencias reales: punto de la i perdido en «Calandria Mall» y en «Piletón», manchas de la trucha de «Río Manso», y «MADERAS» corrido en RV Maderas.

## 5. Dónde aparece en la app

| Pantalla | Qué se ve | Qué se puede hacer |
|---|---|---|
| **Vectorización → Revisión** | Chip **Fresa OK / Fresa: N lugares** en cada tarjeta; resumen arriba ("N con lugares donde la fresa no llega"); **Guardar: Original \| Automático** con la corrección ya hecha (4 ter) | Elegir versión; abrir el chequeo con las versiones hechas, comparar (Original / Automático / Editado a mano + Qué cambia), editar la versión que se ve, **Usar el original / el automático / el editado a mano** (se guarda al Confirmar). **Confirmar** con problemas pide confirmación ("Revisar" / "Confirmar igual"); **Confirmar todos** ofrece "Confirmar solo los OK". |
| **Vectorización → Asignar SVG** | Chip por archivo una vez asignado a un sello (antes no se sabe la medida) | Igual que Revisión; "Confirmar asignaciones" avisa si alguno tiene problemas |
| **Pedidos / Producción** (celda Vector, clic derecho) | **Chequear fresa** en vectores SVG | Ver, corregir y **Guardar el corregido en el sello** (sube el SVG nuevo; la medida de fabricación no cambia; dispara el aviso `p1_sello_modificado` como cualquier cambio de vector) |
| **Programas** (hoja: botón **Fresa**; tarjeta: clic derecho → **Chequear fresa**) | Lista de los sellos del programa con su estado | Abrir cada uno, corregir y guardar en el sello (sin aviso p1: escribe directo `archivo_vector_preview`) |

⚠️ Si se corrige el vector de un sello que **ya está armado en Aspire**, el gadget en modo Actualizar no lo reimporta solo (lo reconoce por su marca y lo conserva). Hay que borrarlo del archivo y correr Actualizar eligiendo «reimportar», o usar Rehacer desde cero. El diálogo lo avisa.

## 6. Rendimiento

- ✅ (2026-10-17) **Aplanado a la medida real:** `computeReport` lee primero el SVG en grueso para conocer la escala de fabricación y después aplana las curvas a `flattenTolMm` (4 µm) **de esa medida**. Antes se usaba la medida declarada en el SVG (por ejemplo 1497 px ≈ 396 mm para un sello de 35 mm), que aplanaba ~11 veces más fino de lo necesario. En el logo real de Rockets Butchery: 13 021 → 5 454 puntos y 7,3 → 3,4 s. La corrección usa la misma tolerancia. Con el repaso por ganancia y la mesa analizando muchos sellos a la vez, la pestaña se quedaba sin memoria (Out of Memory); con 15 sellos reales, zonas activadas y Mecanizado ahora queda en ~100 MB.
- El paso de profundidad del repaso (`REPASO_DEPTH_STEP_MM`) es 0,10 mm: en Magui Lucero elige las mismas piezas que 0,05 a la mitad de costo.
- ✅ (2026-10-23) **Cuelgue de Clipper2 en el repaso:** al unir nivel por nivel la ganancia de la 0,2 (`fineGainRegion`), Clipper2 (`clipper2-ts` 2.0.1-18, y también 2.0.1) entra en un bucle que llena la memoria con algunos contornos encadenados. Pasó en Revisión con «ALQUIMIA» (50×6) a la escala exacta 0,0256584 mm/unidad (con 0,025658 andaba): la pestaña de Vectorización se rompía con *Out of Memory* (llega a 4 GB en ~14 s, así que cortar el worker por tiempo no alcanza). Se apareció al cambiar la escala del modo «pedido» al dibujo (corrimiento de 0,03 %), pero el problema es de la librería. Ahora las dos entradas de cada unión se limpian con `simplify(…, 0,5 µm)` antes de unir: el área no cambia y la cola real (6 vectores, 25 escalas alrededor de cada una) no se cuelga más.

- La geometría corre en un **Web Worker** (`fresa.worker.ts`, ~88 KB) para no trabar la pantalla; si el navegador no lo soporta, corre en el hilo principal.
- Análisis: 25–400 ms por vector real; corrección + re-chequeo: 0,2–8 s (hasta ~20 s en diseños con cientos de piezas), en el worker.
- Caché en memoria por contenido + medida + versión del algoritmo (`FRESA_ANALYSIS_VERSION`). **No se guarda nada en la base**: Programas recalcula al abrir el chequeo.

## 7. Límites conocidos

- Solo lee **SVG** (EPS/PDF/AI no).
- Perfiles finos: general (límites de marca: espacio 0,45 / ojo 0,70 mm, final 0,6 mm) y Alimento (referencia inferior 0,4, comparación adicional 0,5, final 0,6). La principal está separada: punta configurada 0,6 mm/15°, final 1,7/3 mm; el ≈1 mm de Alimento se usa como referencia principal. La calibración y certificación del recorte parcial siguen pendientes ([Q-VEC-011](../../14-open-questions/vectorizacion.md#q-vec-011), POL-085). AUD-PROG-005 conserva el hallazgo previo.
- Texto en arco: se mueve entero (radial o a lo largo del arco) o, poco, letra por letra. No se achica ni se gira ninguna letra; una pieza encajada entre dos aros sin lugar de ningún lado (p. ej. las estrellas de "Rockets Butchery") queda para editar a mano.
- No mira trazos negros demasiado finos (frágiles) ni el desbaste con la fresa grande.
- La lista puede ser larga en diseños con muchas líneas finas (p. ej. vetas de madera): son problemas reales con este criterio.

## Implementación relacionada

`src/lib/vectorizacion/{comparacionOriginal,originalOverlay}.ts`, `src/components/vectorizacion/shared/OriginalChip.tsx`, `src/lib/fresa/{editDoc,editTools,vcarveRelief,curveFit,config,pathData,svgShapes,geometry,analyze,layout,fix,moveSvg,engine,exportSvg,chequeoFresa,useFresaReport,guardarCorregido,textos,fresa.worker,workerProtocol}.ts`, `src/components/fresa/{FresaEditor,FresaChip,FresaCheckDialog,FresaViewer,FresaVectorDialog,FresaProgramaDialog}.tsx`, integración en `RevisionTab.tsx`, `AsignarTab.tsx`, `pedidos|produccion/Table/cells/CellVector.tsx`, `ProgramCardDesign.tsx`, `ProgramContextMenu.tsx`. Tests: `src/lib/fresa/fresa.test.ts`. Dependencia: `clipper2-ts` (BSL-1.0).
