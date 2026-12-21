import type { MecanizadoPersonalizado } from '@/lib/pedidos/mecanizadoPersonalizado';

// Enums
export type FabricationState = 'SIN_HACER' | 'HACIENDO' | 'VERIFICAR' | 'HECHO' | 'REHACER' | 'RETOCAR' | 'PROGRAMADO';
export type SaleState = 'SEÑADO' | 'FOTO_ENVIADA' | 'TRANSFERIDO' | 'DEUDOR';
export type ShippingState =
  | 'SIN_ENVIO'
  | 'HACER_ETIQUETA'
  | 'ERROR_ETIQUETA'
  | 'ETIQUETA_LISTA'
  | 'DESPACHADO'
  | 'SEGUIMIENTO_ENVIADO';
export type ShippingCarrier = 'ANDREANI' | 'CORREO_ARGENTINO' | 'VIA_CARGO' | 'OTRO' | 'RETIRO_EN_PERSONA' | 'DHL';
export type ShippingServiceDest = 'DOMICILIO' | 'SUCURSAL';
export type ShippingOption = 
  | 'ANDREANI_DOMICILIO' 
  | 'ANDREANI_SUCURSAL' 
  | 'CORREO_ARGENTINO_DOMICILIO' 
  | 'CORREO_ARGENTINO_SUCURSAL' 
  | 'VIA_CARGO_DOMICILIO' 
  | 'VIA_CARGO_SUCURSAL' 
  | 'OTRO'
  | 'RETIRO_EN_PERSONA'
  | 'DHL'
  | 'NONE';
export type ShippingOriginMethod = 'RETIRO_EN_ORIGEN' | 'ENTREGA_EN_SUCURSAL';
export type StampType = '3MM' | 'ALIMENTO' | 'CLASICO' | 'ABC' | 'LACRE' | 'PERSONALIZADO';
export type ItemType = 'SELLO' | 'ABECEDARIO' | 'SOLDADOR' | 'MANGO_GOLPE' | 'BASE_REMACHADORA';
export type SoldadorPower = '100W' | '200W';
export type AbecedarioCase = 'MAYUSCULA' | 'MINUSCULA' | 'AMBAS';
export type AbecedarioExtraLetterCounts = Record<string, number>;

export interface ItemConfig {
  soldadorPower?: SoldadorPower;
  /** Solo tipo PERSONALIZADO: rosca, profundidades y perfilado recto. */
  mecanizado?: MecanizadoPersonalizado;
  abecedarioTipografia?: string;
  abecedarioAlturaMm?: number;
  abecedarioMayusculas?: number;
  abecedarioMinusculas?: number;
  /** Sets de números del 0 al 9. */
  abecedarioNumeros?: number;
  abecedarioExtraLetterCounts?: AbecedarioExtraLetterCounts;
  abecedarioSpecialCharsCount?: number;
  abecedarioSpecialCharsDescription?: string;
  /** Compat: derivado de los contadores de juegos. */
  abecedarioCase?: AbecedarioCase;
  /** Compat: resumen de letras extra y caracteres especiales. */
  abecedarioExtraLetters?: string;
}
export type AspireState =
  | 'Aspire G'
  | 'Aspire G Check'
  | 'Aspire C'
  | 'Aspire C Check'
  | 'Aspire XL'
  | 'Aspire XL Check';
// Claves normalizadas para ordenar/filtrar cuando Aspire y Fabricación comparten columna en UI
export type AspireSortKey =
  | 'ASPIRE_Aspire_G'
  | 'ASPIRE_Aspire_G_Check'
  | 'ASPIRE_Aspire_C'
  | 'ASPIRE_Aspire_C_Check'
  | 'ASPIRE_Aspire_XL'
  | 'ASPIRE_Aspire_XL_Check';
export type ProductionFabricacionAspireKey = FabricationState | AspireSortKey;
export type MachineType = 'C' | 'G' | 'XL';
export type ProgressStep = 
  | 'HECHO'
  | 'FOTO'
  | 'TRANSFERIDO'
  | 'HACER_ETIQUETA'
  | 'ERROR_ETIQUETA'
  | 'ETIQUETA_LISTA'
  | 'DESPACHADO'
  | 'SEGUIMIENTO_ENVIADO';

