# ADR-033 · La app en el celular

**Fecha:** 2026-12-24 · **Estado:** implementada en código · **Fuente:** pedido de Julián («optimizar la versión mobile, la web dejarla igual»)

## Contexto

La app estaba pensada para escritorio. En el celular el menú lateral ocupaba lugar, las tablas obligaban a deslizar de costado, el Inicio dependía de la rueda del mouse y muchas acciones estaban solo en el clic derecho.

## Decisión

- «Celular» es todo ancho **menor a 768 px**. Desde 768 px la app se ve igual que antes.
- Los estilos móviles usan solo el prefijo `max-md:` o consultas de medios. Los cambios de estructura usan `useIsMobile()`.
- Navegación: barra inferior (`MobileNav`) en lugar del menú lateral, con los mismos permisos.
- Pedidos y Producción: tarjetas (`OrderCardsMobile`, `ProductionCardsMobile`) que reutilizan las celdas de la tabla, para no duplicar lógica.
- El clic derecho se reemplaza por **⋯** en las tarjetas y por un toque en el historial de Mockups.
- Programas en el celular sigue siendo para consultar (ADR-027). Los sellos se suman con **+**, no arrastrando desde la cola.

## Alternativas descartadas

- Una app o rutas aparte para el celular: duplica pantallas y reglas.
- Achicar las tablas: no entran los datos ni los botones.

## Consecuencias

- Una columna o acción nueva en Pedidos o Producción hay que revisarla también en las tarjetas.
- Las tablas de Envíos y Stock no pasan a tarjetas: se deslizan de costado.
- La extensión de WhatsApp (panel angosto) también toma los estilos `max-md:`.
