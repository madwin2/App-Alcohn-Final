import {
  AlertTriangle,
  Archive,
  Trash2,
  Bell,
  FileText,
  Filter,
  Flag,
  Gift,
  Layers,
  Link2,
  Lock,
  MessageCircle,
  HeartHandshake,
  MousePointerClick,
  Package,
  Ruler,
  RefreshCw,
  Search,
  Smartphone,
  Type,
  Truck,
  Unlock,
  Upload,
  BookOpen,
  WalletCards,
  UserCircle,
  CalendarDays,
  ListTodo,
  ShoppingBag,
  Target,
  Pin,
  BarChart3,
  Scaling,
  ZoomIn,
  ScanSearch,
  Wand2,
  PencilRuler,
  Keyboard,
  Spline,
  Image as ImageIcon,
  Printer,
  Video,
  type LucideIcon,
} from 'lucide-react';

export interface ChangelogSlide {
  heading: string;
  body: string;
  /** Ícono de lucide-react para novedades simples. */
  icon?: LucideIcon;
  /** Captura real en public/changelog/<id>/, si el cambio es muy visual. */
  image?: string;
}

export interface ChangelogEntry {
  /** Entero incremental manual — no tiene relación con el hash de build. */
  id: number;
  /** 'YYYY-MM-DD'. */
  date: string;
  /** Título corto de la tanda (uso interno / historial). */
  title: string;
  /**
   * Versión legible para la slide de presentación
   * ("Mirá las novedades… en la versión 1.2").
   */
  version: string;
  /** Ilustración de portada (slide 0) y fondo blur de las siguientes. */
  coverImage?: string;
  /** Solo las novedades; la intro se arma sola. */
  slides: ChangelogSlide[];
}