// Interfaces
export interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  phoneE164: string;
  email?: string;
  dni?: string;
  /** Cliente interno (p. ej. pruebas). Excluido de Comercial/WhatsApp. */
  isInternal?: boolean;
}

export interface Task {
  id: string;
  orderId: string;
  title: string;
  description?: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  createdAt: string;
  completedAt?: string;
  dueDate?: string;
}

export interface ReworkCharge {
  id: string;
  selloId: string;
  motivo: string;
  descripcion: string | null;
  monto: number;
  concepto: string | null;
  cobrado: boolean;
  createdAt: string;
}

export type OrderType = 'VENTA' | 'PRUEBA' | 'REGALO' | 'GARANTIA';

/** Revisión del link Andreani asignado (`envios_andreani_links`, worker check-links). */
export interface AndreaniLinkRevision {
  revisadoEn: string | null;
  /** Cuándo se vio completado por primera vez; null = sin usar a la fecha de `revisadoEn`. */
  usadoEn: string | null;
  /** Nombre con el que se completó (puede no ser el cliente). */
  destinatario: string | null;
  tracking: string | null;
}

export interface Order {
  id: string;
  customer: Customer;
  orderDate: string; // ISO o YYYY-MM-DD (fecha de negocio)
  createdAt?: string | null; // ISO, cuando se creó la orden en el sistema
  /** Fecha en que el pedido pasó a Seguimiento Enviado (`ordenes.seguimiento_enviado_at`). */
  seguimientoEnviadoAt?: string | null;
  /** Tipo de pedido. Default VENTA. No se puede cambiar después de creado. */
  orderType?: OrderType;
  /** Motivo obligatorio cuando orderType = PRUEBA. */
  testReason?: string | null;
  /** `ordenes.sin_mensajes_automaticos`: no se manda ningún WhatsApp automático de este pedido. */
  autoMessagesMuted?: boolean;
  /** Pedido original si este es una Garantía (rehacer post-entrega). */
  originOrderId?: string | null;
  takenBy?: { id: string; name: string } | null;
  totalValue: number;
  fabricationCostTotal?: number | null;
  fabricationMarginTotal?: number | null;
  depositValueOrder?: number | null;
  restPaidAmountOrder?: number | null;
  saleStateOrder?: SaleState | null;
  saleStateOrderChangedAt?: string | null;
  deadlineAt?: string | null;
  paidAmountCached: number;
  balanceAmountCached: number;
  /** Origen del pedido (`ordenes.origen`); p. ej. `'Web'` en checkout ecommerce */
  origen?: string | null;
  /** `ordenes.metodo_pago` (web): 'Transferencia', 'Openpay', 'Internacional'… */
  metodoPago?: string | null;
  /** Vinculación a `direcciones` en Supabase; indica si ya hay datos de envío cargados */
  direccionId?: string | null;
  /** Usuario que cargó por primera vez los datos de envío */
  shippingDataLoadedBy?: { id: string; name: string } | null;
  /** Fecha/hora de la primera carga de datos de envío */
  shippingDataLoadedAt?: string | null;
  /** Si los datos de envío fueron editados después de la carga inicial */
  shippingDataEdited?: boolean;
  /** Subida a MiCorreo en curso (desde `ordenes.micorreo_subiendo_at`) */
  micorreoUploadingAt?: string | null;
  /** Estado interno del flujo de etiqueta MiCorreo */
  labelState?: LabelState | null;
  labelErrorCode?: string | null;
  labelErrorMessage?: string | null;
  labelGeneratedAt?: string | null;
  labelPaidAt?: string | null;
  /** Último mensaje de error al subir etiqueta a MiCorreo (desde `ordenes.error_etiqueta_mensaje`) */
  shippingLabelError?: string | null;
  shipping: {
    carrier: ShippingCarrier | null;
    service: ShippingServiceDest | null;
    origin: ShippingOriginMethod;
    trackingNumber?: string | null;
  };
  /** Link Andreani de pago asignado desde el pool (`envios_andreani_links`). */
  andreaniLinkUrl?: string | null;
  /** Lo que leyó la revisión de links del worker sobre el link asignado (null = nunca revisado). */
  andreaniLinkRevision?: AndreaniLinkRevision | null;
  /**
   * True si la orden tiene o tuvo un link Andreani con `orden_id`
   * (estado `asignado` o `descartado`). Economía no imputa ese envío a ventas.
   */
  andreaniTuvoLink?: boolean;
  items: OrderItem[];
  tasks?: Task[];
  progressStep?: ProgressStep;
  /** Cargos extra ligados a un Rehacer (informativos; no suman al restante). */
  reworkCharges?: ReworkCharge[];
  /** País del pedido internacional (null = pedido nacional). Los montos del pedido están en su moneda. */
  international?: import('@/lib/internacional').PaisInternacional | null;
  /** Envío DHL cobrado al cliente, en moneda local. */
  internationalShipping?: number | null;
  /** Datos de destino DHL (notas_web.international.shippingForm). */
  internationalAddress?: Record<string, string> | null;
  /** Datos de envío que cargó Francisco (bot) tras confirmarlos con el cliente: falta que el equipo los confirme. */
  shippingLoadedByBot?: boolean;
  /** El envío ya está pagado (`ordenes.envio_pagado`, p. ej. pago web con Openpay): no se suma al restante. */
  shippingPaid?: boolean;
}

