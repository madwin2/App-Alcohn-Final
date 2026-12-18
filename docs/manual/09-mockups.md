# 9. Mockups

[← Volver al índice](README.md)

El **Generador de Mockups** es un editor para armar la muestra del cliente: cargás el logo, lo retocás como en Photoshop hasta que la fresa pase por todos lados, y la app arma las imágenes en **cuero** y **madera** con **medidas y precios**. Se llega desde **Mockups** en el menú.

La idea: que lo que aprueba el cliente **ya se pueda mecanizar**, así después no hay que tocar el logo en Vectorización ni en Aspire.

## La pantalla

- Arriba, el **editor**. Cada muestra es una **pestaña** (podés tener varias abiertas, una por cliente; **+** abre otra). Si recargás la página, siguen ahí.
- A la izquierda, las **herramientas**; al medio, el **logo**; a la derecha, los **datos**, las **medidas** y el **chequeo de fresa**.
- Abajo (rueda del mouse fuera del editor, **Av Pág** o **Historial**), el **Historial** de todas las muestras (de la app y de la tienda web), con buscador. Clic derecho sobre una muestra: **Abrir en el editor**, **Descargar archivo base** o **Descargar archivo optimizado**.

## Hacer una muestra

1. **Cargá el logo**: arrastralo, pegalo con **Ctrl+V** o tocá **Elegir imagen**. Sirve un PNG exportado de Photoshop con fondo transparente (el color no importa) o cualquier imagen con fondo liso. Si el logo es claro sobre fondo oscuro, la app lo da vuelta sola; si no, **⋯ → Invertir**.
2. Completá **Nombre** (si lo dejás vacío, la IA sugiere uno), **WhatsApp** y **Material** (**Cuero**, **Madera** o **Ambos**). El WhatsApp queda guardado con la muestra, pero **por ahora no se le manda nada al cliente**: mandale las imágenes vos desde el WhatsApp de la empresa.
3. Elegí las **medidas**: **4 · 6 · 8** (lado largo de 4, 6 y 8 cm) o **Ancho** con un número (cotiza ese ancho, 1 cm menos y 1 cm más). Tildá las que van en el mensaje.
4. Mirá el **chequeo de fresa**: cada medida dice **sale bien**, cuántos problemas **graves** tiene y cuántos **se notan**. Tocá una medida para ver sus problemas en el logo: **rojo** = grave (cambia lo que se lee, por ejemplo una e que se ve como c), **amarillo** = se nota pero se lee. Abajo dice **Sin graves desde X cm**: desde esa medida el logo sale sin problemas graves tal como está.
5. **Corregí** lo que haga falta (ver herramientas). El chequeo se actualiza solo a medida que editás.
6. Tocá **Generar mockup**. Si a alguna medida tildada le quedan graves, te avisa: corregilo, destildá esa medida o tocá **Generar igual**.
7. Aparecen las imágenes en cuero y madera (clic para abrirlas) y la muestra queda en el Historial. **Nueva muestra** abre otra pestaña.

## Herramientas

| Herramienta | Tecla | Para qué |
|---|---|---|
| **Mover** | V | Arrastrar lo seleccionado. Sin selección, mueve la vista; un clic en un círculo del chequeo lo marca. |
| **Rectángulo** / **Lazo** | M / L | Seleccionar una parte (una letra, una línea de texto) para moverla, borrarla (**Supr**) o engrosarla/afinarla. Adentro de la selección también se arrastra. Flechas: mover de a un poquito (Shift: más). **Esc** deselecciona. |
| **Pincel** / **Goma** | B / E | Pintar o borrar. El tamaño está en **mm del sello** (el número debajo; **[** y **]** lo cambian). Con **Alt** apretado, el pincel borra y la goma pinta. Con una selección, solo pinta adentro. |
| **Mano** | H o Espacio | Mover la vista. La **rueda** hace zoom; **0** muestra todo. |
| **Engrosar / Afinar** | | Engrosa o afina 0,05 mm todo el logo (o lo seleccionado). **Afinar** abre espacios y ojos sin tocar los trazos finos. |
| **Ojo** | F | Mostrar u ocultar el chequeo. |
| **Original de fondo** | | Ver el logo que mandó el cliente, transparente, debajo. |
| **⋯** | | **Limpiar con IA** / **Simplificar con IA** (desde el original), **Invertir**, **Volver al original**, **Cambiar el logo**, **Descargar dibujo** (PNG para seguir en Photoshop). |

**Ctrl+Z** deshace y **Ctrl+Y** rehace (también lo que hizo la IA).

## Cómo corregir lo más común

- **Letras que se pegan**: seleccioná una letra con el lazo y movela un poco con las flechas, o probá **Afinar**.
- **Hueco que se tapa** (el ojo de una e, a, o): con la goma chica agrandá el ojo, o **Afinar** esa letra seleccionada.
- **Letra demasiado chica**: a esa medida no se lee. Agrandá esa parte (o el texto chico) o vendé una medida más grande: mirá **Sin graves desde X cm**.

## Muestras de la tienda web

Los clientes también pueden generar muestras en la tienda web. Aparecen en el Historial y en [Comercial](10-comercial.md). A esos clientes el bot les escribe solo unos 10 minutos después si no compraron.