/** El más nuevo va último. */
export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    id: 1,
    date: '2026-09-12',
    title: 'Novedades',
    version: '1.1',
    coverImage: '/changelog/1/hero.jpg',
    slides: [
      {
        heading: 'La app te avisa cuando hay una versión nueva',
        body: 'Ya no hace falta recargar a mano para ver los cambios: cuando subimos una versión nueva te aparece un aviso con un botón para actualizar.',
        icon: RefreshCw,
      },
      {
        heading: 'Y te contamos qué cambió',
        body: 'Cada vez que sumemos algo importante vas a ver una pantalla como esta, explicando en dos líneas qué es nuevo y para qué te sirve.',
        icon: Bell,
      },
    ],
  },
  {
    id: 2,
    date: '2026-09-14',
    title: 'Novedades',
    version: '1.11',
    slides: [
      {
        heading: 'Rehacer ahora es Prioridad',
        body: 'Al marcar un pedido para rehacer, pasa a estado prioritario. Así no se pierde entre el resto de la cola.',
        icon: Flag,
      },
      {
        heading: 'Las notificaciones te llevan al pedido',
        body: 'Al tocar una notificación, la tabla se abre con el buscador puesto en el teléfono de ese cliente, así ves directo el pedido del que te avisó. Borrás el buscador y volvés a la lista completa.',
        icon: MousePointerClick,
      },
      {
        heading: 'En Producción podés buscar por cliente',
        body: 'El buscador de Producción ahora también encuentra por nombre o teléfono del cliente, además del diseño.',
        icon: Search,
      },
    ],
  },
  {
    id: 3,
    date: '2026-09-15',
    title: 'Novedades',
    version: '1.12',
    slides: [
      {
        heading: 'Un aviso cuando terminan varios sellos',
        body: 'Si en Producción marcan varios sellos como terminados seguidos, Ventas recibe una sola notificación (“17 sellos fueron terminados”) en lugar de una por cada uno.',
        icon: Layers,
      },
    ],
  },
  {
    id: 4,
    date: '2026-09-15',
    title: 'Novedades',
    version: '1.2',
    coverImage: '/changelog/1/hero.jpg',
    slides: [
      {
        heading: 'Nueva página para vectorizar',
        body: 'En Vectorización podés tomar los archivos base pendientes y generar el SVG ahí mismo, sin el programa de escritorio. La primera vez que entres, te contamos cómo usarla.',
        icon: Layers,
      },
    ],
  },
  {
    id: 5,
    date: '2026-09-16',
    title: 'Novedades',
    version: '1.21',
    coverImage: '/changelog/1/hero.jpg',
    slides: [
      {
        heading: 'Envíos se elige al entrar',
        body: 'Ya no se abre todo junto. Elegís Correo, Andreani, Via Cargo, Todos o Historial, y vas directo a esa cola. Las secciones vacías quedan plegadas.',
        icon: Truck,
      },
      {
        heading: 'Abecedarios se cargan por juegos',
        body: 'En vez del desplegable, ahora sumás mayúsculas y minúsculas de a uno. Letras extras abre un recuadro para cargar cada letra y los caracteres especiales.',
        icon: Type,
      },
      {
        heading: 'Hoja de fabricación del abecedario',
        body: 'Si el pedido tiene un abecedario, con click derecho podés descargar la hoja de fabricación ya completada con los datos.',
        icon: FileText,
      },
      {
        heading: 'Avisa si faltan links de Andreani',
        body: 'Al asignar las fotos, se fija si el pool alcanza. Si faltan, te pregunta si esperás o asignás igual. Las fotos quedan guardadas en el modal para mandarlas después.',
        icon: Link2,
      },
    ],
  },
  {
    id: 6,
    date: '2026-09-17',
    title: 'Novedades',
    version: '1.22',
    slides: [
      {
        heading: 'WhatsApp Bot, desde el menú',
        body: 'En WhatsApp Bot podés conectar la cuenta de WhatsApp Business de Alcohn con Meta. Todavía falta vincularla con el servidor del bot.',
        icon: MessageCircle,
      },
    ],
  },
  {
    id: 7,
    date: '2026-09-18',
    title: 'Novedades',
    version: '1.23',
    slides: [
      {
        heading: 'Stock pendiente más compacto',
        body: 'En el inicio, la tarjeta de reposición arranca chica. Tocála o los ítems para ver el detalle y cargar lo que falta.',
        icon: Package,
      },
    ],
  },
  {
    id: 8,
    date: '2026-09-21',
    title: 'Novedades',
    version: '1.24',
    slides: [
      {
        heading: 'Subir el Aspire ahora sincroniza',
        body: 'Al subir el .crv3d la app lee qué sellos hay adentro y te avisa si falta alguno. Ya no bloquea ni marca el programa como verificado.',
        icon: Upload,
      },
      {
        heading: 'Preview 2D del programa',
        body: 'Si el archivo trae la miniatura de Aspire, la ves en la card del programa.',
        icon: Layers,
      },
    ],
  },
  {
    id: 9,
    date: '2026-09-21',
    title: 'Novedades',
    version: '1.25',
    slides: [
      {
        heading: 'Descargar ya no bloquea el programa',
        body: 'Podés sumar un sello prioritario después de bajar el paquete, sin desbloquear nada. El candado manual sigue ahí si lo necesitás.',
        icon: Unlock,
      },
    ],
  },
  {
    id: 10,
    date: '2026-09-21',
    title: 'Novedades',
    version: '1.26',
    slides: [
      {
        heading: 'El gadget avisa a Programas al terminar',
        body: 'Cuando Aspire termina de armar, la app recibe el reporte al toque (sellos que no entraron, los que sacaste por material, etc.). Si no hay internet, guardá el .crv3d y subilo como siempre.',
        icon: RefreshCw,
      },
      {
        heading: 'El ZIP ya no trae el gadget',
        body: 'El .lua se instala una sola vez por PC (desde Storage / carpeta Gadgets). Cada descarga del programa trae solo vectores, manifest y el .crv3d base.',
        icon: Package,
      },
    ],
  },
  {
    id: 11,
    date: '2026-09-21',
    title: 'Novedades',
    version: '1.27',
    slides: [
      {
        heading: 'Aspire elige el programa solo',
        body: 'Al correr el gadget aparece la lista de programas abiertos de esa máquina. Baja vectores y manifest al toque — sin ZIP ni carpeta. Si no hay internet, sigue el flujo de siempre.',
        icon: Package,
      },
    ],
  },
  {
    id: 12,
    date: '2026-09-22',
    title: 'Novedades',
    version: '1.28',
    slides: [
      {
        heading: 'Aviso si un sello cae en otra planchuela',
        body: 'Si Aspire lo pone en una columna distinta a la planificada (ej. 38 en vez de 25), el gadget lo dice en el resumen y Programas lo muestra en la tarjeta del programa.',
        icon: AlertTriangle,
      },
    ],
  },
  {
    id: 13,
    date: '2026-09-22',
    title: 'Novedades',
    version: '1.29',
    slides: [
      {
        heading: 'Programa solo se edita en Programas',
        body: 'En Producción la columna Programa es solo lectura. Si el sello está en un programa real, el chip te lleva a Programas; el texto gris es histórico sin vínculo.',
        icon: Lock,
      },
      {
        heading: 'Alertas en la fila del sello',
        body: 'Si salió por falta de material o no entró al Aspire (.eps, etc.), lo ves en el diseño. Así no lo volvés a meter mal ni te olvidás de re-vectorizar.',
        icon: AlertTriangle,
      },
    ],
  },
  {
    id: 14,
    date: '2026-09-25',
    title: 'Novedades',
    version: '1.32',
    coverImage: '/changelog/sandbox/hero.jpg',
    slides: [
      {
        heading: 'Programas en tarjetero',
        body: 'Las hojas viven en bolsillos por máquina (Chica, Grande, XL). Pasá el mouse para asomarlas y hacé click para abrirlas en grande con preview, diseños y carga.',
        icon: WalletCards,
      },
      {
        heading: 'Vectores a un lado, drag and drop',
        body: 'A la derecha están los diseños listos. Arrastralos a un programa o a un bolsillo vacío. Hover en gris suave; el preview del vector va con fondo blanco.',
        icon: MousePointerClick,
      },
      {
        heading: 'Sellos desde la misma hoja',
        body: 'En la hoja abierta, el + suma diseños ahí mismo entre Diseños y Carga: elegís, confirmás y seguís sin otro popup.',
        icon: Layers,
      },
      {
        heading: 'Terminados como fichero',
        body: 'La carpeta Terminados abre un mazo de hojas: scroll o arrastrá para recorrer, buscá por nombre abajo, y la flecha arriba a la izquierda vuelve al tablero. La papelera borra el programa.',
        icon: Archive,
      },
    ],
  },
  {
    id: 15,
    date: '2026-09-25',
    title: 'Novedades',
    version: '1.33',
    slides: [
      {
        heading: 'Planchuela 25 bien contada',
        body: 'En Chica, los sellos de ~2 cm ya no se suman a la de 19 (stock 20 mm). Van a la de 25, como en Aspire.',
        icon: Layers,
      },
      {
        heading: 'Notas y medida en la hoja',
        body: 'En la hoja abierta, el ! muestra la nota del pedido y al pasar el mouse por el vector ves su medida en mm.',
        icon: MousePointerClick,
      },
    ],
  },
  {
    id: 16,
    date: '2026-09-25',
    title: 'Novedades',
    version: '1.34',
    slides: [
      {
        heading: 'Aspire sube solo el archivo',
        body: 'Al terminar el gadget, la app recibe el .crv3d y el preview. En la hoja ves Aspire OK sin arrastrar el archivo a mano.',
        icon: Upload,
      },
    ],
  },
  {
    id: 17,
    date: '2026-09-25',
    title: 'Novedades',
    version: '1.35',
    slides: [
      {
        heading: 'Después del gadget queda Listo',
        body: 'Cuando Aspire sube el archivo, la hoja pasa a Listo y arma el preview sola (aunque el .crv3d sea grande).',
        icon: FileText,
      },
    ],
  },
  {
    id: 18,
    date: '2026-09-27',
    title: 'Novedades',
    version: '1.36',
    slides: [
      {
        heading: 'Prioridad más visible al armar',
        body: 'Los sellos prioritarios se marcan en rojo. Si hay nota, al pasar el mouse por el ! se lee el texto.',
        icon: Flag,
      },
      {
        heading: 'Filtro por planchuela',
        body: 'Al agregar diseños podés filtrar por P12, P19, P25… sin perder el orden por prioridad y fecha.',
        icon: Filter,
      },
    ],
  },
  {
    id: 19,
    date: '2026-09-27',
    title: 'Novedades',
    version: '1.37',
    slides: [
      {
        heading: 'Grande solo con P12 y P38',
        body: 'En la máquina Grande ya no aparecen sellos de 19 o 25: solo entran planchuelas de 12 y 38 mm.',
        icon: Filter,
      },
      {
        heading: 'Vectores se actualizan al toque',
        body: 'Cuando metés un diseño en un programa, desaparece del panel Vectores sin tener que recargar la página.',
        icon: RefreshCw,
      },
      {
        heading: 'Listo para Fabricar',
        body: 'El estado verde de la hoja ahora se llama «Listo para Fabricar», para dejar claro que ya se puede mandar a producción.',
        icon: FileText,
      },
    ],
  },
  {
    id: 20,
    date: '2026-09-27',
    title: 'Novedades',
    version: '1.38',
    slides: [
      {
        heading: 'Aviso si el vector no es SVG',
        body: 'Al subir o guardar un vector en otro formato (EPS, PDF, AI…), Pedidos te avisa antes de continuar para que puedas corregirlo.',
        icon: AlertTriangle,
      },
      {
        heading: 'Medidas siempre largo × corto',
        body: 'Las medidas de los vectores se muestran como lado más largo × lado más corto, sin importar si el diseño está horizontal o vertical.',
        icon: Ruler,
      },
      {
        heading: 'Seguís donde estabas en Pedidos',
        body: 'Si ya habías cargado más pedidos y editás uno, la lista no vuelve al principio: se mantiene lo que tenías visible.',
        icon: RefreshCw,
      },
    ],
  },
  {
    id: 21,
    date: '2026-09-27',
    title: 'Novedades',
    version: '1.39',
    slides: [
      {
        heading: 'Clic derecho en programas',
        body: 'En la tarjeta de un programa podés abrir el menú: eliminar, o cambiar el estado a Haciendo, Rehacer o Hecho. Hecho lo manda a la carpeta Terminados.',
        icon: MousePointerClick,
      },
    ],
  },
  {
    id: 22,
    date: '2026-09-28',
    title: 'Novedades',
    version: '1.40',
    slides: [
      {
        heading: 'Pedidos internacionales',
        body: 'México, Colombia, Perú y Chile se ven con su bandera, montos en moneda local y envío DHL. En Economía se pasan a pesos solos.',
        icon: Flag,
      },
      {
        heading: 'Dirección DHL a un clic',
        body: 'En la columna de envío de un pedido DHL podés copiar la dirección completa para armar el despacho.',
        icon: Truck,
      },
    ],
  },
  {
    id: 23,
    date: '2026-09-29',
    title: 'Novedades',
    version: '1.41',
    slides: [
      {
        heading: 'Alta manual internacional',
        body: 'En Nuevo Pedido podés marcar el pedido como internacional y elegir el país. Los montos van en moneda local y el envío arranca en DHL.',
        icon: Flag,
      },
    ],
  },
  {
    id: 24,
    date: '2026-09-30',
    title: 'Novedades',
    version: '1.42',
    slides: [
      {
        heading: 'Ganancia por año en Economía',
        body: 'En Volumen y Por año ves la teórica (ventas − gastos) y la ganancia real (dólares + inversiones), lado a lado por año, sin restarlas.',
        icon: WalletCards,
      },
      {
        heading: 'P&L más fácil de leer',
        body: 'Las filas se resaltan al pasar el cursor. El desglose de gastos o ganancias se abre tocando esas columnas en el encabezado.',
        icon: Layers,
      },
    ],
  },
  {
    id: 25,
    date: '2026-09-30',
    title: 'Novedades',
    version: '1.43',
    slides: [
      {
        heading: 'Hoja de Errores',
        body: 'En el menú hay Errores: métricas de rehaceres por motivo y período, y el detalle de cada caso.',
        icon: AlertTriangle,
      },
      {
        heading: 'El vector del error queda guardado',
        body: 'Al marcar Rehacer se congela una copia de la base y del vector. Aunque después los reemplaces, en Errores seguís viendo la versión que falló.',
        icon: Archive,
      },
    ],
  },
  {
    id: 26,
    date: '2026-10-01',
    title: 'Novedades',
    version: '1.44',
    slides: [
      {
        heading: 'Completá la nota del error después',
        body: 'En Errores abrís un rehacer y escribís qué falló, aunque al marcarlo no lo hayas cargado. Las filas sin descripción se marcan para completar.',
        icon: FileText,
      },
      {
        heading: 'Métricas más útiles',
        body: 'Ves cuántos faltan de describir, el peso de cada motivo, quién marcó más y los cobros. Tocá un motivo o “Sin descripción” para filtrar.',
        icon: AlertTriangle,
      },
    ],
  },
  {
    id: 27,
    date: '2026-10-01',
    title: 'Novedades',
    version: '1.45',
    slides: [
      {
        heading: 'Motivos de rehacer más claros',
        body: 'En lugar de “medida o vector” ahora elegís: Error en la Medida, Error en el Vector, o Error en Programación Aspire.',
        icon: Ruler,
      },
      {
        heading: 'Podés corregir el tipo en Errores',
        body: 'Si el motivo quedó mal o es uno viejo, abrís el caso en Errores y lo cambiás al tipo correcto.',
        icon: AlertTriangle,
      },
    ],
  },
  {
    id: 28,
    date: '2026-10-01',
    title: 'Novedades',
    version: '1.46',
    slides: [
      {
        heading: 'Centro Alcohn para todo el equipo',
        body: 'En el menú ya está Centro Alcohn: manual, búsqueda y asistente. Sobre Alcohn sigue en preparación.',
        icon: BookOpen,
      },
    ],
  },
  {
    id: 29,
    date: '2026-10-01',
    title: 'Novedades',
    version: '1.47',
    slides: [
      {
        heading: 'La revisión de vectores ya no se pierde',
        body: 'Si cerrás o recargás Vectorización, los SVG pendientes de confirmar vuelven solos en este navegador. Seguí confirmándolos cuando puedas.',
        icon: Layers,
      },
    ],
  },
  {
    id: 30,
    date: '2026-10-01',
    title: 'Novedades',
    version: '1.48',
    slides: [
      {
        heading: 'Accesorio hecho = foto enviada',
        body: 'Cuando marcás un soldador, mango o base como Hecho, además del WhatsApp con la foto, la venta pasa sola a Foto Enviada. Ya no queda en la cola de Enviar foto.',
        icon: MessageCircle,
      },
    ],
  },
  {
    id: 31,
    date: '2026-10-01',
    title: 'Novedades',
    version: '1.49',
    slides: [
      {
        heading: 'Traer etiquetas también avisa al cliente',
        body: 'Si al traer etiquetas Andreani ya recibió paquetes que tenías en la lista, el pedido pasa a Despachado y el cliente recibe el seguimiento (antes solo se sacaban de la lista).',
        icon: Truck,
      },
    ],
  },
  {
    id: 32,
    date: '2026-10-01',
    title: 'Novedades',
    version: '1.50',
    slides: [
      {
        heading: 'Medida del sello: escribí el número directo',
        body: 'En el aviso de medida ya podés tipear los milímetros en vez de ir de a 0.1. Y los sellos pedidos al máximo (como 40×40) ahora salen con el lado chico en 36.5, lo más cerca posible de lo pedido.',
        icon: Ruler,
      },
      {
        heading: 'Stock que refleja la realidad',
        body: "Cada envío descuenta todos sus insumos aunque el stock esté en cero (queda en rojo). Para dejarlo al día, contá lo que hay y cargalo con 'Guardar conteo'.",
        icon: Package,
      },
    ],
  },
  {
    id: 33,
    date: '2026-10-01',
    title: 'Novedades',
    version: '1.51',
    slides: [
      {
        heading: 'Pedidos de prueba y de regalo',
        body: 'En Nuevo pedido elegís Venta, Regalo o Prueba interna. Las pruebas van al cliente interno y no se envían; los regalos se fabrican y se envían sin cargo.',
        icon: Gift,
      },
      {
        heading: 'Regalo dentro de una venta',
        body: 'En un pedido normal podés marcar un diseño como “Regalo (sin cargo)”. No suma a las ventas del mes ni al restante.',
        icon: Gift,
      },
      {
        heading: 'No cuentan como venta',
        body: 'Pruebas y regalos no suman a la meta ni a Economía como ventas: aparecen como gasto (Pruebas / Regalos) y restan de la rentabilidad.',
        icon: Package,
      },
    ],
  },
  {
    id: 34,
    date: '2026-10-01',
    title: 'Novedades',
    version: '1.52',
    slides: [
      {
        heading: 'Sumar regalo a un pedido',
        body: 'Clic derecho sobre un pedido de venta y elegí “Sumar regalo”. Se agrega un ítem sin cargo que viaja con ese pedido.',
        icon: Gift,
      },
    ],
  },
  {
    id: 35,
    date: '2026-10-05',
    title: 'Novedades',
    version: '1.53',
    slides: [
      {
        heading: 'Economía ya no suma envíos Andreani con link',
        body: 'Si el cliente pagó el envío en Andreani (pedido con link), ese monto no entra a las ventas del mes. Se recalcula también en meses anteriores.',
        icon: WalletCards,
      },
    ],
  },
  {
    id: 36,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.54',
    slides: [
      {
        heading: 'Nueva página Mi perfil',
        body: 'Entrá desde el menú o tocando tu foto en el Inicio. Ahí vas a ver quién sos en el equipo; más adelante se suman calendario, tareas y el resto.',
        icon: UserCircle,
      },
    ],
  },
  {
    id: 37,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.55',
    slides: [
      {
        heading: 'Calendario del equipo',
        body: 'En Mi perfil cargá tus vacaciones y cambios de día. Ves feriados, cumpleaños y quién falta cada día. Si te pasás del saldo, la app avisa pero no bloquea.',
        icon: CalendarDays,
      },
    ],
  },
  {
    id: 38,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.56',
    slides: [
      {
        heading: 'Anotá tus tareas de cada semana',
        body: 'En Mi perfil → Mis tareas definís lo que tenés que hacer cada día, semana o mes. Julián también puede sumarte tareas; las tuyas las editás vos.',
        icon: ListTodo,
      },
    ],
  },
  {
    id: 39,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.57',
    slides: [
      {
        heading: 'Anotaciones privadas en Mi perfil',
        body: 'Notas largas con Markdown, solo para vos. Se guardan solas mientras escribís; podés fijar las importantes arriba.',
        icon: Lock,
      },
      {
        heading: 'Lo que necesito',
        body: 'Pedí herramientas o insumos puntuales. Julián recibe un aviso y, cuando lo resuelve, te queda la respuesta en la pestaña.',
        icon: ShoppingBag,
      },
    ],
  },
  {
    id: 40,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.58',
    slides: [
      {
        heading: 'Crecimiento en Mi perfil',
        body: 'Anotá tus objetivos y lo que querés aprender. Lo ven vos y Julián, para que pueda ayudarte.',
        icon: Target,
      },
      {
        heading: 'Feedback de Julián',
        body: 'Felicitaciones, mejoras y correcciones llegan a Mi perfil → Feedback, con un aviso. Abrís cada uno para marcarlos leídos.',
        icon: HeartHandshake,
      },
    ],
  },
  {
    id: 41,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.59',
    slides: [
      {
        heading: 'Corcho de ideas',
        body: 'En el menú está Corcho: pinchá ideas para mejorar la empresa, votá con 👍 o 👎 y filtrá por persona. Julián puede aprobar o descartar. En Mi perfil → Mis ideas ves las tuyas.',
        icon: Pin,
      },
    ],
  },
  {
    id: 42,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.60',
    slides: [
      {
        heading: 'Mis números en Mi perfil',
        body: 'En la pestaña Mis números ves lo que fuiste haciendo (semana, mes o año) y una galería de sellos. Solo lo ves vos.',
        icon: BarChart3,
      },
    ],
  },
  {
    id: 43,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.61',
    slides: [
      {
        heading: 'Anotaciones: ya no se pierde lo que escribís',
        body: 'Si seguís escribiendo mientras guarda, o cambiás de pestaña rápido, el texto se mantiene y se guarda antes de salir.',
        icon: FileText,
      },
      {
        heading: 'Julián puede corregir vacaciones de cualquiera',
        body: 'En Equipo, Ver ausencias abre la lista de cada persona para editar o borrar, también lo que ya empezó.',
        icon: CalendarDays,
      },
      {
        heading: 'Mis números más justos',
        body: 'Las etiquetas cuentan envíos distintos por período, y el saldo de vacaciones usa feriados y rangos completos aunque cambies de año en el calendario.',
        icon: BarChart3,
      },
      {
        heading: 'Corcho solo para el equipo activo',
        body: 'Si no tenés perfil de equipo o estás desactivado, Mi perfil y el Corcho te avisan en lugar de mostrar datos del resto.',
        icon: UserCircle,
      },
    ],
  },
  {
    id: 44,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.62',
    slides: [
      {
        heading: 'Inicio del perfil con tu resumen',
        body: 'Ves de un vistazo tus próximas vacaciones, quién no está hoy, feedback sin leer, tareas de hoy, ideas nuevas del corcho y tus pedidos.',
        icon: UserCircle,
      },
      {
        heading: 'Avisos si cambian o cancelan vacaciones',
        body: 'Si alguien mueve las fechas de sus vacaciones o las cancela, el equipo recibe un aviso. En Mis tareas, la semana marca los días de vacaciones o de cambio.',
        icon: Bell,
      },
    ],
  },
  {
    id: 45,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.63',
    slides: [
      {
        heading: 'Tareas de un solo día',
        body: 'En Mis tareas podés cargar algo solo para una fecha (hoy, esta semana o la que viene). No se repite la semana siguiente.',
        icon: ListTodo,
      },
    ],
  },
  {
    id: 46,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.64',
    slides: [
      {
        heading: 'Mi perfil más simple',
        body: 'Mi día junta el resumen y el calendario. Tareas queda para crear y ordenar; Lo mío agrupa anotaciones, pedidos, crecimiento y feedback.',
        icon: UserCircle,
      },
      {
        heading: 'Marcá tus tareas desde Mi día',
        body: 'Las de hoy y las atrasadas aparecen arriba con Hecha, Posponer o Mover. También podés sumar vacaciones, cambio de día o una tarea para hoy desde ahí.',
        icon: ListTodo,
      },
      {
        heading: 'Notas y tareas son cosas distintas',
        body: 'En el Inicio, los post-its son notas o avisos (para vos o un compañero). Las tareas —lo que tenés que hacer— viven en Mi perfil y el calendario.',
        icon: Pin,
      },
    ],
  },
  {
    id: 47,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.65',
    slides: [
      {
        heading: 'Calendario con tus tareas',
        body: 'En Mi día ves vacaciones del equipo y tus tareas en la misma grilla. Tocá un día o un chip para marcar, editar o cargar algo.',
        icon: CalendarDays,
      },
      {
        heading: 'Agregar desde el calendario',
        body: 'Un botón + Agregar (o clic derecho en un día) abre tarea, vacaciones o cambio de día con la fecha ya elegida. Podés arrastrar varios días para un rango de vacaciones.',
        icon: MousePointerClick,
      },
    ],
  },
  {
    id: 48,
    date: '2026-10-06',
    title: 'Novedades',
    version: '1.66',
    slides: [
      {
        heading: 'Mi perfil, renovado',
        body: 'Ahora usa toda la pantalla: tu día y tus tareas a la izquierda, un resumen a la derecha y el calendario del equipo abajo, más grande.',
        icon: UserCircle,
      },
      {
        heading: 'Feedback para leer tranquilo',
        body: 'En Lo mío → Feedback la lista queda a la izquierda y el que abrís se lee a la derecha. El número en la pestaña te dice cuántos tenés sin leer.',
        icon: HeartHandshake,
      },
    ],
  },
  {
    id: 49,
    date: '2026-10-08',
    title: 'Novedades',
    version: '1.67',
    slides: [
      {
        heading: 'Achicá diseños en la hoja',
        body: 'En Vectorización, arrastrá las esquinas de un diseño para escalarlo y dejar lugar a más logos en el mismo crédito. Doble clic vuelve al 100%.',
        icon: Scaling,
      },
      {
        heading: 'Zoom al revisar el vector',
        body: 'En Revisión, tocá la comparación o Zoom: se abre base y vector juntos, con la misma lupa y arrastre para mirar detalles.',
        icon: ZoomIn,
      },
    ],
  },
  {
    id: 50,
    date: '2026-10-09',
    title: 'Novedades',
    version: '1.68',
    slides: [
      {
        heading: 'Las ideas del corcho se abren enteras',
        body: 'Tocá una idea para leerla completa, ver quién votó a favor y en contra, y desde cuándo está. Las notificaciones te llevan directo a esa idea.',
        icon: Pin,
      },
      {
        heading: 'Ahora se puede comentar',
        body: 'Si querés sumar algo a una idea, comentala; si no, votá y listo. A quien la pinchó le llega un aviso.',
        icon: MessageCircle,
      },
      {
        heading: 'Corcho más ordenado',
        body: 'Las descartadas se esconden (están en el filtro Descartadas) y una idea ya votada no se puede editar, para que nadie termine votando algo distinto.',
        icon: Filter,
      },
      {
        heading: 'Y con cara nueva',
        body: 'Notas clavadas con chinche, sin huecos entre filas, sello de Aprobada en las que vamos a hacer y filtros en una sola línea.',
        icon: Pin,
      },
    ],
  },
  {
    id: 51,
    date: '2026-10-13',
    title: 'Mi perfil y Corcho',
    version: '1.69',
    slides: [
      {
        heading: 'Mi perfil',
        body: 'Tu espacio en la app: vacaciones, tareas del día, anotaciones, pedidos al equipo, crecimiento, feedback y tus números. Entrá desde el menú o tu foto.',
        icon: UserCircle,
      },
      {
        heading: 'Corcho de ideas',
        body: 'En el menú Corcho pinchás ideas para mejorar la empresa, votás y comentás. Julián puede aprobar o descartar.',
        icon: Pin,
      },
      {
        heading: 'La guía está al entrar',
        body: 'La primera vez que abras Mi perfil te mostramos cada sección y dónde están los botones importantes.',
        icon: BookOpen,
      },
    ],
  },
  {
    id: 52,
    date: '2026-10-13',
    title: 'Menú más limpio',
    version: '1.70',
    slides: [
      {
        heading: 'Centro Alcohn al lado de la campanita',
        body: 'El manual y el asistente se abren con el botón del libro, abajo a la derecha, arriba de las notificaciones. Ya no está en el menú.',
        icon: BookOpen,
      },
      {
        heading: 'Menú más corto',
        body: 'Sacamos del menú Verificación, Áreas y WhatsApp Bot. Mi perfil se abre tocando tu foto y nombre abajo del menú.',
        icon: Filter,
      },
    ],
  },
  {
    id: 53,
    date: '2026-10-14',
    title: 'Chequeo de fresa',
    version: '1.71',
    slides: [
      {
        heading: 'Dónde no llega la fresa',
        body: 'En Vectorización cada vector muestra el chip «Fresa»: simula el V-carve y marca dónde se pegan letras o se tapan ojos porque la fresa no baja a 0,3 mm (1 mm en Alimento), a la medida en que se fabrica.',
        icon: ScanSearch,
      },
      {
        heading: 'Se corrige solo, antes de Aspire',
        body: '«Corregir automáticamente» adapta el diseño: separa letras manteniendo la alineación y agranda ojos sin dejar trazos de menos de 0,4 mm. Comparás antes y después; lo que no se puede arreglar queda marcado para hacer a mano.',
        icon: Wand2,
      },
      {
        heading: 'El sello no cambia de medida',
        body: 'Si al separar letras el diseño queda más ancho, se achica parejo para entrar en la misma medida. Los renglones de un mismo bloque (nombre y tagline) se ensanchan juntos y quedan parejos.',
        icon: Scaling,
      },
      {
        heading: 'También en Programas',
        body: 'En la hoja del programa, el botón «Fresa» revisa todos los sellos antes de armarlo en Aspire. En Pedidos y Producción: clic derecho en el vector → Chequear fresa.',
        icon: Layers,
      },
    ],
  },
  {
    id: 54,
    date: '2026-10-15',
    title: 'Editar el vector a mano',
    version: '1.72',
    slides: [
      {
        heading: 'Editar a mano en el chequeo de fresa',
        body: 'Para lo que la corrección automática no resuelve: mové, escalá o hacele offset a una letra o pieza, y la fresa se vuelve a chequear sola cada vez que soltás.',
        icon: PencilRuler,
      },
      {
        heading: 'Nodos a la vista',
        body: 'Ves los nodos de cada pieza y los podés arrastrar. «Quitar nodos de más» los limpia sin cambiar la forma; «Simplificar» te dice antes cuántos nodos quedan: las rectas llenas de nodos quedan con uno por esquina y las curvas con pocos.',
        icon: Spline,
      },
    ],
  },
  {
    id: 55,
    date: '2026-10-15',
    title: 'Vectores corregidos solos',
    version: '1.73',
    slides: [
      {
        heading: 'La corrección se hace sola',
        body: 'Cuando un vector llega a Revisión, la app ya lo corrige donde no llega la fresa y simplifica sus nodos sin cambiar el diseño. En la tarjeta elegís qué guardar: Original o Automático.',
        icon: Wand2,
      },
      {
        heading: 'Original, automático o a mano',
        body: '«Ver / editar» abre el chequeo con la corrección ya hecha: podés compararla, editar el corregido o el original, o quedarte con el original. El original nunca se pierde hasta que confirmás.',
        icon: PencilRuler,
      },
    ],
  },
  {
    id: 56,
    date: '2026-10-15',
    title: 'Preparación visual de programas',
    version: '1.74',
    slides: [
      { heading: 'Prepará el programa sobre el soporte', body: 'Desde Preparar programa podés mover sellos, cambiar la planchuela, ajustar la medida de fabricación y elegir Clásico, 3 mm o Alimento. La venta conserva sus datos originales.', icon: PencilRuler },
      { heading: 'Controles antes de Aspire', body: 'La app revisa apoyo, largo, separación y material, y compara la primera fresa con el repaso fino. Al guardar se chequean todos los diseños disponibles en SVG.', icon: ScanSearch },
      { heading: 'Sincronizá conservando las correcciones', body: 'Con el gadget 3.2, los cambios se aplican sobre los dibujos existentes y se revisan cortes y taladros. Cada repaso recibe su selección antes del recálculo; Alimento suma el corte de forma. Los conflictos se consultan por propiedad. Requiere soporte y plantillas verificados.', icon: RefreshCw },
    ],
  },
  {
    id: 57,
    date: '2026-10-15',
    title: 'Garantía al rehacer entregados',
    version: '1.75',
    slides: [
      {
        heading: 'Rehacer un pedido ya entregado crea Garantía',
        body: 'Si el envío ya estaba Despachado o con seguimiento enviado, al rehacer nace un pedido nuevo de Garantía (no suma a las ventas del mes). El original queda intacto.',
        icon: RefreshCw,
      },
      {
        heading: 'Misma cola, foto y envío limpios',
        body: 'El sello clonado entra prioritario como cualquier otro. Cuando subís la foto, al cliente le llega el cargo adicional o $0, y después se reenvía normal.',
        icon: Package,
      },
    ],
  },
  {
    id: 58,
    date: '2026-10-15',
    title: 'Editor de vectores más cómodo',
    version: '1.76',
    slides: [
      {
        heading: 'Nada se corre de lugar',
        body: 'En el editor del chequeo de fresa, los botones quedan siempre en el mismo lugar: podés tocar +1 % o una flecha varias veces seguidas. Los avisos aparecen flotando arriba del dibujo y se van solos.',
        icon: PencilRuler,
      },
      {
        heading: 'Más rápido y con el teclado',
        body: 'Cada cambio responde al instante, Terminar edición queda siempre a la vista y los atajos (Ctrl+Z, flechas, Supr) andan aunque hayas tocado un botón del panel.',
        icon: Keyboard,
      },
    ],
  },
  {
    id: 59,
    date: '2026-10-15',
    title: 'Editor de vectores con el mouse',
    version: '1.77',
    slides: [
      {
        heading: 'Sin elegir herramientas',
        body: 'Clic izquierdo elige y mueve, las esquinas escalan, doble clic edita los nodos, la rueda apretada mueve la vista y el clic derecho abre las acciones de lo que tocaste (también Esquina y Suave en un nodo).',
        icon: PencilRuler,
      },
      {
        heading: 'Afinar y engordar sin romper',
        body: 'Afinar o engordar una letra ya no la deforma: el resultado queda pegado al offset exacto, con sus esquinas.',
        icon: Wand2,
      },
    ],
  },
  {
    id: 60,
    date: '2026-10-15',
    title: 'Chequeo de fresa más ordenado',
    version: '1.78',
    slides: [
      {
        heading: 'Todo a mano, sin bajar',
        body: 'El panel del editor entra entero en pantallas de notebook: alinear y espaciar en un solo renglón de íconos, el tacho al lado de la medida y el zoom (−, +, Ver todo) igual que en el chequeo.',
        icon: PencilRuler,
      },
      {
        heading: 'La lista de lugares se ve',
        body: 'En el chequeo, la lista de lugares ya no queda aplastada: las explicaciones largas pasaron a los carteles que aparecen al pasar el mouse.',
        icon: ScanSearch,
      },
    ],
  },
  {
    id: 61,
    date: '2026-10-16',
    title: 'Programas: confirmar el archivo correcto',
    version: '1.79',
    slides: [
      {
        heading: 'Cada sincronización conserva su archivo',
        body: 'Con la nueva preparación, si volvés a corregir el programa en Aspire, una subida anterior ya no puede reemplazar el resultado más reciente ni dejarlo listo por error.',
        icon: Lock,
      },
      {
        heading: 'Actualizar el gadget antes de sincronizar',
        body: 'La nueva preparación necesita el gadget 3.2 de la máquina. Si cambia el armado o llega otra sincronización durante la subida, la app pide sincronizar otra vez antes de aprobar el archivo.',
        icon: RefreshCw,
      },
      {
        heading: 'Menos carga en cada programa',
        body: 'Por ahora solo en la máquina C. Un programa nuevo toma el soporte y las plantillas del último preparado de la misma máquina. Si hace falta, Descartar preparación lo vuelve al armado anterior.',
        icon: PencilRuler,
      },
    ],
  },
  {
    id: 62,
    date: '2026-10-17',
    title: 'Prototipo de programas: acomodo automático',
    version: '1.80',
    slides: [
      {
        heading: 'La mesa conserva la distancia',
        body: 'En el prototipo /dev/mesa-programas, agrandar o achicar un sello acomoda los de abajo y mantiene exactamente 8 mm entre diseños. Arrastrar cambia el orden o la planchuela.',
        icon: Ruler,
      },
      {
        heading: 'Al final, debajo del último',
        body: 'Subir y Bajar cambian un puesto; Al final lo coloca debajo del último sello. Ya no hace falta Fijar ni Soltar. Por ahora se prueba con datos de ejemplo y Aspire simulado.',
        icon: Layers,
      },
    ],
  },
  {
    id: 63,
    date: '2026-10-17',
    title: 'Prototipo de programas: relieve en 3D',
    version: '1.81',
    slides: [
      {
        heading: '3D en líneas, mecanizado en bronce',
        body: 'En /dev/mesa-programas, 3D muestra el relieve estimado con las pendientes de las fresas. Mecanizado usa la misma forma con acabado de bronce. Acercá con la rueda para ver el detalle.',
        icon: Layers,
      },
    ],
  },
  {
    id: 64,
    date: '2026-10-20',
    title: 'Programas: fabricar desde la mesa e historial',
    version: '1.82',
    slides: [
      {
        heading: 'Empezar a fabricar y marcar fabricado',
        body: 'Cuando Aspire devuelve el programa, la barra de abajo muestra «Empezar a fabricar»: tocalo al dejar la CNC corriendo. Queda en «Fabricando» y, al terminar y probar en cuero, tocás «Marcar fabricado».',
        icon: ListTodo,
      },
      {
        heading: 'Los terminados no llenan la lista',
        body: 'El selector de programas separa «En curso» de «Terminados hace poco» (los últimos dos días). Todos los anteriores están en «Historial de terminados…», por mes, con buscador y filtro por máquina.',
        icon: Archive,
      },
    ],
  },
  {
    id: 65,
    date: '2026-10-21',
    title: 'Editor de vectores con herramientas y sellos de 3 mm',
    version: '1.83',
    slides: [
      {
        heading: 'Herramientas como en Illustrator',
        body: 'Al editar un vector a mano, a la izquierda hay una barra: selección, selección directa, añadir y borrar nodos, rectángulo, elipse, cuchillo, girar, medir, mano y zoom, con las mismas teclas que Illustrator.',
        icon: MousePointerClick,
      },
      {
        heading: 'Buscatrazos y selección dentro de un aro',
        body: 'Con dos piezas elegidas podés unir, restar, intersecar, excluir o dividir. Y arrastrar adentro de un aro ahora hace el rectángulo de selección en vez de mover el aro.',
        icon: Spline,
      },
      {
        heading: 'Calidad del automático',
        body: 'Cada vector que se guarda queda anotado solo (cómo salió, qué propuso la automática y qué quedó). En Vectorización, «Calidad del automático» muestra cuánto acierta por tipo de caso. No cambia nada de cómo trabajás.',
        icon: BarChart3,
      },
      {
        heading: 'Los sellos de 3 mm no se corrigen solos',
        body: 'En Revisión, la corrección automática de un sello de 3 mm se puede ver y elegir, pero nunca queda elegida sola: se guarda el original salvo que elijas otra versión.',
        icon: Wand2,
      },
    ],
  },
  {
    id: 66,
    date: '2026-10-21',
    title: 'Comparar el vector con el original',
    version: '1.84',
    slides: [
      {
        heading: 'Avisa si al vector le falta algo del original',
        body: 'En Revisión, cada vector se compara solo con la imagen que se vectorizó. Si se perdió algo (por ejemplo, el punto de una i), aparece el chip violeta «Falta un punto de i» o «Puede faltar algo», y al confirmar te lo recuerda.',
        icon: ScanSearch,
      },
      {
        heading: 'El original debajo, en el editor',
        body: 'Al editar el vector, la imagen original se ve debajo en violeta: lo que se ve en color quedó afuera del vector. Se prende y apaga con «Original» (o la tecla O) y tiene opacidad. Las letras A, B… te llevan a cada lugar marcado.',
        icon: Layers,
      },
    ],
  },
  {
    id: 67,
    date: '2026-10-22',
    title: 'Stock de bronce por pieza',
    version: '1.85',
    slides: [
      {
        heading: 'El bronce ahora tiene stock, pieza por pieza',
        body: 'En Stock se ve cada planchuela con su largo y cuántas filas se pueden armar en cada máquina. Cuando llega bronce, tocá «Llegó bronce» y escribí los cortes como los pediste (2x400 + 200).',
        icon: Package,
      },
      {
        heading: 'Se descuenta solo al terminar el programa',
        body: 'Cada fila se descuenta de la pieza más corta en la que entra; si queda menos de 25 mm pasa a retazo. Solo hay que contar cuando llega una compra o cuando la app lo pide.',
        icon: Ruler,
      },
      {
        heading: 'Aviso para pedir',
        body: 'Cuando el bronce útil de un ancho alcanza para pocos días, Julián y Producción reciben un aviso con el pedido sugerido. En la mesa, debajo de cada planchuela, se ven las piezas que hay.',
        icon: Bell,
      },
    ],
  },
  {
    id: 68,
    date: '2026-10-22',
    title: 'Programas: nombre, fecha y eliminar desde la mesa',
    version: '1.86',
    slides: [
      {
        heading: 'Cambiá el nombre o la fecha del programa',
        body: 'En la mesa, el botón «⋯» al lado del programa tiene «Cambiar nombre o fecha…». Si dejás el nombre automático, se actualiza solo con la fecha nueva.',
        icon: CalendarDays,
      },
      {
        heading: 'Eliminar un programa',
        body: 'En el mismo menú está «Eliminar programa…». Como en el tablero, te pregunta a qué estado vuelven los sellos y vuelven a la cola. Los programas ya fabricados no se borran: quedan en el historial.',
        icon: Trash2,
      },
    ],
  },
  {
    id: 69,
    date: '2026-10-22',
    title: 'Pedidos: tipo de sello Personalizado',
    version: '1.87',
    slides: [
      {
        heading: 'Nuevo tipo: Personalizado',
        body: 'En la columna Tipo, en el alta y al agregar un sello aparece «Personalizado». Al elegirlo se abre una ventana para la rosca (M6, M5, M4 o sin rosca), la profundidad del exterior con la fresa de 6, la profundidad del grabado con las cónicas de 1 y 0,6, y si lleva perfilado recto con fresa de 1 mm. Arranca con los valores de Clásico.',
        icon: PencilRuler,
      },
      {
        heading: 'Se ve en Programas',
        body: 'En la mesa de armado, el detalle del sello muestra su configuración. Por ahora el gadget no la aplica solo: hay que ajustar esas trayectorias en Aspire.',
        icon: Layers,
      },
    ],
  },
  {
    id: 70,
    date: '2026-10-23',
    title: 'Vectorización: versiones separadas, medida exacta y giro',
    version: '1.88',
    slides: [
      {
        heading: 'Original, Automático y Editado a mano, cada uno aparte',
        body: 'En el chequeo elegís arriba qué versión ver, y los botones trabajan sobre esa: editarla, usarla o descargarla. Lo que editás a mano ya no pisa al automático, y si cerrás sin elegirlo te pregunta.',
        icon: Layers,
      },
      {
        heading: 'Medida exacta y giro libre en el editor',
        body: 'En «Diseño entero» escribís el ancho y alto en mm (con candado de proporción) y girás todo el diseño con un deslizador o los grados exactos. El sello se guarda con la medida nueva.',
        icon: Ruler,
      },
      {
        heading: 'La medida ya no se achica por el margen de la imagen',
        body: 'Al guardar se encaja el dibujo en la medida pedida, no el lienzo con el blanco de alrededor. Un diseño 40×10 ahora queda 40×9 como el dibujo real, en vez de quedar más chico y pedir revisión.',
        icon: Scaling,
      },
    ],
  },
  {
    id: 71,
    date: '2026-10-23',
    title: 'Gadget de Aspire: objetos ocultos y mensajes claros',
    version: '1.89',
    slides: [
      {
        heading: 'Aspire ya no importa lo que está oculto en el vector',
        body: 'Algunos SVG de Illustrator traen objetos ocultos (un círculo, una capa apagada). La app no los muestra, pero Aspire los importaba y el sello se pasaba del ancho de la planchuela. El gadget nuevo los saca antes de importar.',
        icon: AlertTriangle,
      },
      {
        heading: 'Si sacás un sello, guardá antes de correr el gadget',
        body: 'Aspire trabaja con la última revisión guardada en la mesa. Si la app cambió, el gadget ahora te dice qué pasó y que toques «Guardar y chequear», en vez de abrir el selector de carpeta.',
        icon: Layers,
      },
      {
        heading: 'Un sello con error ya no frena todo el programa',
        body: 'Si un sello falla en Aspire, queda afuera en la capa «FUERA DEL PROGRAMA» y los demás se recalculan igual. Además, el gadget ya no deja sellos corridos unas centésimas: eso daba «Dos sellos no respetan la separación» sin motivo real.',
        icon: Scaling,
      },
    ],
  },
  {
    id: 72,
    date: '2026-10-26',
    title: 'Programas: registrar lo mecanizado y el repaso',
    version: '1.90',
    slides: [
      {
        heading: 'Si no se subió el archivo, igual podés fabricar',
        body: 'Cuando Aspire ya tiene el programa pero el archivo no se subió (por ejemplo, se cortó internet), «Empezar a fabricar» ya no se traba. La barra te sigue recordando que falta subir el archivo.',
        icon: Upload,
      },
      {
        heading: '«Ya lo mecanicé…» y «Falta repaso»',
        body: 'Si mecanizaste sin tocar «Empezar a fabricar», tocá «Ya lo mecanicé…» y marcá cada sello o cada planchuela entera: Hecho, Falta repaso, Retocar o Rehacer. Lo que falta repasar queda en Fabricando hasta que lo marques hecho.',
        icon: ListTodo,
      },
    ],
  },
  {
    id: 73,
    date: '2026-10-27',
    title: 'Pedidos desde WhatsApp',
    version: '1.91',
    slides: [
      {
        heading: 'Cargá el pedido desde el chat de WhatsApp',
        body: 'En WhatsApp Web, con la extensión de Alcohn, tocá «Crear pedido» en el chat. En el panel lateral se abre el mismo formulario de Nuevo pedido con el teléfono, el nombre y el mail del cliente ya cargados. La primera vez te pide entrar con tu usuario de la app.',
        icon: MessageCircle,
      },
    ],
  },
  {
    id: 74,
    date: '2026-10-27',
    title: 'Links de Andreani a nombre de otra persona',
    version: '1.92',
    slides: [
      {
        heading: 'La app revisa los links de Andreani',
        body: 'Si el cliente completa el link a nombre de otra persona, la app lo detecta: abre el link, anota a nombre de quién quedó y con qué seguimiento, y empareja la etiqueta por ese número. Lo hace solo al tocar «Traer etiquetas».',
        icon: Link2,
      },
      {
        heading: 'Mirá si el cliente ya completó el link',
        body: 'En Pedidos, pasá el mouse por el ícono del link de Andreani: dice si todavía no lo completó o a nombre de quién está la etiqueta. En Huérfanos, el pedido sugerido ya aparece elegido.',
        icon: Truck,
      },
    ],
  },
  {
    id: 75,
    date: '2026-10-29',
    title: 'Rehacer vuelve a Programas',
    version: '1.93',
    slides: [
      {
        heading: 'Un sello en Rehacer vuelve a Vectores',
        body: 'Aunque siga figurando en el programa donde falló, aparece en el panel Vectores con “Falló en …”. Al agregarlo a un programa nuevo, se mueve solo: queda la traza en el viejo y entra al nuevo.',
        icon: RefreshCw,
      },
    ],
  },
  {
    id: 76,
    date: '2026-10-29',
    title: 'Mesa: si entra el diseño, se puede soltar',
    version: '1.94',
    slides: [
      {
        heading: 'Ya no frena por el corte final',
        body: 'Si el diseño entra en la planchuela, lo podés soltar aunque falte un poco para el corte. Los “mm libres” son el alto de diseño que todavía cabe. Si falta cola de corte, la app avisa y no te bloquea.',
        icon: Ruler,
      },
    ],
  },
  {
    id: 77,
    date: '2026-10-29',
    title: 'Planchuela C: los 400 mm de verdad',
    version: '1.95',
    slides: [
      {
        heading: 'La Chica vuelve a tener 400 mm útiles',
        body: 'Había un desfase de ~9 mm en el largo de las planchuelas de la C. Los “mm libres” ahora coinciden con lo que se puede soltar, y un sello que entra de diseño ya no se rechaza por la cola de corte al sumarlo al programa.',
        icon: Ruler,
      },
    ],
  },
  {
    id: 78,
    date: '2026-10-30',
    title: 'Pedido desde WhatsApp y seña nueva',
    version: '1.96',
    slides: [
      {
        heading: 'El canal de contacto ya viene cargado',
        body: 'Al crear un pedido desde la extensión de WhatsApp, “Canal de contacto” aparece como WhatsApp. Antes se guardaba igual, pero el campo se veía vacío.',
        icon: MessageCircle,
      },
      {
        heading: 'La seña propuesta ahora es $30.000',
        body: 'Es la seña nueva para sellos chicos, medianos y grandes. Si el sello es XL (5x5, 6x6…), la seña es $50.000: cambiala antes de guardar.',
        icon: WalletCards,
      },
    ],
  },
  {
    id: 79,
    date: '2026-11-03',
    title: 'Envíos: pedidos viejos vuelven a la cola',
    version: '1.97',
    slides: [
      {
        heading: 'Pedidos viejos sin despachar vuelven a Envíos',
        body: 'Si un cliente de hace más de 6 meses paga hoy, el pedido vuelve a aparecer en Correo Argentino (y Andreani) para cargar datos o seguir la etiqueta. Antes solo se veían los de los últimos 6 meses.',
        icon: Truck,
      },
    ],
  },
  {
    id: 80,
    date: '2026-11-05',
    title: 'Corcho: fotos en las ideas',
    version: '1.98',
    slides: [
      {
        heading: 'Las ideas del corcho ahora llevan fotos',
        body: 'Al pinchar una idea, o después al abrirla, sumá hasta 4 fotos con «Agregar foto» o pegando una captura con Ctrl + V. Cualquiera del equipo puede sumar fotos a cualquier idea.',
        icon: ImageIcon,
      },
      {
        heading: 'Con votos, las fotos se quedan',
        body: 'Podés sacar una foto que subiste mientras nadie votó la idea. Cuando ya tiene votos se pueden agregar más, pero no sacar.',
        icon: Lock,
      },
    ],
  },
  {
    id: 81,
    date: '2026-11-06',
    title: 'Producción: actualizar el archivo base',
    version: '1.99',
    slides: [
      {
        heading: 'El archivo base se actualiza desde Producción',
        body: 'En la columna Archivo base podés subir el diseño, o con clic derecho reemplazarlo, descargarlo o eliminarlo. También está en el clic derecho de la fila.',
        icon: Upload,
      },
      {
        heading: 'Si lo reemplazás, el vector se borra',
        body: 'El diseño nuevo deja sin efecto el vector anterior. Hay que vectorizar ese sello de nuevo.',
        icon: ImageIcon,
      },
    ],
  },
  {
    id: 82,
    date: '2026-11-10',
    title: 'Abecedarios con set de números',
    version: '2.00',
    slides: [
      {
        heading: 'Abecedario con set de números',
        body: 'Al cargar un abecedario, al lado de Mayúscula y Minúscula está «Números (0-9)». Sumás los sets de a uno y ya no hay que cargar cada número como carácter extra.',
        icon: Type,
      },
      {
        heading: 'El cliente lo ve en WhatsApp',
        body: 'En los mensajes del pedido el abecedario aparece como «ABC + set de números», y el set también sale en la hoja de fabricación.',
        icon: MessageCircle,
      },
    ],
  },
  {
    id: 83,
    date: '2026-11-10',
    title: 'Andreani solo con pedido completo',
    version: '2.01',
    slides: [
      {
        heading: 'Link Andreani cuando está todo Hecho',
        body: 'El link de envío sale recién cuando sello, soldador, mango y lo que haya están Hecho. Si lo último fue un accesorio, primero el cobro del restante y después el mensaje del link.',
        icon: Link2,
      },
      {
        heading: 'Etiqueta solo con todo listo',
        body: 'En Envíos → Andreani, el PDF se puede bajar cuando la venta está Transferido y además todos los ítems están Hecho.',
        icon: Package,
      },
    ],
  },
  {
    id: 84,
    date: '2026-11-12',
    title: 'Huérfanos Andreani sin link',
    version: '2.02',
    slides: [
      {
        heading: 'Asignar huérfanos a pedidos sin link',
        body: 'En Envíos → Andreani → Huérfanos, tocá «Ver todos los Andreani» y en «Elegir pedido» aparecen todos los pedidos por Andreani que todavía no se despacharon, aunque no se les haya mandado el link.',
        icon: Filter,
      },
    ],
  },
  {
    id: 85,
    date: '2026-11-13',
    title: 'Puntos sueltos, medida y notas',
    version: '2.03',
    slides: [
      {
        heading: 'Revisión avisa los puntos sueltos',
        body: 'Si quedó un punto colgado lejos del logo, la tarjeta lo avisa y lo podés quitar. Si no lo tocás, se quita solo al confirmar, y el logo ya no queda corrido.',
        icon: ScanSearch,
      },
      {
        heading: 'Podés volver atrás desde la medida',
        body: 'Si al confirmar aparece «Confirmar medida de fabricación», ahora sale antes de guardar: «Volver a revisión» lo cierra y el vector sigue en su tarjeta.',
        icon: Ruler,
      },
      {
        heading: 'Notas del Inicio en grande',
        body: 'Tocá una nota y se abre con todo el texto, quién la escribió y cuándo.',
        icon: Pin,
      },
      {
        heading: 'Cambiar archivos no avisa al cliente',
        body: 'Subir o cambiar la base o el vector de un pedido ya no le manda WhatsApp al cliente.',
        icon: MessageCircle,
      },
    ],
  },
  {
    id: 86,
    date: '2026-11-18',
    title: 'Datos de envío cargados por Francisco',
    version: '2.04',
    slides: [
      {
        heading: 'Francisco carga los datos de envío',
        body: 'En Correo Argentino y Vía Cargo, Francisco le pide los datos al cliente por WhatsApp, se los muestra para que los confirme y los deja en el pedido. En Envíos aparecen como «Francisco — sin confirmar»: revisalos y tocá Confirmar.',
        icon: Truck,
      },
    ],
  },
  {
    id: 87,
    date: '2026-11-25',
    title: 'Confirmaciones y vacaciones pasadas',
    version: '2.05',
    slides: [
      {
        heading: 'Eliminar un pedido pide confirmación',
        body: 'Al tocar «Eliminar pedido» aparece un cartel preguntando si estás seguro. Solo se borra si apretás «Sí».',
        icon: Trash2,
      },
      {
        heading: 'Vos decidís si sale el WhatsApp al editar',
        body: 'Cuando cambiás valor, seña, diseño o sellos de un pedido, la app te pregunta si le manda el WhatsApp al cliente. Solo se manda con «Sí, enviar».',
        icon: MessageCircle,
      },
      {
        heading: 'Cargá las vacaciones que ya te tomaste',
        body: 'En tu perfil ya podés elegir días pasados al cargar vacaciones. Una vez cargadas, para cambiarlas o borrarlas pedíselo al admin.',
        icon: CalendarDays,
      },
    ],
  },
  {
    id: 88,
    date: '2026-11-27',
    title: 'Etiquetas de Vía Cargo',
    version: '2.06',
    slides: [
      {
        heading: 'Imprimí las etiquetas de Vía Cargo',
        body: 'En Envíos → Via Cargo, «Imprimir etiquetas» baja un PDF de 100×152 para la Zebra: arriba nuestros datos, abajo el destinatario, y el contenido del pedido con los logos de los sellos y los accesorios. También podés imprimir una sola con el botón de la impresora en cada fila.',
        icon: Printer,
      },
      {
        heading: 'Datos de Vía Cargo con su propio formulario',
        body: 'Cargar o Confirmar en Vía Cargo abre un formulario con nombre, DNI, dirección o sucursal, CP, teléfono y email. Ya no pasa el pedido a Correo ni sube nada a MiCorreo.',
        icon: Truck,
      },
    ],
  },
  {
    id: 89,
    date: '2026-12-03',
    title: 'WhatsApp en gastos',
    version: '2.07',
    slides: [
      {
        heading: 'Lo que cobra Meta por WhatsApp, en Gastos automáticos',
        body: 'Gastos automáticos suma WhatsApp: lo que cobra Meta por los mensajes de plantillas (marketing y utilidad) y por las respuestas cuando se pasa el cupo gratis del mes. Se carga solo todos los días y entra en Economía con IVA, igual que Meta Ads.',
        icon: MessageCircle,
      },
    ],
  },
  {
    id: 90,
    date: '2026-12-03',
    title: 'Dashboard comercial',
    version: '2.08',
    slides: [
      {
        heading: 'Comercial Web ahora es Comercial, con un dashboard',
        body: 'En Comercial hay una página nueva, Dashboard: cuánto se gasta en publicidad por campaña y anuncio y qué vuelve (chats, mockups y compras), cómo convierte la web, cómo terminan los chats de WhatsApp según de dónde llegan y quién los atiende, y cómo viene el mes (facturado, gastos y gastos de Francisco). Lo de siempre sigue en Tienda web.',
        icon: BarChart3,
      },
      {
        heading: 'Cada anuncio dice cuánto aporta',
        body: 'La pauta se muestra con IVA y cada anuncio tiene su aporte: lo vendido menos fabricación y publicidad, lo que deja para pagar sueldos y fijos. Arriba, la cuenta del mes: lo que aporta la pauta más el resto de las ventas, menos sueldos y fijos, da el resultado de Economía.',
        icon: Target,
      },
    ],
  },
  {
    id: 91,
    date: '2026-12-11',
    title: 'Andreani en automático',
    version: '2.09',
    slides: [
      {
        heading: 'Etiquetas y seguimientos de Andreani, solos',
        body: 'A las 8, 14 y 18 h la app trae las etiquetas nuevas y actualiza los seguimientos sin que toques nada: los pedidos que Andreani ya recibió pasan a Despachado y al cliente le llega el seguimiento. Los botones siguen estando para cuando lo necesites antes.',
        icon: Truck,
      },
      {
        heading: 'Links listos antes de la foto',
        body: 'La app mira qué pedidos de Andreani tienen sellos haciéndose o hechos sin foto y genera los links que falten, uno por pedido. Si hay 12 pedidos así y 5 links disponibles, genera 7. Lo revisa cada hora de 9 a 19 h.',
        icon: Link2,
      },
      {
        heading: 'Cuándo corrió y cuándo vuelve a correr',
        body: 'En el panel de etiquetas de Andreani dice el horario, la próxima corrida y cómo salió la última (✓ o ✗). Si falló, por ejemplo porque el túnel de la oficina estaba caído, lo reintenta a los 20 minutos.',
        icon: RefreshCw,
      },
    ],
  },
  {
    id: 92,
    date: '2026-12-14',
    title: 'Pedidos sin mensajes automáticos',
    version: '2.10',
    slides: [
      {
        heading: 'Que no le llegue ningún WhatsApp automático',
        body: 'Al cargar un pedido, si marcás «No enviar aviso de confirmación», aparece otra casilla: «Tampoco mandar mensajes automáticos por el resto del pedido». Con esa marcada, al cliente no le llega ningún WhatsApp automático de ese pedido: ni diseño listo, ni pedido listo, ni envío, ni recordatorios.',
        icon: MessageCircle,
      },
    ],
  },
  {
    id: 93,
    date: '2026-12-14',
    title: 'Mejoras del editor de vectores y de Programas',
    version: '2.10',
    slides: [
      {
        heading: 'Estirar sin mantener la proporción',
        body: 'En «Editar a mano», lo elegido ahora tiene tiradores también en los lados: estiran solo a lo ancho o solo a lo alto. En las esquinas, con Shift apretado, se escala libre. Y si al separar o estirar letras algo queda fuera del rectángulo del dibujo, el archivo se agranda: ya no se corta.',
        icon: Scaling,
      },
      {
        heading: 'Elegir un hueco solo',
        body: 'Doble clic adentro de un hueco (el ojo de una letra, un recorte interno) lo elige solo: se puede mover, escalar o, en Grosor, «+ Hueco» / «− Hueco» para agrandarlo o achicarlo en paralelo sin tocar el resto de la pieza.',
        icon: Layers,
      },
      {
        heading: 'Chequeo de fresa: de a un lugar',
        body: 'En diseños con mucho detalle, la corrección automática se puede cancelar. Y si elegís un lugar en la lista, aparece «Corregir solo este lugar», que es mucho más rápido.',
        icon: Wand2,
      },
      {
        heading: 'Lo que corregís en la Mesa queda en el sello',
        body: 'Al corregir un vector desde la Mesa de Programas, «Usar y guardar en el sello» lo guarda en el sello: Producción ya muestra el vector corregido y es el que se usa de ahí en adelante, también si se rehace.',
        icon: Wand2,
      },
      {
        heading: 'La 0,2 toma la palabra entera',
        body: 'Si una letra de una palabra lleva la pasada fina, la llevan todas, también en nombres grandes sobre un texto chico (como «DECOREP» sobre «MUEBLES»): ya no quedan letras sueltas sin la 0,2.',
        icon: Layers,
      },
      {
        heading: 'Repaso completo por defecto',
        body: 'En la Mesa de Programas, cada sello arranca con «Repaso completo» de la 0,2. Si el chequeo ve que alcanza con menos, te lo sugiere abajo de las opciones. En Asignar fotos ya no aparecen las pruebas internas.',
        icon: ImageIcon,
      },
    ],
  },
  {
    id: 94,
    date: '2026-12-18',
    title: 'Editor de muestras',
    version: '2.11',
    slides: [
      {
        heading: 'Mockups ahora es un editor',
        body: 'Cargás el logo y lo retocás ahí mismo, como en Photoshop: pincel, goma, seleccionar y mover letras, engrosar o afinar. Podés tener varias muestras abiertas en pestañas y quedan guardadas si recargás.',
        icon: PencilRuler,
      },
      {
        heading: 'Ves si la fresa pasa, antes de mandarla',
        body: 'Cada medida dice si sale bien, cuántos problemas graves tiene y cuántos se notan. En el logo se marcan en rojo y amarillo; tocás uno y te lleva ahí. También te dice desde qué medida sale sin problemas graves.',
        icon: ScanSearch,
      },
      {
        heading: 'Generar usa lo que editaste',
        body: 'La muestra se arma con tu dibujo, con medidas y precios, y queda en el historial. Por ahora no se le manda sola al cliente por WhatsApp: mandásela vos. Si a una medida le quedan problemas graves, te avisa antes. En el historial, clic derecho → «Abrir en el editor» para retocar una muestra vieja.',
        icon: Wand2,
      },
    ],
  },
  {
    id: 95,
    date: '2026-12-18',
    title: 'Muestras en más materiales y productos',
    version: '2.12',
    slides: [
      {
        heading: 'Más materiales y en productos',
        body: 'Las muestras salen con el generador nuevo de la web: cuero, madera, cuerina, cartón, cerámica, lacre, jabón, pan, fruta, hielo y chocolate, y el logo puesto en productos (billetera, cinturón, tabla de picada, taza, caja kraft y más) a la medida real.',
        icon: Package,
      },
      {
        heading: 'Si la fresa no pasa, sale rellenado',
        body: 'Ya no hace falta corregir todo para mandar la muestra: las imágenes se arman como va a quedar el sello a la medida marcada, con lo que la fresa no saca rellenado. Cada medida dice qué parte se rellena (baja al agrandar).',
        icon: ScanSearch,
      },
      {
        heading: 'Solo pintado, sin círculos',
        body: 'En el logo, lo que no sale se pinta de rojo (grave) o naranja (se nota). Tocás un lugar de la lista y el logo se acerca ahí.',
        icon: PencilRuler,
      },
    ],
  },
  {
    id: 96,
    date: '2026-12-18',
    title: 'Texto, formas, pluma y colores en Mockups',
    version: '2.13',
    slides: [
      {
        heading: 'Texto con fuentes, recto o en arco',
        body: 'Herramienta Texto (T): elegís la fuente (también las de tu compu o un archivo), el alto en mm del sello y si va recto o en arco arriba/abajo, como en los sellos redondos. Además Forma (U: rectángulo, círculo, línea) y Pluma (P: trazados con curvas). Se ven en azul hasta que tocás Aplicar o Enter. Para un sello solo de texto: Empezar en blanco.',
        icon: Type,
      },
      {
        heading: 'Colores: elegís qué queda',
        body: 'Con Colores ves el logo original en colores y elegís cuáles quedan en negro (en el sello) y cuáles en blanco. Sirve para fotos o logos de varios colores.',
        icon: ImageIcon,
      },
      {
        heading: 'La muestra en grande y al instante',
        body: 'Ver muestra (arriba a la derecha) muestra las imágenes en grande y se actualizan solas al cambiar la medida o el dibujo; en productos ves el logo al instante mientras se arma. Guardar usa esas imágenes, así que es mucho más rápido.',
        icon: ZoomIn,
      },
    ],
  },
  {
    id: 97,
    date: '2026-12-18',
    title: 'En la muestra solo se rellena lo rojo',
    version: '2.14',
    slides: [
      {
        heading: 'Lo naranja es solo aviso',
        body: 'Lo rojo (grave) hay que corregirlo: si no, en la muestra sale rellenado como va a quedar el sello. Lo naranja (detalle fino) se marca para que lo veas, pero en la muestra sale como está dibujado.',
        icon: ScanSearch,
      },
      {
        heading: 'Menos rojo de mentira',
        body: 'Las líneas finas y borrosas del logo ya no se marcan como problemas graves (antes se leían cortadas en pedacitos), y una rendija al límite de la fresa sale en naranja, no en rojo.',
        icon: Wand2,
      },
    ],
  },
  {
    id: 98,
    date: '2026-12-18',
    title: 'Capas y versiones en Mockups',
    version: '2.15',
    slides: [
      {
        heading: 'Texto y formas como capas',
        body: 'Lo que hacés con Texto, Forma o Pluma queda como capa: la podés volver a tocar cuando quieras, ocultar, subir o bajar, o pasar al dibujo para retocarla con pincel. La lista está abajo a la derecha del lienzo.',
        icon: Layers,
      },
      {
        heading: 'Cada muestra guarda sus versiones',
        body: 'Cada vez que guardás queda una versión nueva y ninguna se pisa. Si abrís la muestra de un compañero desde el Historial y la cambiás, se guarda como versión 2 y la de él queda igual. El botón Versiones muestra todas, quién la hizo y cuándo.',
        icon: RefreshCw,
      },
    ],
  },
  {
    id: 99,
    date: '2026-12-18',
    title: 'Chequeo de fresa: «partes que se pegan»',
    version: '2.16',
    slides: [
      {
        heading: 'Partes, no solo letras',
        body: 'El aviso ahora dice «Partes que se pegan»: pueden ser letras o cualquier parte del dibujo. Y los pedacitos de una línea finita que se desvanece ya no se marcan como partes que se pegan.',
        icon: ScanSearch,
      },
    ],
  },
  {
    id: 100,
    date: '2026-12-19',
    title: 'Programas: fecha de venta, atraso y Enviar a',
    version: '2.17',
    slides: [
      {
        heading: 'Cuándo se vendió y si va atrasado',
        body: 'Al elegir un sello en el generador de programas ves la fecha de venta y si pasó la meta de 72 h: «atrasado 2 días hábiles», «hoy se cumplen las 72 h» o los días que quedan. Cuentan solo los días hábiles.',
        icon: CalendarDays,
      },
      {
        heading: 'Enviar un sello a otro programa',
        body: 'Clic derecho sobre un sello de la mesa → «Enviar a» y elegís otro programa que todavía no se hizo, de esa máquina o de la otra (Chica ↔ Grande) si el sello entra. Sale de uno y entra en el otro.',
        icon: Layers,
      },
    ],
  },
  {
    id: 101,
    date: '2026-12-22',
    title: 'Novedades',
    version: '2.18',
    slides: [
      {
        heading: 'La CNC en vivo desde la app',
        body: 'En el menú hay una sección nueva, Cámara: muestra la CNC Chica en vivo, con unos segundos de demora. Funciona desde cualquier lugar con tu usuario.',
        icon: Video,
      },
    ],
  },
  {
    id: 102,
    date: '2026-12-23',
    title: 'Novedades',
    version: '2.19',
    slides: [
      {
        heading: 'Precios nuevos de accesorios',
        body: 'Soldador $115.000, base remachadora $70.000 y mango de golpe $65.000 (transferencia). Ya se completan solos al cargar un pedido.',
        icon: WalletCards,
      },
    ],
  },
  {
    id: 103,
    date: '2026-12-23',
    title: 'Programas: botón HACIENDO',
    version: '2.20',
    slides: [
      {
        heading: 'HACIENDO, sin vueltas',
        body: 'En Programas hay un botón HACIENDO siempre a mano: tocalo al dejar la CNC corriendo, aunque el programa no haya pasado por Aspire. Si algún sello no se está haciendo, lo marcás, ponés por qué y vuelve a la cola.',
        icon: Flag,
      },
      {
        heading: 'Si algo salió mal, queda el motivo',
        body: 'Al marcar un sello como Retocar o Rehacer desde Programas, la app te pregunta por qué. Los Rehacer quedan en Errores y se le avisa al cliente, igual que desde Pedidos.',
        icon: AlertTriangle,
      },
    ],
  },
  {
    id: 104,
    date: '2026-12-24',
    title: 'La app en el celular',
    version: '2.21',
    slides: [
      {
        heading: 'La app, cómoda en el celular',
        body: 'Ahora hay una barra abajo con Inicio, Pedidos, Producción y Avisos. Tocá Más para ver el resto de las pantallas. En la computadora no cambia nada.',
        icon: Smartphone,
      },
      {
        heading: 'Pedidos y Producción en tarjetas',
        body: 'En el celular cada pedido es una tarjeta: tocá Detalle para ver todo y los tres puntitos para las opciones que en la computadora están en el clic derecho.',
        icon: MousePointerClick,
      },
    ],
  },
];

/** La tanda de novedades más reciente publicada, o null si todavía no hay ninguna. */
export function getLatestChangelogEntry(): ChangelogEntry | null {
  return CHANGELOG_ENTRIES.reduce<ChangelogEntry | null>(
    (latest, entry) => (!latest || entry.id > latest.id ? entry : latest),
    null,
  );
}

/** Entradas desde un id inclusive (útil en /dev para ver lo pendiente de publicar). */
export function getChangelogEntriesFrom(minId: number): ChangelogEntry[] {
  return CHANGELOG_ENTRIES.filter((e) => e.id >= minId).sort((a, b) => a.id - b.id);
}
