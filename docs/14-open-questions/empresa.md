# Preguntas abiertas: la empresa

Surgen de comparar la visión del dueño en Notion ("La Empresa", 2023–2026) con la realidad actual. Contexto en [la-empresa.md](../00-overview/la-empresa.md).

<a id="q-emp-001"></a>
### Q-EMP-001
- **Módulo**: Empresa / visión · **Estado**: documentada (2026-09-29, entrevista)
- **Pregunta**: ¿Qué sigue vigente de la visión, misión, valores, clientes objetivo (perfiles Cuero H, Madera H, Cuero M) y de la hoja de ruta de Notion? ¿Qué cambió desde que se escribió?
- **Por qué importa**: los agentes usan este documento para evaluar mejoras; si la visión cambió, van a optimizar hacia un objetivo viejo.
- **Evidencia**: Notion "La Empresa" (última edición abril 2026, contenido principal 2023–2024).
- **Impacto**: alto.
- Respuesta: No estoy seguro, claude podes ir haciendome las preguntas que necesites para definirlo.
- Definido en entrevista (2026-09-29):
  - **Visión**: se mantiene la parte del cliente y se suma la mirada interna (fábrica-estudio de diseño, lugar donde la gente joven aspire a trabajar).
  - **Misión**: se mantiene y se suma el equipo (que crece, aprende y se enorgullece de lo que hace).
  - **Valores**: se mantienen los cinco de Notion y se suman Diseño y estética, Vanguardia y tecnología, Orgullo por lo que hacemos y Equipo.
  - **Clientes**: los perfiles de Notion siguen vigentes.
  - **La historia que contamos**: sigue siendo el mensaje central.
  - **Meta de tiempo**: 72 h desde el sello confirmado hasta listo para enviar; 48 h como aspiración.
  - **Resina**: abandonada.
  - **Prioridades próximos meses** (sin orden): terminación premium, sellos 3D, medir tiempos, canales nuevos.

<a id="q-emp-002"></a>
### Q-EMP-002
- **Módulo**: Empresa / catálogo · **Estado**: documentada (2026-09-29)
- **Pregunta**: En Notion figuran clisés estándar, rodillos de trama, chapas, pins 2D/3D, diges, stickers de bronce, sellos estándar (patrios, fútbol), calentador eléctrico, máquina de estampar y una línea de sellos de resina. Alcohn AI no modela ninguno. ¿Se abandonaron, se venden por fuera de la app o siguen pendientes?
- **Impacto**: medio (define si la app tiene que soportar otros productos).
- Respuesta: Clises estandar hicimos algunos, los dejamos en la web pero tampoco le hemos dado tanta vola. Si hemos publicitado el escudo nacional, el sol de mayo y el esucdo de la Afa. Tambien escudos de Boca y River. El calentador electrico ya lo hicimos. Lo mismo con la base para la remachadora. Diges, pins, stickers no, y no es algo que nos interese. Hicimos algunos sellos macho y hembra, nos falta uno que sea mas modelado 3d con distintos niveles no como los de ahora que son rectos. Estuvimos investigando un poco los 3d.

<a id="q-emp-003"></a>
### Q-EMP-003
- **Módulo**: Producción / calidad · **Estado**: documentada (2026-09-29)
- **Pregunta**: La táctica define un estándar de terminación: mecanizado en ambas caras, lijado y pulido completo sin marcas, trasera con la marca Alcohn y la inicial de quien hizo el sello, mango y varilla propios. ¿Cuánto de esto se cumple hoy?
- **Impacto**: medio (manual de producción y control de calidad).
- Respuesta: El mecanizado en ambas partes todavia no lo hemos implementado. El pulido tampoco. Mangos y varillas siguen estandar. Es algo que me sigue interesando igualmente.

<a id="q-emp-004"></a>
### Q-EMP-004
- **Módulo**: Empresa / competencia · **Estado**: documentada (2026-09-29)
- **Pregunta**: ¿Sigue vigente el análisis de competencia de 2023 (ArteGrab, MicromGrab, Axis Branding Iron, Hanko, Distylo)? ¿Hay competidores nuevos? ¿Cómo estamos en precio?
- **Impacto**: bajo.
- Respuesta: Esos siguen siendo los principales. No somos los mas caros pero estamos un poco por arriba de la media de precio.

<a id="q-emp-005"></a>
### Q-EMP-005
- **Módulo**: Empresa / confianza y canales · **Estado**: documentada (2026-09-29)
- **Pregunta**: ¿Se emite factura? ¿Hay ficha de Google y se piden reseñas a los clientes? ¿Se vende en MercadoLibre? ¿Hay revendedores o acuerdos con escuelas, profesores o influencers?
- **Por qué importa**: varios son candidatos a automatizar desde Alcohn AI (por ejemplo, pedir reseña al enviar el seguimiento).
- **Impacto**: medio.
- Respuesta: Hacemos Factura C. Estamos viendo de pasarnos a responsables inscriptos. Hariamos Factura A en ese caso. Es algo que estamos viendo. Se envia factura unicamente cuando nos piden. Hay ficha en google con 100 reseñas, se le piden cuando nos mandan que estan contentos, no se les manda a todos (por las dudas). En mercadolibre estan las publciaciones pero sin publicidad. Casi que no se vende por ahi. No hay revendedores, ni acuerdos, y casi nada con influencers.

