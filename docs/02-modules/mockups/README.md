# Generador de Mockups

> Ruta: `/mockups` · Página: `src/app/mockups/index.tsx`, editor en `src/app/mockups/editor/` · Chequeo de fresa por píxeles: `src/lib/fresa/raster/` · Servicio: `src/lib/supabase/services/mockupSolicitudes.service.ts` · Pipeline: `src/lib/utils/mockupPipeline.ts`, `mockupPythonLikeEffects.ts` · API: `api/optimize-logo.js`, `api/simplify-logo.js`, `api/suggest-mockup-name.js`, `api/mockup-web.js` (puente al generador de la web)
> Workflow: [WF-09](../../03-workflows/WF-09-mockup-y-contacto-comercial.md)

## Propósito

✅ Uso confirmado: los vendedores lo usan para hacer **muestras rápidas** en lugar de Photoshop: el cliente manda un logo, la app devuelve la muestra con medidas y precios y se la mandan al cliente cuando se confirma (Q-MOCK-002).


✅ Herramienta de **ventas**: a partir del logo de un potencial cliente, generar imágenes de cómo quedaría el sello marcado en **cuero** y en **madera**, con una **cotización** para varias medidas, y mandárselas por WhatsApp. La misma tabla (`mockup_solicitudes`) la usa el **generador de muestras de la tienda web** (`origen='web'`).

## Pantalla (✅ desde 2026-12-18, [ADR-032](../../13-decisions/ADR-032-editor-de-muestras-con-chequeo-de-fresa.md))

