# 10. Comercial

[← Volver al índice](README.md)

Se llega desde **Comercial** en el menú (antes se llamaba *Comercial Web*). Arriba hay dos botones para cambiar de página: **Dashboard** y **Tienda web**. El número rojo del menú cuenta los pagos web nuevos desde la última vez que entraste.

## Dashboard

Una hoja para entender qué pasa con las ventas y decidir. Arriba se elige el período: **Este mes**, **Mes anterior**, **7 días** o **30 días**, y **Actualizar** vuelve a traer los datos.

Todo entra en una pantalla:

| Parte | Qué muestra |
|---|---|
| **Fila de arriba** | Facturado (con ticket promedio y la línea de ventas por día), gastos a hoy, resultado, lo gastado en publicidad de Meta, **publicidad por pedido** (cuánta pauta cuesta cada venta), chats nuevos (cuántos compran y la línea de chats por día), Francisco (lo que costó en el mes y cuánto sale cada chat en que participó) y la conversión de la web. |
| **En qué se va la plata** | Torta con sueldos y fijos, fabricación, publicidad, automatizaciones y el resto, con monto y porcentaje. Debajo, el gasto de Francisco por rubro y cuántos de sus chats compraron. En el mes en curso los sueldos y fijos se cuentan en proporción a los días hábiles que pasaron, como la «Ganancia a hoy» de Economía. |
| **Pauta por campaña** | Gasto **con IVA** (Meta lo muestra sin IVA: acá es lo que se paga de verdad), chats, costo por chat, compras, costo por compra, vendido, retorno (vendido ÷ gasto) y **Aporte** (vendido − fabricación − pauta): lo que deja cada anuncio para pagar sueldos y fijos. El retorno sale **verde** si el anuncio deja aporte y **rojo** si no. Arriba, la cuenta del mes: *pauta aporta + resto de ventas − sueldos y fijos = resultado* (el mismo de Economía). La campaña que más gasta aparece abierta; tocando otra se ven sus anuncios (punto verde = activo). **Activos** deja solo lo que está corriendo.
| **Para mirar** | Frases cortas: el anuncio más eficiente, el que más gastó sin compras, cuántos chats mandan un solo mensaje y quién vende mejor. |
| **Embudo de la web** | Visitantes → muestras → checkouts → ventas, con el porcentaje de cada paso. |
| **Chats según de dónde llegan** | Para anuncios, web y directo, dos barras: **cómo terminan** (1 mensaje, 2–3, charló, mockup, compró) y **quién atiende** (Francisco, mitad y mitad, los chicos). |
| **Quién vende mejor** | Qué porcentaje de los chats compra según quién los atendió. |

Cómo se cuenta:
- Un chat lo atendió **Francisco** si 8 de cada 10 respuestas nuestras (o más) las mandó él; **los chicos**, si 8 de cada 10 son de ustedes; si no, **mitad y mitad**. Los mensajes automáticos (plantillas) no cuentan.
- Un chat **compró** si hay un pedido de venta con el mismo teléfono desde que empezó a escribir (los web, solo si están pagados).
- En la pauta, las **compras de un anuncio** son los pedidos del período de clientes que entraron por ese anuncio en los 28 días anteriores a comprar.
- Hay datos de WhatsApp desde el 19/10/2026.

## Tienda web

Muestra todo lo que pasa en la **tienda web**: visitas, muestras, compras, pagos pendientes y clientes. Desde acá se **confirman los pagos por transferencia** de la web, se contacta a potenciales clientes y se siguen los mensajes automáticos.

### Arriba de todo

- **Período**: **Últimos 7 días**, **Últimos 30 días**, **Últimos 90 días** o **Personalizado** (**Desde** / **Hasta**).
- Origen: **Solo web**, **Solo app** o **Todos**.
- **Exportar**: baja la lista de potenciales en CSV.

### Pestañas

### Potenciales

Tres listas:

| Lista | Qué es | Qué hacer |
|---|---|---|
| **Pagos pendientes** | Compras web confirmadas sin pago cerrado (por ejemplo, transferencias con comprobante) | **Confirmar el pago** (ver abajo) |
| **Muestras sin compra** | Gente que generó una muestra en la web y no compró | El bot les escribe solo ~10 minutos después. Si querés forzar el mensaje, tocá el ícono del **avión** |
| **Contacto sin muestra** | Dejaron sus datos en la web pero no pidieron muestra | Contactarlos si corresponde |

Se puede filtrar por país y buscar por nombre o teléfono.

Otras acciones en cada fila:
- **Enviar mensaje comercial por WhatsApp** (avión): manda el mensaje automático de contacto.
- Ícono de WhatsApp: abre el chat para escribirle vos.
- **Papelera** (**Excluir de Comercial**): para pruebas o registros que no sirven. Deja de aparecer, no cuenta en las métricas y los mensajes automáticos lo saltean.

La columna **Prioridad** (caliente, tibio, frío) no se usa.

### Confirmar un pago de la web

Cuando un cliente de la web pagó por transferencia:

1. En **Pagos pendientes**, abrí **Confirmar pago y crear pedido**.
2. Mirá la **Muestra al cliente** y el comprobante. Si dice que **no hay comprobante**, confirmá solo si verificaste el pago por otro medio.
3. **Diseño**: el nombre con el que va a figurar en Pedidos y Producción. Completalo si quedó vacío.
4. **Monto de la seña recibida**: revisalo. En la web la seña es **$30.000**.
5. Tocá **Confirmar pago**.

🤖 El pedido pasa a ser un pedido válido: aparece en **Pedidos** y **Producción**, al cliente le llega la confirmación por WhatsApp y se registra la venta para la publicidad de Meta.

### Resumen

Gráficos del período: **Embudo de conversión** (del tráfico a la venta pagada), **Contactos vs ventas**, **Visitantes / día**, **Muestras / día**, **Ventas web / día**, **Materiales solicitados**, **Estados de pago web** y el **KPI estrella** (cuántas muestras terminadas se convirtieron en venta).

### Seguimientos

El mensaje automático de **recompra**: a los clientes que compraron **una sola vez**, hace **2 meses o más** y ya recibieron su envío, se les escribe para ofrecerles volver a comprar. Una vez por cliente.

- Muestra **Elegibles restantes**, **Enviados hoy**, **Últimos 7 días**, **Últimos 30 días** y el **Próximo automático** (lunes a viernes 12:26, hora Argentina; 10 clientes por día).
- **Historial de seguimientos**: a quién se le mandó y cuándo.
- Se puede mandar un lote a mano.

### Tráfico

Visitas de la tienda web: **Page views**, **Clicks WhatsApp**, **Formularios enviados**, **Páginas más visitadas**, **Top campañas (UTM)** y **Eventos recientes**.

### Clientes

**Directorio de clientes web**: personas que usaron la tienda, con su **Etapa** (solo contacto, con muestra, checkout, comprador, recurrente), cantidad de **Mockups** y **Compras**, **Valor total** y **Última actividad**. Clic en un cliente: **Detalle del cliente** con su recorrido (contacto, muestra, checkout, pedido, pago).