export type LabelState = 'pendiente' | 'generando' | 'generada' | 'pagando' | 'pagada' | 'error';

export interface OrderItem {
  id: string;
  orderId: string;
  designName: string;
  requestedWidthMm: number;
  requestedHeightMm: number;
  /** Medida de fabricación confirmada al subir SVG (mm). Null = usar requested* como fallback. */
  fabricationWidthMm?: number | null;
  fabricationHeightMm?: number | null;
  itemType?: ItemType;
  stampType: StampType;
  itemConfig?: ItemConfig;
  /** Ítem sin cargo (regalo). En órdenes REGALO todos van true. */
  isGift?: boolean;
  itemValue?: number | null;
  fabricationCostItem?: number | null;
  fabricationMarginItem?: number | null;
  fabricationState: FabricationState;
  isPriority: boolean;
  saleState: SaleState;
  shippingState: ShippingState;
  depositValueItem?: number | null;
  restPaidAmountItem?: number | null;
  paidAmountItemCached: number;
  balanceItemCached: number;
  notes?: string;
  program?: string; // Nombre del programa (programa_nombre en BD)
  mockupSolicitudId?: string | null;
  files?: {
    baseUrl?: string;
    vectorUrl?: string;
    vectorPreviewUrl?: string; // Preview PNG para archivos EPS
    photoUrl?: string;
  };
  contact: { 
    channel: 'WHATSAPP' | 'INSTAGRAM' | 'FACEBOOK' | 'MAIL' | 'WEB' | 'OTRO'; 
    phoneE164: string; 
  };
  carrierBlock?: { 
    carrier: ShippingCarrier; 
    service: ShippingServiceDest; 
  };
  trackingNumber?: string | null;
}

// UI State Types
export interface Filters {
  dateRange?: {
    from: string;
    to: string;
  };
  fabrication?: FabricationState[];
  sale?: SaleState[];
  shipping?: ShippingState[];
  types?: StampType[];
  channels?: ('WHATSAPP' | 'INSTAGRAM' | 'FACEBOOK' | 'MAIL' | 'WEB')[];
  uploaders?: string[];
  /** Tipo de pedido. Vacío / ausente = todos. */
  orderTypes?: OrderType[];
}

export interface SortCriteria {
  field: 'fecha' | 'cliente' | 'fabricacion' | 'venta' | 'envio' | 'valor' | 'restante';
  dir: 'asc' | 'desc';
}

export interface SortState {
  fabricationPriority: FabricationState[];
  criteria: SortCriteria[];
}

// Production Types
export type ProductionState = 'PENDIENTE' | 'EN_PROGRESO' | 'COMPLETADO' | 'REVISAR' | 'REHACER';
export type VectorizationState = 'BASE' | 'VECTORIZADO' | 'DESCARGADO' | 'EN_PROCESO' | 'ERROR';
export type ProgramType = 'ILLUSTRATOR' | 'PHOTOSHOP' | 'COREL' | 'AUTOCAD' | 'OTRO';

export interface ProductionTask {
  id: string;
  orderId: string;
  title: string;
  description?: string;
  dueDate?: string;
  status: ProductionState;
  createdAt: string;
  completedAt?: string;
  assignedTo?: string;
}