- Arriba, el **editor de muestras** (`MuestrasWorkspace.tsx`): pestañas (hasta 8 muestras abiertas), herramientas a la izquierda, lienzo al medio y panel a la derecha. Abajo, el **Historial** con búsqueda (igual que antes).
- **Cargar**: arrastrar, Ctrl+V o «Elegir imagen». `inkImport.ts` lleva la imagen a **cobertura de tinta** (0 papel – 255 tinta): con fondo transparente manda la transparencia (el color no importa; el blanco opaco adentro cuenta como papel); sin transparencia, el fondo es el color del borde y la tinta lo que se aleja de él (Otsu), así anda igual con logos claros sobre fondo oscuro. El documento se lleva a 2000–4000 px de lado largo con un margen.
- **Herramientas** (`inkOps.ts`, `inkDoc.ts`, `MuestraCanvas.tsx`): mover (V), selección rectangular (M), lazo (L), pincel (B), goma (E), mano (H / Espacio). Pincel y goma en **mm del sello** ([ y ]); Alt alterna. Con selección, el pincel pinta solo adentro y las flechas mueven 1 px (Shift: 10). Lo movido se suelta solo a los 0,9 s quieto. Engrosar/Afinar 0,05 mm (todo o lo seleccionado); al afinar no se tocan los trazos finos lejos de una parte gruesa (como la corrección de vectores, `MIN_BLACK_WIDTH_MM`). Invertir (logo en negativo, borra el fondo que toca el borde), Volver al original, Cambiar el logo, Descargar dibujo (PNG transparente), Limpiar/Simplificar con IA (desde el original; se deshace con Ctrl+Z). Deshacer/rehacer por parches (60 pasos). **Texto, Forma y Pluma** (`objetos.ts`, `ObjetoBar.tsx`, `fuentes.ts`): se arman como objeto editable (azul) y al aplicar se rasterizan en la cobertura (pinta = máximo, borra = mínimo); texto recto o en arco arriba/abajo (radio al medio de las letras, alto = alto de mayúsculas en mm del sello), fuentes de Google Fonts, de la computadora (`queryLocalFonts`) o subidas (`FontFace`). **Colores** (`colores.ts`, `ColoresPanel.tsx`): k-medias sobre el original (hasta 8 colores), cada uno a negro o blanco; la tinta sale de la distancia al negro y al blanco más cercanos (borde suave). **Empezar en blanco**: hoja 3:2 sin logo.
- **Chequeo de fresa** (`src/lib/fresa/raster/`): a cada una de las tres medidas, en un Web Worker, 350 ms después del último cambio. Se **pinta** lo que la fresa no saca (rojo grave, naranja se nota), sin círculos; el lugar elegido en la lista lleva un recuadro punteado y zoom. Por medida se muestra **«se rellena X %»**: la parte del dibujo que la fresa no saca (`rellenoPct`), que **baja al agrandar** — la cantidad de lugares puede subir, porque a medida chica muchos detalles se juntan en una sola mancha (caso trompeta, 2026-12-18). «Sin graves desde X cm» busca (de a 0,5 cm, hasta 15 cm) desde qué lado largo sale sin graves. Ver [chequeo de fresa § píxeles](../vectorizacion/chequeo-de-fresa.md#chequeo-por-píxeles-mockups-2026-12-18).
- **Panel**: Nombre, WhatsApp; **Materiales** (12, del generador de la web: cuero, madera, cuerina, cartón kraft y gris, cerámica, lacre, jabón, pan, fruta, hielo, chocolate) y **En productos** (27: billetera, tabla de picada, taza…; `catalogoMuestras.ts`, ids iguales a los de la web); Medidas «4 · 6 · 8» (lado largo) o «Ancho» a medida (ancho −1, ancho, +1 cm), con precio, resultado de fresa y casilla de envío; lista de lugares; botón Generar.
- **Capas** (`capas.ts`, `CapasPanel.tsx`): texto, forma y pluma quedan como objetos vector en `Tab.capas` (de abajo hacia arriba), cada uno con su escala `ppm` (píxeles por mm al crearlo: la capa queda fija en el dibujo aunque cambie la medida; la barra muestra los mm a la medida actual). El **dibujo compuesto** (`componer`: base + capas visibles; pintar = máximo, borrar = mínimo) es lo que se chequea, se muestra y se guarda. Elegir (lista o clic con la herramienta), ocultar, subir/bajar, pasar al dibujo, borrar. Deshacer **combinado** dibujo + capas (`PasoHist`). Se guardan en el borrador (IndexedDB).
- **Ver muestra** (`MuestraVista.tsx`, `muestrasVivas.ts`): en el centro, la imagen elegida en grande y una tira con todas; se piden al generador de la web al entrar y 0,6 s después de cada cambio (dibujo, medida, materiales), de a 4, primero la que se mira, con caché por versión del dibujo + medida (hasta 48 imágenes). Productos: vista instantánea con la foto del producto de la web y el logo encima a la medida (`src/lib/mockupWeb/products.ts`, **copia** del archivo de la web) mientras llega la real.
- **Borradores** en IndexedDB (`alcohn-muestras`, `muestrasStore.ts`): cada muestra abierta vuelve al recargar, en la misma computadora.
- Historial, clic derecho: **Abrir en el editor** (carga el optimizado, o el original si no hay), Descargar base, Descargar optimizado.

## Flujo al generar (✅ `generarMuestra.ts`)

```mermaid
stateDiagram-v2
  [*] --> procesando: «Guardar muestra a <medida>» (crea la solicitud, origen app)
  procesando --> completado: original + dibujo subidos → medición → cotización → imágenes del generador de la web
  procesando --> error
  completado --> [*]: queda en el historial (envío por WhatsApp apagado, Q-MOCK-004)
```

1. **No se bloquea por graves** (decisión de Julián, [Q-MOCK-003](../../14-open-questions/comercial-web.md#q-mock-003)): las imágenes se arman con el dibujo **«como sale»** a la medida marcada en la lista (`machinedCoverage`: los lugares **graves** quedan negros; lo que «se nota» y los rincones chicos quedan como están dibujados, decisión de Julián 2026-12-18: lo naranja es solo aviso).
2. INSERT `mockup_solicitudes` (`estado='procesando'`, `omitir_analisis=true`, `creado_por`).
3. Sube el original (`original.<ext>`) y el **dibujo del editor** como `optimizado.png` (negro sobre blanco) al bucket `foto`. Nombre sugerido por IA si está vacío.
4. Medición del trazo (`logo_trazo_*`) y `medidas_cotizacion_json` con las medidas tildadas. `validacion` guarda `editor: true`, `uso_ia` y `chequeo_fresa` (graves / se nota por medida; −1 si no estaba listo).
5. Imágenes: las ya armadas en «Ver muestra» (las que falten se piden). Original, dibujo, imágenes, nombre sugerido y medición van **en paralelo** y la solicitud se actualiza una sola vez. Generador de muestras de la web (repo «Alcohn Web», `POST /api/mockups/generate` por material y `/api/mockups/product` por producto, con la medida elegida), de a tres a la vez, por el puente `api/mockup-web.js` (sesión aprobada; base `MOCKUP_WEB_URL`, por defecto `https://www.alcohnsellos.com`). Se suben a `foto/mockups/solicitudes/<id>/material_<id>.jpg` / `producto_<id>.jpg` (+ `_detalle.jpg`); cuero y madera también a `mockup_cuero_url` / `mockup_madera_url`; todas a `validacion.muestras` (`tipo`, `id`, `label`, `url`, `zoomUrl`, `noEntra`) con `validacion.muestras_medida`. Si alguna falla sigue con las demás y avisa. `completado`. ⚠️ Desde 2026-12-18 el editor **no** llama a `notifyMockupsReadyWhatsApp` (constante `ENVIAR_POR_WHATSAPP = false` en `generarMuestra.ts`): el WhatsApp solo se guarda ([Q-MOCK-004](../../14-open-questions/comercial-web.md#q-mock-004)).

Antes (hasta 2026-12-18) había cuatro tarjetas con validación (`validateLogoForMockup`), limpieza con IA automática y un paso «pendiente de aprobación». Ese recorrido ya no se usa desde la app; la web sigue con el suyo.

## Versiones (✅ 2026-12-18)

Cada «Guardar» es una fila nueva de `mockup_solicitudes` (nunca se actualiza una guardada) con, en `validacion`: `muestra_id` (id de la versión 1; agrupa), `version` (1, 2, 3…), `version_de` (la versión de la que se partió) y `proyecto` (`json_url` = `proyecto.json` con tamaño, `placement`, capas y datos; `base_url` = `base.png` con el dibujo de píxeles sin capas). Las muestras de antes no tienen esos campos: son su propia versión 1. «Abrir en el editor» carga el proyecto si existe (si no, el dibujo optimizado) y liga la pestaña a la muestra (`Tab.origen`), así guardar hace la versión siguiente (`proximaVersion`). `versiones.ts` lista las versiones (`id = X` o `validacion->>muestra_id = X`) con el nombre de quien la hizo (`solicitudes_registro`); `VersionesPanel.tsx` las muestra.

## Relación con pedidos

✅ `sellos.mockup_solicitud_id` y `ordenes.mockup_solicitud_id` vinculan un pedido al mockup de origen. Si la base de un sello viene de un mockup web, la imagen puede estar en buckets privados (`mockups-web`, `logos-web`) y se descarga con URL firmada.

## Datos en vivo

8.876 solicitudes: 2.228 web completadas, **6.271 web en `procesando`**, 344 app completadas, 231 pendientes de aprobación, 5 error. Análisis (2026-09-28) de las ~6.300 web en `procesando`: **~84 % no tiene ningún archivo** (abandonos antes de subir el logo) y **~16 % tiene archivo pero ningún mockup generado** y casi sin contacto (abandono durante la generación o falla); ninguna tiene mockup. Confirmar en el repo de la web si `procesando` se crea al abrir el generador ([Q-MOCK-001](../../14-open-questions/comercial-web.md#q-mock-001)).

## Automatización comercial asociada

✅ Trigger `trg_schedule_contacto_comercial_mockup`: cuando un mockup **web** queda `completado` o `pendiente_aprobacion`, programa un contacto comercial a los **10 minutos** (`metadata_web.contacto_comercial_eligible_at`). El cron cada 2 min lo envía (ver [comercial](../comercial/README.md#automatizaciones)).

## Riesgos

- Las imágenes dependen de que la web esté arriba (el generador corre en su servidor). Si se cambia o se suma un material o producto en la web, actualizar `catalogoMuestras.ts`.

- Endpoints `/api/optimize-logo`, `/api/simplify-logo`, `/api/suggest-mockup-name` sin autenticación (costo OpenAI) → [AUD-SEC-004](../../audits/seguridad.md#aud-sec-004).