<a id="q-emp-006"></a>
### Q-EMP-006
- **Módulo**: Producción / tiempos · **Estado**: documentada (2026-09-29; actualizada 2026-10-01)
- **Pregunta**: La visión fija 48 h desde el sello confirmado hasta listo para enviar y despachos al menos 2 veces por semana. ¿Cuál es la meta real hoy? ¿Se quiere medir en la app? (Hoy no se guarda cuándo un sello entra a Haciendo o Hecho.)
- **Evidencia**: `estado_historial` registra cambios de `estado_fabricacion`/`estado_venta`/`estado_envio`/`estado_orden`/`estado_vectorizacion` con `changed_at` (sin quién). No hay pantalla de métricas; `ordenes.seguimiento_enviado_at` mezcla fabricación con espera de pago y datos.
- **Impacto**: medio.
- Respuesta: No creo que estemos cumpliendo con lo de las 48hs pero tampoco lo trakeamos. Se hacen envios casi todos los dias.
- Nota (2026-10-01): se empezó a registrar también `estado_vectorizacion` en `estado_historial` para poder medir BASE→VECTORIZADO; sigue sin UI de tiempos.
- Definido (2026-12-19): para mostrar el atraso en el generador de programas, las 72 h se cuentan **desde la fecha de venta** (`sellos.fecha`) y en **días hábiles** (3 hábiles; lunes a viernes sin la tabla `feriados`). Se ve al elegir un sello en la mesa (`productionLateDays` en `src/lib/programas/mesa.ts`).

<a id="q-emp-007"></a>
### Q-EMP-007
- **Módulo**: Empresa / marketing · **Estado**: documentada (2026-09-29)
- **Pregunta**: ¿Se hicieron los regalos a clientes referentes planificados en enero de 2026? ¿Sigue la iniciativa?
- **Impacto**: bajo.
- Respuesta: No se hicieron regalos ni se han planificado.

<a id="q-emp-008"></a>
### Q-EMP-008
- **Módulo**: Empresa / organización · **Estado**: documentada (2026-09-29)
- **Pregunta**: ¿Quién hace hoy redes sociales, contenido y publicidad? ¿Dónde está el taller (¿Mar del Plata?) y cuál es el horario de atención?
- **Impacto**: bajo (manual de empleados, contexto).
- Respuesta: Un poco yo (julian moreno) y otro poco Julian Bobasso. Yo me encargo mas de los videos profundos y juli de las hisotrias y contenido mas rapido hecho con el celu.
- Respuesta (ubicación y horario): Mar del Plata, oficina en Alberti 1254. Horario flexible: cada uno cumple su jornada (en general 8 h) en el horario que quiera; hacia afuera se comunica de 9 a 16 h.

<a id="q-emp-009"></a>
### Q-EMP-009
- **Módulo**: Empresa / personas · **Estado**: documentada (2026-09-29)
- **Pregunta**: ¿Qué significa en concreto que Alcohn sea "un lugar donde la gente quiera trabajar"? Por ejemplo: autonomía, aprendizaje y crecimiento, herramientas y espacio de trabajo, sueldo y estabilidad, ambiente, orgullo por el producto, horarios. ¿Qué es lo más importante y qué falta hoy?
- **Por qué importa**: es la visión vigente (2026-09-28); sin criterios concretos no se puede usar para decidir mejoras.
- **Impacto**: alto.
- Respuesta: Un lugar donde la gente joven aspire a trabajar aca. Por las condiciones, que sea un lugar relajado, donde uno disfruta venir. Un gran ambiente, donde se premie la creatividad y la innovacion. Que se puedan hacer tareas en equipo, donde todos sean parte, que cada uno importe, que aprendan y se desarrollen. Algo asi, no lo tengo muy en claro. Pero va por ahi. Flexibilidad. Y orgullo por lo que hacemos.

<a id="q-emp-010"></a>
### Q-EMP-010
- **Módulo**: Empresa / escala · **Estado**: documentada (2026-09-29)
- **Pregunta**: ¿Qué significa "transformarse en una fábrica"? ¿Más volumen del mismo producto, más máquinas, más personas con roles separados, más líneas de producto (las del catálogo de Notion)? ¿Hay un horizonte o una escala objetivo?
- **Por qué importa**: define hacia dónde tiene que crecer Alcohn AI (por ejemplo, separar vectorización de operación de máquinas, manejar varios operarios, medir tiempos por etapa).
- **Impacto**: alto.
- Respuesta: Un lugar mas grande, mas maquinas, mas volumen, mas empleados. siemrpe con los valores antes comentados como faro. No una fabrica gris, sino una fabrica con caracter de estudio de diseño y creatividad.