export interface ProductionItem {
  id: string;
  orderId: string;
  clienteId?: string | null;
  customerName?: string | null;
  /** Solo para buscar por cliente; no se muestra como columna. */
  customerPhone?: string | null;
  date?: string; // Fecha del sello (columna fecha en BD), formato YYYY-MM-DD
  itemType?: ItemType;
  designName: string;
  requestedWidthMm: number;
  requestedHeightMm: number;
  /** Medida de fabricación confirmada al subir SVG (mm). Null = usar requested* como fallback. */
  fabricationWidthMm?: number | null;
  fabricationHeightMm?: number | null;
  stampType: StampType;
  productionState: ProductionState;
  isPriority: boolean;
  vectorizationState: VectorizationState;
  /** Nombre del programa (programa_nombre). Solo lectura en Producción. */
  program: string;
  /** FK real a programa. Null = texto histórico o pieza suelta. */
  programId?: string | null;
  /** Por qué salió del último programa (SIN_MATERIAL, etc.). */
  motivoSalidaPrograma?: string | null;
  /** Motivo de fallo de importación en Aspire; se limpia al reimportar bien. */
  noImportadoMotivo?: string | null;
  aspireState?: AspireState | null;
  machine?: MachineType | null;
  notes?: string;
  deadline?: string | null; // Fecha límite del sello
  takenBy?: { id: string; name: string } | null; // Usuario que subió el pedido
  mockupSolicitudId?: string | null;
  /** Tipo de la orden del sello (badge PRUEBA / REGALO en Producción). */
  orderType?: OrderType;
  /** Ítem regalo (sin cargo) dentro de una venta. */
  isGift?: boolean;
  itemConfig?: ItemConfig;
  files?: {
    baseUrl?: string;
    vectorUrl?: string;
    vectorPreviewUrl?: string; // Preview (PNG/SVG) para archivos EPS
    photoUrl?: string;
  };
  tasks?: ProductionTask[];
}

// Program Types
export type ProgramStatus = 'active' | 'inactive';
export type ProgramCategory = 'PRODUCTION' | 'DESIGN' | 'ADMINISTRATION' | 'QUALITY' | 'OTHER';
export type ProgramMachineType = 'C' | 'G' | 'XL' | 'ABC'; // Para programas (incluye ABC)
export type ProgramLifecycleState = 'BORRADOR' | 'LISTO' | 'BLOQUEADO' | 'EN_FABRICACION' | 'FINALIZADO';
export type StampSize = 63 | 38 | 25 | 19 | 12;
export type PlanchuelaSize = 12 | 19 | 25 | 38 | 63;

export interface ProgramStamp {
  id: string;
  designName: string;
  widthMm: number;
  heightMm: number;
  /** Medida de fabricación confirmada (mm), si existe; widthMm/heightMm ya la priorizan. */
  fabricationWidthMm?: number | null;
  fabricationHeightMm?: number | null;
  stampType: StampType;
  /** Solo PERSONALIZADO: configuración elegida en Pedidos. */
  mecanizado?: MecanizadoPersonalizado;
  previewUrl?: string;
  vectorPreviewUrl?: string;
  /** Foto del sello (fallback visual si el vector no es imagen). */
  photoUrl?: string;
  /** Nota del pedido/sello (texto completo). */
  notes?: string | null;
  isPriority?: boolean;
  /** Fecha de pedido del sello (columna fecha), YYYY-MM-DD. */
  orderDate?: string;
  deadlineAt?: string;
  createdAt?: string;
  tipoPlanchuela?: PlanchuelaSize | null;
  anchoRealCm?: number | null;
  largoRealCm?: number | null;
  fabricationState?: FabricationState;
  previousFabricationState?: FabricationState | null;
  machine?: ProgramMachineType | null;
  lengthAlongMm?: number;
  /**
   * Solo en elegibles: sello en Rehacer que todavía figura en el programa donde falló
   * (POL-017). Al agregarlo a uno nuevo se transfiere solo.
   */
  failedInProgramId?: string | null;
  failedInProgramName?: string | null;
}

export type ProgramLengthByPlanchuela = Partial<Record<PlanchuelaSize, number>>;

export interface Program {
  id: string;
  name: string; // Formato: "DD MM x(CANTIDAD) y(MÁQUINA)"
  description: string;
  version: string;
  status: ProgramStatus;
  category: ProgramCategory;
  machine: ProgramMachineType;
  stampCount: number;
  productionDate: string; // Fecha en que se hace
  notes?: string;
  fabricationState: FabricationState;
  isVerified: boolean;
  stamps: ProgramStamp[];
  lengthUsed: StampSize;
  /** Largo usado por tipo de planchuela, en mm (incluye pérdida de corte). */
  lengthByPlanchuela: ProgramLengthByPlanchuela;
  estadoPrograma: ProgramLifecycleState;
  bloqueado: boolean;
  dirty: boolean;
  archivoZipUrl?: string | null;
  archivoZipGeneradoAt?: string | null;
  /** Aspire .crv3d chequeado/verificado subido al programa. */
  archivoAspireUrl?: string | null;
  archivoAspireNombre?: string | null;
  archivoAspireSubidoAt?: string | null;
  /** Miniatura 2D extraída del .crv3d (bucket programas-preview). */
  previewUrl?: string | null;
  syncAt?: string | null;
  syncOrigen?: 'GADGET' | 'ARCHIVO_SUBIDO' | null;
  /** Último reporte crudo del gadget / parseo del .crv3d. */
  syncPayload?: Record<string, unknown> | null;
  createdAt: string;
  lastUpdated: string;
  /**
   * Cuándo empezó a fabricarse (último paso de un sello a Haciendo) y cuándo
   * terminó (último paso a Hecho/Verificar), según `estado_historial`.
   * `updated_at` no sirve: lo tocan triggers y relecturas.
   */
  fabricationStartedAt?: string | null;
  finishedAt?: string | null;
  createdBy: string;
  tags?: string[];
  settings?: Record<string, any>;
}

// Form Types
export interface NewOrderFormData {
  /** Solo alta manual: si es true, no se invoca el webhook de confirmación al cliente. */
  skipConfirmationWebhook?: boolean;
  /** Solo con skipConfirmationWebhook: tampoco mandar mensajes automáticos por el resto del pedido. */
  muteAutoMessages?: boolean;
  /** País del pedido internacional (null/undefined = nacional). Montos en moneda local. */
  internationalCountryIso2?: import('@/lib/internacional').PaisInternacional['iso2'] | null;
  /** Tipo de pedido al crear. Default VENTA. */
  orderType?: OrderType;
  /** Motivo obligatorio si orderType = PRUEBA. */
  testReason?: string;
  /**
   * Si orderType = REGALO y el cliente tiene pedidos abiertos:
   * sumar el ítem regalo a esa orden en vez de crear una orden Regalo aparte.
   */
  attachGiftToOrderId?: string | null;
  customer: {
    firstName: string;
    lastName: string;
    phoneE164: string;
    email?: string;
    channel: 'WHATSAPP' | 'INSTAGRAM' | 'FACEBOOK' | 'MAIL' | 'WEB' | 'OTRO';
  };
  order: {
    itemType?: ItemType;
    designName: string;
    requestedWidthMm: number;
    requestedHeightMm: number;
    stampType: StampType;
    /** Solo stampType PERSONALIZADO. */
    mecanizado?: MecanizadoPersonalizado;
    soldadorPower?: SoldadorPower;
    abecedarioTipografia?: string;
    abecedarioAlturaMm?: number;
    abecedarioMayusculas?: number;
    abecedarioMinusculas?: number;
    abecedarioNumeros?: number;
    abecedarioExtraLetterCounts?: AbecedarioExtraLetterCounts;
    abecedarioSpecialCharsCount?: number;
    abecedarioSpecialCharsDescription?: string;
    abecedarioCase?: AbecedarioCase;
    abecedarioExtraLetters?: string;
    notes?: string;
    /** Casilla "Regalo (sin cargo)" en diseños de una Venta. */
    isGift?: boolean;
  };
  values: {
    totalValue: number;
    depositValue: number;
  };
  shipping: {
    carrier: ShippingCarrier;
    service: ShippingServiceDest;
    origin: ShippingOriginMethod;
  };
  files: {
    base?: File;
    vector?: File;
    photo?: File;
  };
  states: {
    fabrication: FabricationState;
    sale: SaleState;
    shipping: ShippingState;
    isPriority: boolean;
    deadline?: Date;
  };
}
