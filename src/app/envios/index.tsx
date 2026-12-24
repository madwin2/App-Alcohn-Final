import { useEffect, useMemo, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { AppMain } from '@/components/layout/AppMain';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/toaster';
import { useToast } from '@/components/ui/use-toast';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { AndreaniPoolCard } from '@/components/envios/AndreaniPoolCard';
import { AndreaniLabelsPanel } from '@/components/envios/AndreaniLabelsPanel';
import { EnviosCollapsibleSection } from '@/components/envios/EnviosCollapsibleSection';
import { EnviosHeader } from '@/components/envios/EnviosHeader';
import { EnviosHub } from '@/components/envios/EnviosHub';
import { ViaCargoDatosDialog } from '@/components/envios/ViaCargoDatosDialog';
import { enviosFilterFromSlug } from '@/components/envios/enviosRoutes';
import {
  enviosTable,
  enviosTd,
  enviosTh,
  enviosThead,
  enviosThumb,
  enviosTr,
} from '@/components/envios/enviosTableStyles';
import { Badge } from '@/components/ui/badge';
import { useOrders } from '@/lib/hooks/useOrders';
import { useAuth } from '@/lib/hooks/useAuth';
import { formatDate, formatDateTime, getShippingChipVisual, getShippingLabel } from '@/lib/utils/format';
import { Order, ShippingState } from '@/lib/types';
import { getOrderItemDisplayName } from '@/lib/utils/itemDisplayName';
import { getUserInitials, getUserProfileImage } from '@/lib/utils/userImages';
import { supabase } from '@/lib/supabase/client';
import { insertEnvioEventos } from '@/lib/supabase/services/enviosHistorial.service';
import { CSV_FIELDS, createCorreoCsvRow } from '@/lib/utils/correoArgentinoCsv';
import { downloadCorreoCsv } from '@/lib/utils/micorreoUpload';
import {
  buildViaCargoLabelItems,
  buildViaCargoLabelsPdf,
  downloadViaCargoLabelsPdf,
  type ViaCargoLabelData,
} from '@/lib/utils/viaCargoLabelPdf';
import {
  getMicorreoUploadQueueSize,
  isOrderMicorreoUploading,
  subscribeMicorreoUploadActivity,
  triggerMicorreoUploadForOrder,
} from '@/lib/utils/micorreoBackgroundUpload';
import { resolveCorreoCsvPaqueteFromOrderItems } from '@/lib/utils/correoCsvPackageFromOrder';
import { notifyDireccionPostEtiqueta } from '@/lib/notificaciones/events';
import { ParsedShippingData, parseShippingText } from '@/lib/utils/parseShippingText';
import {
  catalogAddressOptions,
  catalogContainsLocality,
  catalogContainsProvince,
  catalogContainsSucursalAddress,
  catalogLocalityOptions,
  catalogProvinceOptions,
  findPostalCodeInCatalog,
  type DireccionCatalogRow,
} from '@/lib/utils/enviosAddressCatalog';
import { emailToPersistOnCliente, resolveEnvioEmail } from '@/lib/utils/enviosEmail';
import { loadCorreoSucursalesCatalogCached } from '@/lib/utils/correoSucursalesCatalogCache';
import {
  snapFormToCorreoSucursalCatalog,
  snapProvinceToCorreoSucursalCatalog,
} from '@/lib/utils/enviosSucursalSnap';
import {
  canonicalizeProvince,
  normalizeLocality,
  normalizeLocalityForCorreo,
  normalizeLocalityWhileTyping,
  normalizePhoneDigits,
  normalizePhoneDigitsForEnvios,
  stripAccents,
} from '@/lib/utils/shippingNormalization';
import { AlertCircle, Loader2, Printer } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { StorageUrlImage } from '@/components/shared/StorageUrlImage';
import { SvgIcon } from '@/components/ui/SvgIcon';
import { resolveStorageDisplayUrl } from '@/lib/utils/storageUrlUtils';

const isEligibleForShipping = (order: Order): boolean => {
  if (!order.items.length) return false;
  // Retiro en persona no tiene flujo de etiquetas/envíos.
  if (order.shipping?.carrier === 'RETIRO_EN_PERSONA') return false;

  const allDone = order.items.every((item) => item.fabricationState === 'HECHO');
  // Estado de venta: cualquiera excepto Deudor.
  const hasDebtorState =
    order.saleStateOrder === 'DEUDOR' || order.items.some((item) => item.saleState === 'DEUDOR');
  // Estado de envío: incluir todos menos Seguimiento Enviado.
  const hasTrackingSent = order.items.some((item) => item.shippingState === 'SEGUIMIENTO_ENVIADO');

  return allDone && !hasTrackingSent && !hasDebtorState;
};

const getRepresentativeItem = (order: Order) => {
  if (!order.items.length) return null;
  return order.items.find((item) => item.files?.baseUrl || item.files?.vectorPreviewUrl) || order.items[0];
};

type ShippingAddressRow = {
  id: string;
  nombre: string;
  apellido: string;
  domicilio: string;
  localidad: string;
  provincia: string;
  codigo_sucursal_micorreo?: string | null;
  created_at?: string | null;
};

const normalizeDestRecipientName = (nombre: string, apellido: string): string =>
  stripAccents(`${nombre} ${apellido}`.trim().toLowerCase().replace(/\s+/g, ' '));

const formatShippingDestination = (
  order: Order,
  address: ShippingAddressRow | undefined,
): string => {
  if (!address) return '—';
  const isSucursal = order.shipping.service === 'SUCURSAL';
  if (isSucursal) {
    const branch = address.domicilio?.trim();
    const locality = address.localidad?.trim();
    return branch || locality || '—';
  }
  const parts = [address.domicilio, address.localidad, address.provincia].map((p) => p?.trim()).filter(Boolean);
  return parts.join(', ') || '—';
};

const labelStateLabel: Record<NonNullable<Order['labelState']>, string> = {
  pendiente: 'Pendiente',
  generando: 'Generando',
  generada: 'Generada',
  pagando: 'Pagando',
  pagada: 'Pagada',
  error: 'Error',
};

const labelStateClass: Record<NonNullable<Order['labelState']>, string> = {
  pendiente: 'border-muted bg-muted/40 text-muted-foreground',
  generando: 'border-blue-500/40 bg-blue-500/15 text-blue-700 dark:text-blue-300',
  generada: 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300',
  pagando: 'border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300',
  pagada: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  error: 'border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300',
};

const isSaleReadyForShippingData = (order: Order): boolean => {
  if (!order.items.length) return false;
  return order.items.every(
    (item) => item.saleState === 'FOTO_ENVIADA' || item.saleState === 'TRANSFERIDO'
  );
};

const isWebOrder = (order: Order): boolean => order.origen === 'Web';

/** Datos cargados por Francisco (bot) tras confirmarlos con el cliente. */
const isBotShippingData = (order: Order): boolean => order.shippingLoadedByBot === true;

/**
 * Datos del checkout web, o cargados por Francisco, aún no confirmados por
 * operaciones (`envio_datos_cargado_at`).
 */
const isWebPendingShippingConfirmation = (order: Order): boolean =>
  (isWebOrder(order) || isBotShippingData(order)) && Boolean(order.direccionId) && !order.shippingDataLoadedAt;

/** Andreani usa links/etiquetas propias; no entra en el flujo de datos MiCorreo. */
const isAndreaniShipping = (order: Order): boolean => order.shipping?.carrier === 'ANDREANI';

const isViaCargoShipping = (order: Order): boolean => order.shipping?.carrier === 'VIA_CARGO';

const isDhlShipping = (order: Order): boolean => order.shipping?.carrier === 'DHL';

/** Flujo Correo Argentino / MiCorreo (excluye Andreani, Via Cargo y DHL). */
const isCorreoShippingFlow = (order: Order): boolean =>
  !isAndreaniShipping(order) && !isViaCargoShipping(order) && !isDhlShipping(order);

interface ShippingFormData {
  fullName: string;
  province: string;
  locality: string;
  address: string;
  postalCode: string;
  email: string;
  phone: string;
}

const emptyForm: ShippingFormData = {
  fullName: '',
  province: '',
  locality: '',
  address: '',
  postalCode: '',
  email: '',
  phone: '',
};

/** Valor Radix para «dejar vacío» en desplegables de sucursal. */
const SELECT_EMPTY_VALUE = '__empty__';

const shippingStateOptions: ShippingState[] = [
  'SIN_ENVIO',
  'HACER_ETIQUETA',
  'ERROR_ETIQUETA',
  'ETIQUETA_LISTA',
  'DESPACHADO',
  'SEGUIMIENTO_ENVIADO',
];

const mergeShippingData = (
  fallbackData: ParsedShippingData,
  aiData?: Partial<ParsedShippingData> | null,
): ShippingFormData => {
  if (!aiData) return fallbackData;
  return {
    fullName: aiData.fullName?.trim() || fallbackData.fullName,
    province: aiData.province?.trim() || fallbackData.province,
    locality: aiData.locality?.trim() || fallbackData.locality,
    address: aiData.address?.trim() || fallbackData.address,
    postalCode: aiData.postalCode?.trim() || fallbackData.postalCode,
    email: aiData.email?.trim() || fallbackData.email,
    phone: aiData.phone?.trim() || fallbackData.phone,
  };
};

const normalizeShippingFormData = (data: ShippingFormData): ShippingFormData => {
  const canonicalProvince = canonicalizeProvince(data.province);
  const province = stripAccents(canonicalProvince || data.province.trim());
  return {
    ...data,
    fullName: stripAccents(data.fullName.trim()),
    province,
    locality: normalizeLocalityForCorreo(canonicalProvince, data.locality),
    address: stripAccents(data.address.trim()),
    postalCode: data.postalCode.trim(),
    email: data.email.trim(),
    phone: normalizePhoneDigitsForEnvios(data.phone),
  };
};

export default function EnviosPage() {
  const { carrier: carrierSlug } = useParams<{ carrier?: string }>();
  const carrierFilter = enviosFilterFromSlug(carrierSlug);
  const isHub = !carrierSlug;
  const { orders, loading, error, updateOrder, fetchOrders } = useOrders();
  const { user } = useAuth();
  const { toast } = useToast();
  const [isGeneratingCsv, setIsGeneratingCsv] = useState(false);
  const [localMicorreoQueueSize, setLocalMicorreoQueueSize] = useState(0);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [shippingTypeDraft, setShippingTypeDraft] = useState<'DOMICILIO' | 'SUCURSAL'>('DOMICILIO');
  const [rawShippingText, setRawShippingText] = useState('');
  const [shippingForm, setShippingForm] = useState<ShippingFormData>(emptyForm);
  const [showParseConfirmation, setShowParseConfirmation] = useState(false);
  const [isSavingShippingData, setIsSavingShippingData] = useState(false);
  const [isParsingWithAi, setIsParsingWithAi] = useState(false);
  const [isLoadingExistingShippingData, setIsLoadingExistingShippingData] = useState(false);
  const [lastCsvSkipped, setLastCsvSkipped] = useState<Array<{ orderId: string; reason: string }>>([]);
  const [conDatosOpen, setConDatosOpen] = useState<boolean | null>(null);
  const [pendientesOpen, setPendientesOpen] = useState<boolean | null>(null);
  const [viaCargoOpen, setViaCargoOpen] = useState<boolean | null>(null);
  const [viaCargoDatosOrder, setViaCargoDatosOrder] = useState<Order | null>(null);
  const [printingViaCargoIds, setPrintingViaCargoIds] = useState<Set<string>>(new Set());
  const [correoGroupOpen, setCorreoGroupOpen] = useState<boolean | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [manualSucursalCode, setManualSucursalCode] = useState('');
  const [addressCatalogRows, setAddressCatalogRows] = useState<DireccionCatalogRow[]>([]);
  const [isLoadingAddressCatalog, setIsLoadingAddressCatalog] = useState(false);

  useEffect(() => {
    if (isHub || (carrierFilter !== 'CORREO_ARGENTINO' && carrierFilter !== 'ALL')) return;
    let cancelled = false;
    setIsLoadingAddressCatalog(true);
    void (async () => {
      try {
        const rows = await loadCorreoSucursalesCatalogCached();
        if (!cancelled) {
          if (!rows.length) {
            toast({
              title: 'Catálogo incompleto',
              description:
                'Revisá la tabla `correo_sucursales` (padrón MiCorreo) y permisos RLS. Los desplegables de sucursal usan solo esa tabla.',
              variant: 'destructive',
            });
          }
          setAddressCatalogRows(rows);
        }
      } catch (e) {
        console.error('Catálogo sucursales (correo_sucursales):', e);
        if (!cancelled) {
          toast({
            title: 'Catálogo incompleto',
            description:
              'Revisá la tabla `correo_sucursales` (padrón MiCorreo) y permisos RLS. Los desplegables de sucursal usan solo esa tabla.',
            variant: 'destructive',
          });
        }
      } finally {
        if (!cancelled) setIsLoadingAddressCatalog(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isHub, carrierFilter, toast]);

  useEffect(() => {
    const syncMicorreoActivity = () => {
      setLocalMicorreoQueueSize(getMicorreoUploadQueueSize());
    };
    syncMicorreoActivity();
    return subscribeMicorreoUploadActivity(syncMicorreoActivity);
  }, []);

  const eligibleOrders = useMemo(() => {
    return orders.filter(isEligibleForShipping);
  }, [orders]);

  const micorreoServerUploadingCount = useMemo(
    () => eligibleOrders.filter((order) => order.micorreoUploadingAt).length,
    [eligibleOrders],
  );
  const micorreoUploadBusy = micorreoServerUploadingCount > 0 || localMicorreoQueueSize > 0;
  const micorreoQueueSize = Math.max(micorreoServerUploadingCount, localMicorreoQueueSize);

  const provinceSelectOptions = useMemo(
    () => catalogProvinceOptions(addressCatalogRows).map(stripAccents),
    [addressCatalogRows],
  );

  const localitySelectOptions = useMemo(() => {
    const pCanon = canonicalizeProvince(shippingForm.province) || shippingForm.province.trim();
    if (!pCanon) return [];
    return catalogLocalityOptions(addressCatalogRows, pCanon).map(stripAccents);
  }, [addressCatalogRows, shippingForm.province]);

  const addressSelectOptions = useMemo(() => {
    const pCanon = canonicalizeProvince(shippingForm.province) || shippingForm.province.trim();
    if (!pCanon) return [];
    const loc =
      pCanon === 'Capital Federal'
        ? localitySelectOptions[0] || shippingForm.locality.trim()
        : shippingForm.locality.trim();
    return catalogAddressOptions(addressCatalogRows, pCanon, loc).map(stripAccents);
  }, [addressCatalogRows, shippingForm.province, shippingForm.locality, localitySelectOptions]);

  const sucursalAddressOptionsWithCode = useMemo(() => {
    const pCanon = canonicalizeProvince(shippingForm.province) || shippingForm.province.trim();
    if (!pCanon) return [];
    const loc =
      pCanon === 'Capital Federal'
        ? catalogLocalityOptions(addressCatalogRows, pCanon)[0] || shippingForm.locality.trim()
        : shippingForm.locality.trim();
    if (!loc) return [];

    const items = addressCatalogRows
      .filter((r) => Boolean(r.codigo_sucursal))
      .filter((r) => (canonicalizeProvince(r.provincia) || r.provincia.trim()) === pCanon)
      .filter((r) => normalizeLocality(r.localidad) === normalizeLocality(loc))
      .map((r) => {
        const domicilio = stripAccents((r.domicilio || '').trim());
        const codigo = (r.codigo_sucursal || '').trim();
        return {
          domicilio,
          codigo,
          value: `${domicilio}||${codigo}`,
        };
      })
      .filter((x) => x.domicilio && x.codigo);

    items.sort((a, b) => a.domicilio.localeCompare(b.domicilio, 'es'));
    return items;
  }, [addressCatalogRows, shippingForm.province, shippingForm.locality]);

  /** Padrón MiCorreo (`correo_sucursales`) para provincia (domicilio y sucursal). */
  const hasAddressCatalog = addressCatalogRows.length > 0;

  /** Tras cargar el padrón o interpretar texto, alinear valores a opciones del catálogo. */
  useEffect(() => {
    if (!selectedOrder || !addressCatalogRows.length) return;
    if (shippingTypeDraft === 'SUCURSAL') {
      const snapped = snapFormToCorreoSucursalCatalog(
        {
          province: shippingForm.province,
          locality: shippingForm.locality,
          address: shippingForm.address,
          postalCode: shippingForm.postalCode,
        },
        addressCatalogRows,
      );
      setShippingForm((prev) => {
        if (
          prev.province === snapped.province &&
          prev.locality === snapped.locality &&
          prev.address === snapped.address &&
          prev.postalCode === snapped.postalCode
        ) {
          return prev;
        }
        return normalizeShippingFormData({ ...prev, ...snapped });
      });
    } else {
      const snappedProvince = snapProvinceToCorreoSucursalCatalog(shippingForm.province, addressCatalogRows);
      if (!snappedProvince || snappedProvince === shippingForm.province) return;
      setShippingForm((prev) =>
        normalizeShippingFormData({
          ...prev,
          province: snappedProvince,
          locality: prev.locality,
        }),
      );
    }
    // Solo re-snap cuando cambia el padrón o el tipo; no en cada tecla del formulario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressCatalogRows, shippingTypeDraft, selectedOrder?.id]);

  /** CSV manual de respaldo: solo Correo Argentino en Hacer Etiqueta. */
  const csvOrders = useMemo(() => {
    return eligibleOrders.filter((order) => {
      if (!isCorreoShippingFlow(order)) return false;
      if (!order.direccionId) return false;
      return order.items[0]?.shippingState === 'HACER_ETIQUETA';
    });
  }, [eligibleOrders]);

  /** Con datos: tiene dirección (incluye web sin confirmar). */
  const ordersConDatosEnvio = useMemo(
    () =>
      eligibleOrders.filter(
        (order) => isCorreoShippingFlow(order) && Boolean(order.direccionId),
      ),
    [eligibleOrders],
  );
  const ordersPendientesDatos = useMemo(
    () =>
      eligibleOrders.filter(
        (order) =>
          isCorreoShippingFlow(order) &&
          !order.direccionId &&
          isSaleReadyForShippingData(order),
      ),
    [eligibleOrders],
  );
  const ordersViaCargo = useMemo(
    () => eligibleOrders.filter((order) => isViaCargoShipping(order)),
    [eligibleOrders],
  );
  const viaCargoPrintableOrders = useMemo(
    () => ordersViaCargo.filter((order) => order.direccionId && !isWebPendingShippingConfirmation(order)),
    [ordersViaCargo],
  );
  const ordersAndreaniEligible = useMemo(
    () => eligibleOrders.filter((order) => isAndreaniShipping(order)),
    [eligibleOrders],
  );

  const carrierCounts = useMemo(
    () => ({
      correo: ordersConDatosEnvio.length + ordersPendientesDatos.length,
      andreani: ordersAndreaniEligible.length,
      viaCargo: ordersViaCargo.length,
      all:
        ordersConDatosEnvio.length +
        ordersPendientesDatos.length +
        ordersAndreaniEligible.length +
        ordersViaCargo.length,
    }),
    [ordersConDatosEnvio, ordersPendientesDatos, ordersAndreaniEligible, ordersViaCargo],
  );

  const isConDatosExpanded = conDatosOpen ?? ordersConDatosEnvio.length > 0;
  const isPendientesExpanded = pendientesOpen ?? ordersPendientesDatos.length > 0;
  const isViaCargoExpanded = viaCargoOpen ?? ordersViaCargo.length > 0;
  const correoGroupCount = ordersConDatosEnvio.length + ordersPendientesDatos.length;
  const isCorreoGroupExpanded = correoGroupOpen ?? correoGroupCount > 0;

  const showAndreaniSection = carrierFilter === 'ALL' || carrierFilter === 'ANDREANI';
  const showCorreoSection = carrierFilter === 'ALL' || carrierFilter === 'CORREO_ARGENTINO';
  const showViaCargoSection = carrierFilter === 'ALL' || carrierFilter === 'VIA_CARGO';
  const showCsvButton = carrierFilter === 'ALL' || carrierFilter === 'CORREO_ARGENTINO';

  const [shippingAddressById, setShippingAddressById] = useState<Map<string, ShippingAddressRow>>(new Map());

  useEffect(() => {
    const addressIds = [
      ...new Set([...ordersConDatosEnvio, ...ordersViaCargo].map((order) => order.direccionId).filter(Boolean)),
    ] as string[];
    if (!addressIds.length) {
      setShippingAddressById(new Map());
      return;
    }

    let cancelled = false;
    void (async () => {
      const { data, error: addressError } = await supabase
        .from('direcciones')
        .select('id,nombre,apellido,domicilio,localidad,provincia,codigo_sucursal_micorreo,created_at')
        .in('id', addressIds);
      if (cancelled) return;
      if (addressError) {
        console.error('Cargar direcciones para tabla de envíos:', addressError);
        return;
      }
      setShippingAddressById(new Map((data ?? []).map((row) => [row.id, row as ShippingAddressRow])));
    })();

    return () => {
      cancelled = true;
    };
  }, [ordersConDatosEnvio, ordersViaCargo]);

  const duplicateDestRecipientNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const order of ordersConDatosEnvio) {
      if (!order.direccionId) continue;
      const address = shippingAddressById.get(order.direccionId);
      if (!address) continue;
      const key = normalizeDestRecipientName(address.nombre || '', address.apellido || '');
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([key]) => key));
  }, [ordersConDatosEnvio, shippingAddressById]);

  /** Índice de fila tal como sale en el CSV (fila 1 = encabezado → primera orden es 2). */
  const csvLineNumberByOrderId = useMemo(() => {
    const m = new Map<string, number>();
    csvOrders.forEach((order, index) => m.set(order.id, index + 2));
    return m;
  }, [csvOrders]);

  const [isBulkResettingEnvio, setIsBulkResettingEnvio] = useState(false);

  const handleToggleShippingType = async (order: Order, type: 'DOMICILIO' | 'SUCURSAL') => {
    const isViaCargo = isViaCargoShipping(order);
    try {
      await updateOrder(order.id, {
        shipping: {
          ...order.shipping,
          carrier: isViaCargo ? 'VIA_CARGO' : 'CORREO_ARGENTINO',
          service: type,
        },
      });
      toast({
        title: 'Tipo de envío actualizado',
        description: `La orden quedó en ${type === 'DOMICILIO' ? 'Domicilio' : 'Sucursal'} con ${
          isViaCargo ? 'Via Cargo' : 'Correo Argentino'
        }.`,
      });
    } catch (toggleError) {
      toast({
        title: 'No se pudo actualizar',
        description: 'Hubo un error cambiando el tipo de envío.',
        variant: 'destructive',
      });
    }
  };

  const handleBulkResetSinEnvioConDatos = async () => {
    if (!ordersConDatosEnvio.length) return;
    const n = ordersConDatosEnvio.length;
    if (
      !window.confirm(
        `¿Marcar «Sin envío» en todos los sellos de las ${n} órdenes de esta tabla? (Útil si hubo error en el CSV y querés recomenzar.)`,
      )
    ) {
      return;
    }
    setIsBulkResettingEnvio(true);
    try {
      for (const order of ordersConDatosEnvio) {
        await updateOrder(order.id, {
          items: order.items.map((item) => ({
            id: item.id,
            shippingState: 'SIN_ENVIO',
          })) as any,
        });
      }
      toast({
        title: 'Estados reiniciados',
        description: `Se actualizaron ${n} órdenes a Sin envío.`,
      });
    } catch (bulkError) {
      toast({
        title: 'No se pudo reiniciar',
        description: bulkError instanceof Error ? bulkError.message : 'Error desconocido.',
        variant: 'destructive',
      });
    } finally {
      setIsBulkResettingEnvio(false);
    }
  };

  const handleShippingStateChange = async (order: Order, newState: ShippingState) => {
    try {
      const updates: Parameters<typeof updateOrder>[1] = {
        items: order.items.map((item) => ({
          id: item.id,
          shippingState: newState,
        })) as any,
      };

      if (newState === 'SEGUIMIENTO_ENVIADO') {
        updates.saleStateOrder = 'TRANSFERIDO';
        updates.items = order.items.map((item) => ({
          id: item.id,
          shippingState: newState,
          saleState: item.saleState === 'TRANSFERIDO' ? item.saleState : 'TRANSFERIDO',
        })) as any;
      }

      await updateOrder(order.id, updates);
      toast({
        title: 'Estado de envío actualizado',
        description: `La orden quedó en ${getShippingLabel(newState)}.`,
      });
    } catch (stateError) {
      toast({
        title: 'No se pudo actualizar el estado',
        description: stateError instanceof Error ? stateError.message : 'Hubo un error cambiando el estado de envío.',
        variant: 'destructive',
      });
    }
  };

  const handlePrintViaCargoLabels = async (targetOrders: Order[]) => {
    const printable = targetOrders.filter((order) => order.direccionId);
    if (!printable.length) return;
    const ids = printable.map((order) => order.id);
    setPrintingViaCargoIds((prev) => new Set([...prev, ...ids]));
    try {
      const { data: addresses, error: addressesError } = await supabase
        .from('direcciones')
        .select('id,nombre,apellido,dni,domicilio,localidad,provincia,codigo_postal,telefono')
        .in('id', printable.map((order) => order.direccionId!));
      if (addressesError) throw addressesError;
      const addressById = new Map((addresses ?? []).map((row) => [row.id, row]));

      const labels: ViaCargoLabelData[] = [];
      for (const order of printable) {
        const address = addressById.get(order.direccionId!);
        if (!address) continue;
        const items = await buildViaCargoLabelItems(order.items, resolveStorageDisplayUrl);
        labels.push({
          orderId: order.id,
          tipoEnvio:
            order.shipping.service === 'SUCURSAL'
              ? 'Sucursal'
              : order.shipping.service === 'DOMICILIO'
                ? 'Domicilio'
                : null,
          nombre: `${address.nombre || ''} ${address.apellido && address.apellido !== '-' ? address.apellido : ''}`.trim(),
          dni: address.dni || '',
          domicilio: address.domicilio || '',
          localidad: address.localidad || '',
          provincia: address.provincia || '',
          codigoPostal: address.codigo_postal && address.codigo_postal !== '0000' ? address.codigo_postal : '',
          telefono: address.telefono || normalizePhoneDigitsForEnvios(order.customer.phoneE164 || ''),
          email: order.customer.email?.trim() || '',
          items,
        });
      }
      if (!labels.length) throw new Error('No se encontraron las direcciones de esos pedidos.');

      const bytes = await buildViaCargoLabelsPdf(labels);
      const stamp = new Date().toISOString().slice(0, 10);
      const filename =
        labels.length === 1
          ? `etiqueta-via-cargo-${labels[0].nombre.replace(/[^\w-]+/g, '-').toLowerCase() || 'pedido'}.pdf`
          : `etiquetas-via-cargo-${stamp}.pdf`;
      downloadViaCargoLabelsPdf(bytes, filename);
      await insertEnvioEventos(
        labels.map((label) => label.orderId),
        'etiqueta_descargada',
        { empresa: 'Via Cargo', filename },
      );
      toast({
        title: labels.length === 1 ? 'Etiqueta descargada' : `${labels.length} etiquetas descargadas`,
        description: 'Imprimila en la Zebra (papel 100×152).',
      });
    } catch (printError) {
      toast({
        title: 'No se pudo generar la etiqueta',
        description: printError instanceof Error ? printError.message : 'Error desconocido.',
        variant: 'destructive',
      });
    } finally {
      setPrintingViaCargoIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
    }
  };

  const handleGenerateCsv = async () => {
    if (!csvOrders.length) return;
    setIsGeneratingCsv(true);
    setLastCsvSkipped([]);

    try {
      const orderIds = csvOrders.map((order) => order.id);
      const customerIds = [...new Set(csvOrders.map((order) => order.customer.id))];

      const { data: dbOrders, error: dbOrdersError } = await supabase
        .from('ordenes')
        .select('id,direccion_id,cliente_id,tipo_envio')
        .in('id', orderIds);

      if (dbOrdersError) throw dbOrdersError;

      const addressIds = (dbOrders ?? []).map((row) => row.direccion_id).filter(Boolean) as string[];
      const { data: addresses, error: addressesError } = addressIds.length
        ? await supabase
            .from('direcciones')
            .select('id,provincia,localidad,domicilio,codigo_postal,nombre,apellido,telefono,codigo_sucursal_micorreo')
            .in('id', addressIds)
        : { data: [], error: null };

      if (addressesError) throw addressesError;

      const { data: customers, error: customersError } = await supabase
        .from('clientes')
        .select('id,mail')
        .in('id', customerIds);
      if (customersError) throw customersError;

      const addressById = new Map((addresses ?? []).map((address) => [address.id, address]));
      const customerById = new Map((customers ?? []).map((customer) => [customer.id, customer]));
      const dbOrderById = new Map((dbOrders ?? []).map((order) => [order.id, order]));

      const rows: string[][] = [];
      /** Ids de órdenes cuya fila salió en el CSV (el campo `numero_orden` no se rellena, no se puede deducir del archivo). */
      const exportedOrderIdsInOrder: string[] = [];
      const skipped: Array<{ orderId: string; reason: string }> = [];

      for (const order of csvOrders) {
        const dbOrder = dbOrderById.get(order.id);
        const address = dbOrder?.direccion_id ? addressById.get(dbOrder.direccion_id) : null;

        if (!dbOrder || !address) {
          skipped.push({ orderId: order.id, reason: 'La orden no tiene dirección vinculada en Supabase.' });
          continue;
        }

        const isSucursal = (order.shipping.service === 'SUCURSAL') || dbOrder.tipo_envio === 'Sucursal';
        const codigoGuardado = ((address as { codigo_sucursal_micorreo?: string | null }).codigo_sucursal_micorreo || '')
          .trim();
        const paquete = resolveCorreoCsvPaqueteFromOrderItems(order.items);
        const csvRow = await createCorreoCsvRow({
          provincia: address.provincia || '',
          localidad: address.localidad || '',
          domicilio: address.domicilio || '',
          codigoPostal: address.codigo_postal || '',
          nombreCompleto: `${address.nombre || order.customer.firstName} ${address.apellido || order.customer.lastName}`,
          email: resolveEnvioEmail({
            customerEmail: customerById.get(order.customer.id)?.mail || order.customer.email,
          }),
          telefono: address.telefono || order.customer.phoneE164 || '',
          tipoEnvio: isSucursal ? 'Sucursal' : 'Domicilio',
          codigoSucursalManual: isSucursal && codigoGuardado ? codigoGuardado : undefined,
          paquete,
        });

        if (!csvRow.ok) {
          skipped.push({ orderId: order.id, reason: csvRow.reason });
          continue;
        }

        rows.push(csvRow.row);
        exportedOrderIdsInOrder.push(order.id);
      }

      const skippedIdSet = new Set(skipped.map((entry) => entry.orderId));
      const skippedOrders = csvOrders.filter((order) => skippedIdSet.has(order.id));

      // Órdenes que no generaron fila válida: quedan en Error de Etiqueta (rojo) y se excluyen del próximo CSV hasta corregir.
      for (const order of skippedOrders) {
        await updateOrder(order.id, {
          items: order.items.map((item) => ({
            id: item.id,
            shippingState: 'ERROR_ETIQUETA',
          })) as any,
        });
      }

      if (!rows.length) {
        await fetchOrders();
        setLastCsvSkipped(skipped);
        const primerMotivo = skipped[0]
          ? `${skipped[0].orderId.slice(0, 8)}…: ${skipped[0].reason}`
          : 'No hay filas exportables (revisar provincia, calle, sucursal o padrón CSV en el deploy).';
        toast({
          title: 'No se pudo generar el CSV',
          description: `${primerMotivo}${skipped.length > 1 ? ` (+${skipped.length - 1} más en el listado de abajo)` : ''} Las órdenes con fallo quedaron en Error de Etiqueta.`,
          variant: 'destructive',
        });
        return;
      }

      const csvBody = rows.map((row) => row.join(';')).join('\n');
      const csvContent = `${CSV_FIELDS.join(';')}\n${csvBody}`;
      const csvFilename = `carga_correo_${new Date().toISOString().slice(0, 10)}.csv`;

      downloadCorreoCsv(csvContent, csvFilename);

      if (exportedOrderIdsInOrder.length) {
        await insertEnvioEventos(exportedOrderIdsInOrder, 'csv_generado', {
          filename: csvFilename,
          rows: exportedOrderIdsInOrder.length,
        });
      }

      await fetchOrders();
      setLastCsvSkipped(skipped);
      toast({
        title: 'CSV descargado',
        description:
          skipped.length > 0
            ? `Se exportaron ${rows.length} filas en Hacer Etiqueta. ${skipped.length} con fallo de validación pasaron a Error de Etiqueta.`
            : `Se exportaron ${rows.length} filas para carga manual en MiCorreo (solo pedidos en Hacer Etiqueta).`,
      });
    } catch (generateError) {
      const msg =
        generateError && typeof generateError === 'object' && 'message' in generateError
          ? String((generateError as { message: string }).message)
          : String(generateError);
      console.error('Generar CSV:', generateError);
      toast({
        title: 'Error al generar CSV',
        description: msg || 'No se pudo completar la exportación.',
        variant: 'destructive',
      });
    } finally {
      setIsGeneratingCsv(false);
    }
  };

  const openShippingDialog = async (order: Order) => {
    if (!order.shipping.service) {
      toast({
        title: 'Seleccioná tipo de envío',
        description: 'Primero marcá Domicilio o Sucursal para poder cargar los datos.',
        variant: 'destructive',
      });
      return;
    }

    setSelectedOrder(order);
    setShippingTypeDraft(order.shipping.service === 'SUCURSAL' ? 'SUCURSAL' : 'DOMICILIO');
    setRawShippingText('');
    setManualSucursalCode('');
    setShippingForm(
      normalizeShippingFormData({
        ...emptyForm,
        fullName: `${order.customer.firstName || ''} ${order.customer.lastName || ''}`.trim(),
        email: resolveEnvioEmail({ customerEmail: order.customer.email }),
        phone: normalizePhoneDigitsForEnvios(order.customer.phoneE164 || ''),
      }),
    );
    setShowParseConfirmation(false);

    if (!order.direccionId) return;

    setIsLoadingExistingShippingData(true);
    try {
      const { data: existingAddress, error: existingAddressError } = await supabase
        .from('direcciones')
        .select('provincia,localidad,domicilio,codigo_postal,nombre,apellido,telefono,codigo_sucursal_micorreo')
        .eq('id', order.direccionId)
        .single();
      if (existingAddressError) throw existingAddressError;

      const fullName = `${existingAddress?.nombre || order.customer.firstName || ''} ${existingAddress?.apellido || order.customer.lastName || ''}`.trim();
      const canonProv = canonicalizeProvince(existingAddress?.provincia || '');
      setShippingForm(
        normalizeShippingFormData({
          fullName,
          province: canonProv || (existingAddress?.provincia || '').trim(),
          locality: existingAddress?.localidad || '',
          address: existingAddress?.domicilio || '',
          postalCode: existingAddress?.codigo_postal || '',
          email: resolveEnvioEmail({ customerEmail: order.customer.email }),
          phone: normalizePhoneDigitsForEnvios(existingAddress?.telefono || order.customer.phoneE164 || ''),
        }),
      );
      setManualSucursalCode(
        ((existingAddress as { codigo_sucursal_micorreo?: string | null })?.codigo_sucursal_micorreo || '').trim(),
      );
    } catch (existingAddressLoadError) {
      toast({
        title: 'No se pudieron cargar los datos actuales',
        description: 'Podés editarlos manualmente y volver a guardar.',
        variant: 'destructive',
      });
    } finally {
      setIsLoadingExistingShippingData(false);
    }
  };

  const closeShippingDialog = () => {
    setSelectedOrder(null);
    setRawShippingText('');
    setManualSucursalCode('');
    setShippingForm(emptyForm);
    setShowParseConfirmation(false);
  };

  const handleParse = async () => {
    if (!rawShippingText.trim()) {
      toast({
        title: 'Texto vacío',
        description: 'Pegá primero los datos del cliente para interpretar.',
        variant: 'destructive',
      });
      return;
    }

    if (!selectedOrder) return;

    setIsParsingWithAi(true);
    try {
      const response = await fetch('/api/parse-shipping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: rawShippingText }),
      });

      if (!response.ok) {
        let details = '';
        try {
          const errJson = await response.json();
          details = errJson?.details || errJson?.error || errJson?.message || '';
        } catch {
          // ignore JSON parsing error
        }
        throw new Error(`[${response.status}] ${details || 'Error al llamar /api/parse-shipping'}`);
      }

      const json = await response.json();
      const aiData = (json?.parsed ?? null) as Partial<ParsedShippingData> | null;
      if (!aiData) {
        throw new Error('La respuesta de IA no devolvió campos parseados.');
      }

      // IA obligatoria: se usa IA y se completa con parser local solo en campos faltantes.
      const fallbackData = parseShippingText(rawShippingText);
      const merged = mergeShippingData(fallbackData, aiData);
      // Siempre el teléfono del cliente en el sistema: el texto pegado suele traer números erróneos.
      const phoneFromOrder = normalizePhoneDigitsForEnvios(selectedOrder.customer.phoneE164 || '');
      const parsedData: ShippingFormData = {
        ...merged,
        email: resolveEnvioEmail({
          customerEmail: selectedOrder.customer.email,
          parsedEmail: merged.email,
        }),
        phone: phoneFromOrder,
      };

      const normalized = normalizeShippingFormData(parsedData);
      if (addressCatalogRows.length > 0) {
        if (shippingTypeDraft === 'SUCURSAL') {
          const snapped = snapFormToCorreoSucursalCatalog(
            {
              province: normalized.province,
              locality: normalized.locality,
              address: normalized.address,
              postalCode: normalized.postalCode,
            },
            addressCatalogRows,
          );
          setShippingForm({
            ...normalized,
            province: snapped.province,
            locality: snapped.locality,
            address: snapped.address,
            postalCode: snapped.postalCode,
          });
        } else {
          const snappedProvince = snapProvinceToCorreoSucursalCatalog(
            normalized.province,
            addressCatalogRows,
          );
          setShippingForm({
            ...normalized,
            province: snappedProvince || normalized.province,
            locality: normalizeLocalityForCorreo(
              snappedProvince || normalized.province,
              normalized.locality,
            ),
          });
        }
      } else {
        setShippingForm(normalized);
      }
      setShowParseConfirmation(false);
      toast({
        title: 'Parseo IA listo',
        description:
          addressCatalogRows.length > 0
            ? 'Se interpretó y se ajustó al padrón Correo (provincia y, en sucursal, localidad/oficina) cuando hubo coincidencia.'
            : 'Se interpretó con IA. Revisá antes de confirmar.',
      });
    } catch (error) {
      toast({
        title: 'No se pudo usar IA',
        description:
          error instanceof Error
            ? `${error.message}. Revisá OPENAI_API_KEY en Vercel y redeploy.`
            : 'Revisá OPENAI_API_KEY en Vercel y redeploy.',
        variant: 'destructive',
      });
    } finally {
      setIsParsingWithAi(false);
    }
  };

  const handleSaveShippingData = async () => {
    if (!selectedOrder) return;

    setIsSavingShippingData(true);
    try {
      const normalizedForm = normalizeShippingFormData(shippingForm);
      const canonicalProvince = canonicalizeProvince(normalizedForm.province);
      if (!canonicalProvince) {
        toast({
          title: 'Provincia inválida',
          description: 'Elegí una provincia del desplegable (padrón Correo Argentino).',
          variant: 'destructive',
        });
        return;
      }

      if (!hasAddressCatalog) {
        toast({
          title: 'Padrón no disponible',
          description:
            'No se pudo cargar `correo_sucursales`. Revisá la tabla y permisos antes de guardar.',
          variant: 'destructive',
        });
        return;
      }

      if (!catalogContainsProvince(addressCatalogRows, canonicalProvince)) {
        toast({
          title: 'Provincia no válida',
          description: 'La provincia debe ser una de las que figuran en el padrón de Correo Argentino.',
          variant: 'destructive',
        });
        return;
      }

      if (shippingTypeDraft === 'SUCURSAL' && !manualSucursalCode.trim()) {
        if (!catalogContainsLocality(addressCatalogRows, canonicalProvince, normalizedForm.locality)) {
          toast({
            title: 'Localidad no válida',
            description: 'Elegí una localidad del desplegable (padrón Correo). No se acepta texto libre.',
            variant: 'destructive',
          });
          return;
        }
        if (
          !catalogContainsSucursalAddress(
            addressCatalogRows,
            canonicalProvince,
            normalizedForm.locality,
            normalizedForm.address,
          )
        ) {
          toast({
            title: 'Sucursal no válida',
            description: 'Elegí la dirección de la sucursal en el desplegable o ingresá el código MiCorreo a mano.',
            variant: 'destructive',
          });
          return;
        }
      }

      const cleanName = normalizedForm.fullName.trim();
      const nameParts = cleanName.split(' ').filter(Boolean);
      const firstName = nameParts[0] ?? selectedOrder.customer.firstName;
      const lastName = nameParts.slice(1).join(' ') || selectedOrder.customer.lastName || '-';

      const codigoSucursalDb =
        shippingTypeDraft === 'SUCURSAL' && manualSucursalCode.trim()
          ? manualSucursalCode.trim()
          : null;

      // El formulario no tiene DNI: se conserva el de la dirección anterior
      // (ej. el que cargó Francisco por WhatsApp), así no se pierde al confirmar.
      let dniAnterior: string | null = null;
      if (selectedOrder.direccionId) {
        const { data: dirAnterior } = await supabase
          .from('direcciones')
          .select('dni')
          .eq('id', selectedOrder.direccionId)
          .maybeSingle();
        dniAnterior = (dirAnterior as { dni?: string | null } | null)?.dni ?? null;
      }

      const { data: addressRow, error: addressError } = await supabase
        .from('direcciones')
        .insert({
          cliente_id: selectedOrder.customer.id,
          activa: true,
          codigo_postal: normalizedForm.postalCode || '0000',
          provincia: normalizedForm.province || 'SIN DEFINIR',
          localidad:
            normalizeLocalityForCorreo(canonicalProvince, normalizedForm.locality) || 'SIN DEFINIR',
          domicilio: normalizedForm.address || 'SIN DEFINIR',
          codigo_sucursal_micorreo: codigoSucursalDb,
          nombre: firstName,
          apellido: lastName,
          telefono: normalizePhoneDigitsForEnvios(normalizedForm.phone) || null,
          dni: dniAnterior,
        })
        .select('id')
        .single();

      if (addressError) throw addressError;

      const shippingTypeDb = shippingTypeDraft === 'SUCURSAL' ? 'Sucursal' : 'Domicilio';
      const isFirstShippingDataLoad = !selectedOrder.shippingDataLoadedAt;
      const isEditingExistingShippingData = Boolean(selectedOrder.direccionId) && !isFirstShippingDataLoad;

      const orderUpdate: Record<string, unknown> = {
        direccion_id: addressRow.id,
        tipo_envio: shippingTypeDb,
      };
      if (isEditingExistingShippingData) {
        orderUpdate.envio_datos_editado = true;
      } else if (user?.id) {
        orderUpdate.envio_datos_cargado_por = user.id;
        orderUpdate.envio_datos_cargado_at = new Date().toISOString();
        orderUpdate.envio_datos_editado = false;
      }

      const { error: orderError } = await supabase
        .from('ordenes')
        .update(orderUpdate)
        .eq('id', selectedOrder.id);

      if (orderError) throw orderError;

      const hadLabel =
        selectedOrder.labelState === 'generada' || selectedOrder.labelState === 'pagada';
      if (hadLabel) {
        notifyDireccionPostEtiqueta({
          ordenId: selectedOrder.id,
          clienteNombre: `${selectedOrder.customer.firstName} ${selectedOrder.customer.lastName}`.trim(),
          variant: isEditingExistingShippingData ? 'address' : 'duplicate',
        });
      }

      const mailParaCliente = emailToPersistOnCliente({
        customerEmail: selectedOrder.customer.email,
        parsedEmail: normalizedForm.email,
      });
      if (mailParaCliente) {
        await supabase
          .from('clientes')
          .update({ mail: mailParaCliente })
          .eq('id', selectedOrder.customer.id);
      }

      const needsTransfer = selectedOrder.saleStateOrder !== 'TRANSFERIDO';
      if (needsTransfer) {
        await updateOrder(selectedOrder.id, {
          saleStateOrder: 'TRANSFERIDO',
          items: selectedOrder.items.map((item) => ({
            id: item.id,
            saleState: item.saleState === 'TRANSFERIDO' ? item.saleState : 'TRANSFERIDO',
          })) as any,
        });
      }

      await fetchOrders({ silent: true });
      const orderIdForUpload = selectedOrder.id;
      closeShippingDialog();
      const queueBefore = getMicorreoUploadQueueSize();
      triggerMicorreoUploadForOrder(
        orderIdForUpload,
        () => {
          void fetchOrders({ silent: true });
        },
        user?.id,
      );
      toast({
        title: 'Datos de envío guardados',
        description:
          queueBefore > 0
            ? `MiCorreo: en cola (${queueBefore} antes). Se sube de a una con pausa entre cargas.`
            : 'MiCorreo: subiendo la etiqueta en segundo plano. Podés seguir usando la app.',
      });
    } catch (saveError) {
      toast({
        title: 'Error al guardar datos',
        description: saveError instanceof Error ? saveError.message : 'No se pudo guardar la información.',
        variant: 'destructive',
      });
    } finally {
      setIsSavingShippingData(false);
    }
  };

  const handleClearShippingData = async (order: Order) => {
    if (!order.direccionId) return;
    if (
      !window.confirm(
        '¿Quitar los datos de envío de esta orden? La orden volverá a pendientes de cargar datos si corresponde.',
      )
    ) {
      return;
    }
    try {
      const { error } = await supabase
        .from('ordenes')
        .update({
          direccion_id: null,
          envio_datos_cargado_por: null,
          envio_datos_cargado_at: null,
          envio_datos_editado: false,
        })
        .eq('id', order.id);
      if (error) throw error;
      await fetchOrders();
      toast({ title: 'Datos de envío quitados', description: 'La orden ya no tiene dirección vinculada.' });
    } catch (e) {
      toast({
        title: 'No se pudo quitar',
        description: e instanceof Error ? e.message : 'Error al actualizar la orden.',
        variant: 'destructive',
      });
    }
  };

  const handleContinueToConfirmation = async () => {
    if (!selectedOrder) return;
    try {
      const normalizedForm = normalizeShippingFormData(shippingForm);
      const canonicalProvince = canonicalizeProvince(normalizedForm.province);
      if (!canonicalProvince || !hasAddressCatalog || !catalogContainsProvince(addressCatalogRows, canonicalProvince)) {
        toast({
          title: 'Provincia no válida',
          description: 'Elegí una provincia del desplegable (padrón Correo Argentino).',
          variant: 'destructive',
        });
        return;
      }
      if (shippingTypeDraft === 'SUCURSAL') {
        const manual = manualSucursalCode.trim();
        if (!manual) {
          const missing =
            !normalizedForm.province?.trim() ||
            !normalizedForm.locality?.trim() ||
            !normalizedForm.address?.trim();
          if (missing) {
            toast({
              title: 'Sucursal incompleta',
              description:
                'Elegí provincia, localidad y oficina en los desplegables del padrón, o ingresá el código de sucursal MiCorreo a mano.',
              variant: 'destructive',
            });
            return;
          }
          if (!catalogContainsLocality(addressCatalogRows, canonicalProvince, normalizedForm.locality)) {
            toast({
              title: 'Localidad no válida',
              description: 'Elegí una localidad del desplegable (padrón Correo).',
              variant: 'destructive',
            });
            return;
          }
          if (
            !catalogContainsSucursalAddress(
              addressCatalogRows,
              canonicalProvince,
              normalizedForm.locality,
              normalizedForm.address,
            )
          ) {
            toast({
              title: 'Sucursal no válida',
              description: 'Elegí la oficina en el desplegable del padrón.',
              variant: 'destructive',
            });
            return;
          }
        }
      }
      const paquete = resolveCorreoCsvPaqueteFromOrderItems(selectedOrder.items);
      const csvRow = await createCorreoCsvRow({
        provincia: normalizedForm.province || '',
        localidad: normalizedForm.locality || '',
        domicilio: normalizedForm.address || '',
        codigoPostal: normalizedForm.postalCode || '',
        nombreCompleto: normalizedForm.fullName || `${selectedOrder.customer.firstName} ${selectedOrder.customer.lastName}`,
        email: resolveEnvioEmail({
          customerEmail: selectedOrder.customer.email,
          parsedEmail: selectedOrder.customer.email?.trim()
            ? undefined
            : normalizedForm.email,
        }),
        telefono: normalizedForm.phone || selectedOrder.customer.phoneE164 || '',
        tipoEnvio: shippingTypeDraft === 'SUCURSAL' ? 'Sucursal' : 'Domicilio',
        codigoSucursalManual:
          shippingTypeDraft === 'SUCURSAL' ? manualSucursalCode.trim() || undefined : undefined,
        paquete,
      });

      if (!csvRow.ok) {
        toast({
          title: 'Dato inválido para CSV',
          description: csvRow.reason,
          variant: 'destructive',
        });
        return;
      }

      setShowParseConfirmation(true);
    } catch (validationError) {
      toast({
        title: 'Error validando datos',
        description: validationError instanceof Error ? validationError.message : 'No se pudo validar la dirección.',
        variant: 'destructive',
      });
    }
  };

  const renderDomSucCell = (order: Order) => {
    const isSucursal = order.shipping.service === 'SUCURSAL';
    const isDomicilio = order.shipping.service === 'DOMICILIO';

    return (
      <div className="inline-flex rounded-md border border-white/10 p-0.5">
        <button
          type="button"
          className={`h-6 rounded px-2 text-[11px] font-medium transition-colors ${
            isDomicilio ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
          }`}
          onClick={() => handleToggleShippingType(order, 'DOMICILIO')}
        >
          Dom.
        </button>
        <button
          type="button"
          className={`h-6 rounded px-2 text-[11px] font-medium transition-colors ${
            isSucursal ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
          }`}
          onClick={() => handleToggleShippingType(order, 'SUCURSAL')}
        >
          Suc.
        </button>
      </div>
    );
  };

  const renderEtiquetaCell = (order: Order) => {
    const shippingState = order.items[0]?.shippingState;
    const shippingChipVisual = getShippingChipVisual(shippingState || 'SIN_ENVIO');
    const uploadInProgress = isOrderMicorreoUploading(order.id, order.micorreoUploadingAt);
    const labelError = order.shippingLabelError?.trim();
    const labelState = order.labelState;
    const labelText = labelState ? labelStateLabel[labelState] : getShippingLabel(shippingState || 'SIN_ENVIO');
    const labelClass = labelState ? labelStateClass[labelState] : shippingChipVisual.textClass;
    const labelStyle = labelState
      ? undefined
      : {
          backgroundImage: shippingChipVisual.backgroundImage,
          backgroundColor: shippingChipVisual.backgroundColor,
          boxShadow: shippingChipVisual.boxShadow,
          borderColor: shippingChipVisual.borderColor,
          backdropFilter: 'saturate(140%) blur(3px)',
          color: shippingChipVisual.textColor,
          minWidth: shippingChipVisual.width,
        };
    const etiquetaError = order.labelErrorMessage || labelError;

    return (
      <div className="flex items-center gap-1.5">
        <Select
          value={shippingState || 'SIN_ENVIO'}
          onValueChange={(value) => handleShippingStateChange(order, value as ShippingState)}
        >
          <SelectTrigger className="h-auto w-auto min-w-[120px] border-none bg-transparent p-0 shadow-none hover:bg-transparent focus:ring-0 focus:ring-offset-0">
            <SelectValue>
              <span
                className={`inline-flex shrink-0 items-center justify-center rounded-full border px-3 py-1 text-xs ${labelClass}`}
                style={labelStyle}
              >
                {labelText}
              </span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {shippingStateOptions.map((stateOption) => {
              const optionVisual = getShippingChipVisual(stateOption);
              return (
                <SelectItem key={stateOption} value={stateOption} className="text-xs">
                  <span
                    className={`inline-flex items-center rounded-full border px-3 py-1 text-xs ${optionVisual.textClass}`}
                    style={{
                      backgroundImage: optionVisual.backgroundImage,
                      backgroundColor: optionVisual.backgroundColor,
                      boxShadow: optionVisual.boxShadow,
                      borderColor: optionVisual.borderColor,
                      backdropFilter: 'saturate(140%) blur(3px)',
                      color: optionVisual.textColor,
                      minWidth: optionVisual.width,
                    }}
                  >
                    {getShippingLabel(stateOption)}
                  </span>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        {uploadInProgress || order.labelState === 'generando' || order.labelState === 'pagando' ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-orange-500" aria-label="Subiendo a MiCorreo" />
        ) : null}
        {shippingState === 'ERROR_ETIQUETA' || order.labelState === 'error' ? (
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className="inline-flex h-5 w-5 shrink-0 cursor-help items-center justify-center rounded-full border border-red-500/45 bg-red-500/15 text-red-600 dark:text-red-400"
                  aria-label="Ver error de etiqueta"
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" className="max-w-sm whitespace-pre-wrap">
                {etiquetaError || 'Error al subir/pagar la etiqueta. Editá los datos y confirmá de nuevo.'}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : order.labelState === 'generada' && etiquetaError ? (
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className="inline-flex h-5 w-5 shrink-0 cursor-help items-center justify-center rounded-full border border-amber-500/45 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  aria-label="Etiqueta generada, pago pendiente"
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" className="max-w-sm whitespace-pre-wrap">
                {etiquetaError}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : null}
      </div>
    );
  };

  const renderLoadedByCell = (order: Order) => {
    const loadedBy = order.shippingDataLoadedBy;
    if (!loadedBy) return <span className="text-muted-foreground">—</span>;

    const profileImage = getUserProfileImage(loadedBy.name);
    return (
      <TooltipProvider delayDuration={200}>
        <Tooltip>
          <TooltipTrigger asChild>
            {profileImage ? (
              <img
                src={profileImage}
                alt={loadedBy.name}
                title={loadedBy.name}
                className="h-7 w-7 rounded-full border border-white/10 object-cover"
              />
            ) : (
              <span
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-muted text-[10px] font-semibold text-muted-foreground"
                title={loadedBy.name}
              >
                {getUserInitials(loadedBy.name) || '?'}
              </span>
            )}
          </TooltipTrigger>
          <TooltipContent side="top">{loadedBy.name}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  };

  const renderOrderRow = (
    order: Order,
    opts?: {
      showCsvLine?: boolean;
      showWhatsapp?: boolean;
      showShippingDetails?: boolean;
      confirmWebShipping?: boolean;
      viaCargo?: boolean;
    },
  ) => {
    const item = getRepresentativeItem(order);
    const availablePreview =
      item?.files?.baseUrl || item?.files?.vectorPreviewUrl || item?.files?.vectorUrl;
    const isSucursal = order.shipping.service === 'SUCURSAL';
    const isDomicilio = order.shipping.service === 'DOMICILIO';
    const hasShippingTypeSelected = isSucursal || isDomicilio;

    const csvLine = opts?.showCsvLine ? csvLineNumberByOrderId.get(order.id) : undefined;
    const phoneDigitsCopiar = normalizePhoneDigits(order.customer.phoneE164 || '');
    const shippingAddress = order.direccionId ? shippingAddressById.get(order.direccionId) : undefined;
    const destRecipientName = shippingAddress
      ? `${shippingAddress.nombre || ''} ${shippingAddress.apellido || ''}`.trim()
      : '';
    const destAddressLabel = formatShippingDestination(order, shippingAddress);
    const isDuplicateDestName =
      Boolean(destRecipientName) &&
      duplicateDestRecipientNames.has(
        normalizeDestRecipientName(shippingAddress?.nombre || '', shippingAddress?.apellido || ''),
      );
    const designLabel = item ? getOrderItemDisplayName(item) : 'Sin diseño';
    const loadedAtRaw = order.shippingDataLoadedAt ?? shippingAddress?.created_at ?? null;
    const cell = enviosTd;
    const customerName = `${order.customer.firstName} ${order.customer.lastName}`.trim();

    const previewThumb = availablePreview ? (
      <button
        type="button"
        title="Ver archivo"
        className={enviosThumb}
        onClick={(e) => {
          e.stopPropagation();
          void (async () => {
            try {
              const src = await resolveStorageDisplayUrl(availablePreview, item?.mockupSolicitudId);
              setPreviewImageUrl(src);
            } catch {
              setPreviewImageUrl(availablePreview);
            }
          })();
        }}
      >
        <StorageUrlImage
          url={availablePreview}
          alt="Preview archivo"
          mockupSolicitudId={item?.mockupSolicitudId}
          className="h-full w-full"
          imgClassName="h-full w-full object-contain"
          fallbackClassName="flex h-full w-full items-center justify-center bg-muted/40"
        />
      </button>
    ) : (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center text-[11px] text-muted-foreground">—</span>
    );

    return (
      <ContextMenu key={order.id}>
        <ContextMenuTrigger asChild>
      <tr
        className={`${enviosTr} ${
          isDuplicateDestName ? 'bg-amber-500/10 hover:bg-amber-500/15' : ''
        }`}
      >
        {opts?.showCsvLine ? (
          <td className={`${cell} w-10 text-center tabular-nums text-muted-foreground`}>
            {csvLine !== undefined ? csvLine : '—'}
          </td>
        ) : null}
        <td className={`${cell} whitespace-nowrap text-muted-foreground`}>{formatDate(order.orderDate)}</td>
        <td className={`${cell} max-w-[9rem] font-medium`}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate" title={customerName}>
              {customerName}
            </span>
            {isWebPendingShippingConfirmation(order) ? (
              <Badge variant="outline" className="w-fit px-1.5 py-0 text-[10px] font-normal">
                {isBotShippingData(order) ? 'Francisco — sin confirmar' : 'Web — sin confirmar'}
              </Badge>
            ) : null}
          </div>
        </td>
        {opts?.showShippingDetails ? (
          <td className={`${cell} min-w-[10rem] max-w-[14rem]`}>
            <div className="min-w-0">
              <div className="truncate" title={destRecipientName || undefined}>
                {destRecipientName || '—'}
              </div>
              <div
                className="truncate text-[11px] text-muted-foreground"
                title={destAddressLabel !== '—' ? destAddressLabel : undefined}
              >
                {destAddressLabel}
              </div>
            </div>
          </td>
        ) : null}
        {opts?.showWhatsapp ? (
          <td className={`${cell} w-12 text-center`}>
            <button
              type="button"
              title={phoneDigitsCopiar ? 'Copiar número al portapapeles' : 'Sin teléfono en la orden'}
              disabled={!phoneDigitsCopiar}
              onClick={(e) => {
                e.stopPropagation();
                void navigator.clipboard.writeText(phoneDigitsCopiar).then(
                  () => {
                    toast({
                      title: 'Teléfono copiado',
                      description: phoneDigitsCopiar,
                    });
                  },
                  () => {
                    toast({
                      title: 'No se pudo copiar',
                      description: 'Permisos del portapapeles o HTTPS requerido.',
                      variant: 'destructive',
                    });
                  },
                );
              }}
              className={`inline-flex size-7 items-center justify-center rounded-full transition-opacity ${
                phoneDigitsCopiar
                  ? 'hover:bg-muted'
                  : 'cursor-not-allowed opacity-40'
              }`}
            >
              <SvgIcon name="WHATSAPP" size={20} className="flex-shrink-0" />
            </button>
          </td>
        ) : null}
        <td className={`${cell} text-center tabular-nums text-muted-foreground`}>{order.items.length}</td>
        <td className={cell}>
          <div className="flex min-w-0 max-w-[14rem] items-center gap-2">
            {previewThumb}
            <span className="truncate" title={designLabel}>
              {designLabel}
            </span>
          </div>
        </td>
        <td className={cell}>{renderDomSucCell(order)}</td>
        <td className={cell}>{renderEtiquetaCell(order)}</td>
        {opts?.showShippingDetails ? (
          <td className={cell}>
            <div className="flex items-center gap-2">
              {renderLoadedByCell(order)}
              <div className="min-w-0">
                <div
                  className="whitespace-nowrap text-[12px] text-muted-foreground"
                  title={loadedAtRaw ? formatDateTime(loadedAtRaw) : undefined}
                >
                  {loadedAtRaw ? formatDate(loadedAtRaw) : '—'}
                </div>
                {order.shippingDataEdited ? (
                  <div className="text-[10px] text-amber-400">Editado</div>
                ) : null}
              </div>
            </div>
          </td>
        ) : null}
        <td className={cell}>
          {opts?.viaCargo ? (
            <div className="flex items-center justify-end gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="h-7 w-7 p-0"
                disabled={!order.direccionId || isWebPendingShippingConfirmation(order) || printingViaCargoIds.has(order.id)}
                title={
                  !order.direccionId
                    ? 'Cargá los datos de envío primero'
                    : isWebPendingShippingConfirmation(order)
                      ? 'Confirmá los datos de envío primero'
                      : 'Imprimir etiqueta'
                }
                aria-label="Imprimir etiqueta"
                onClick={() => void handlePrintViaCargoLabels([order])}
              >
                {printingViaCargoIds.has(order.id) ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Printer className="h-3.5 w-3.5" />
                )}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => setViaCargoDatosOrder(order)}
              >
                {isWebPendingShippingConfirmation(order) ? 'Confirmar' : order.direccionId ? 'Editar' : 'Cargar'}
              </Button>
            </div>
          ) : (
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={() => openShippingDialog(order)}
            disabled={!hasShippingTypeSelected}
            title={
              !hasShippingTypeSelected
                ? 'Seleccioná Domicilio o Sucursal primero'
                : opts?.confirmWebShipping || isWebPendingShippingConfirmation(order)
                  ? 'Confirmar datos'
                  : order.direccionId
                    ? 'Editar datos'
                    : 'Cargar datos'
            }
          >
            {opts?.confirmWebShipping || isWebPendingShippingConfirmation(order)
              ? 'Confirmar'
              : order.direccionId
                ? 'Editar'
                : 'Cargar'}
          </Button>
          )}
        </td>
      </tr>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem
            disabled={!order.direccionId || isWebPendingShippingConfirmation(order)}
            onSelect={() => {
              void handleClearShippingData(order);
            }}
          >
            Quitar datos de envío
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    );
  };

  const getTableClass = (showShippingDetails?: boolean) =>
    showShippingDetails ? `${enviosTable} min-w-[1080px]` : enviosTable;

  const tableHead = (
    showCsvLine: boolean,
    opts?: { showWhatsapp?: boolean; showShippingDetails?: boolean },
  ) => {
    const head = enviosTh;

    return (
    <thead className={enviosThead}>
      <tr>
        {showCsvLine ? (
          <th className={`${head} w-10 text-center`} title="Número de fila en el CSV (la 1 es el encabezado)">
            CSV
          </th>
        ) : null}
        <th className={head}>Fecha</th>
        <th className={head}>Cliente</th>
        {opts?.showShippingDetails ? (
          <th className={head} title="Destinatario y dirección o sucursal">
            Destino
          </th>
        ) : null}
        {opts?.showWhatsapp ? (
          <th className={`${head} w-12 text-center`} title="Copiar número de WhatsApp">
            WA
          </th>
        ) : null}
        <th className={`${head} text-center`}>Items</th>
        <th className={head}>Diseño</th>
        <th className={head}>Dom / Suc</th>
        <th className={head}>Etiqueta</th>
        {opts?.showShippingDetails ? (
          <th className={head} title="Quién cargó, cuándo, y si se editó">
            Carga
          </th>
        ) : null}
        <th className={head}> </th>
      </tr>
    </thead>
    );
  };

  if (carrierSlug && !carrierFilter) {
    return <Navigate to="/envios" replace />;
  }

  return (
    <AppMain className="flex flex-col">
      {isHub || !carrierFilter ? (
        <EnviosHub counts={carrierCounts} loading={loading} />
      ) : (
        <>
          <EnviosHeader
            carrierFilter={carrierFilter}
            counts={carrierCounts}
            showCsvButton={showCsvButton}
            csvCount={csvOrders.length}
            isGeneratingCsv={isGeneratingCsv}
            onGenerateCsv={() => void handleGenerateCsv()}
            micorreoBusy={micorreoUploadBusy}
            micorreoQueueSize={micorreoQueueSize}
          />

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-5 py-4 max-md:px-3">
            {showAndreaniSection ? (
              <>
                <AndreaniPoolCard />
                <AndreaniLabelsPanel
                  orders={orders}
                  onUpdateOrder={updateOrder}
                  onAssigned={() => {
                    void fetchOrders({ silent: true });
                  }}
                />
              </>
            ) : null}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <p className="text-sm text-muted-foreground">Cargando órdenes...</p>
              </div>
            ) : error ? (
              <div className="flex items-center justify-center py-16">
                <p className="text-destructive">Error: {error.message}</p>
              </div>
            ) : (
              <>
                {showCorreoSection ? (
                  (() => {
                    const nested = carrierFilter === 'ALL';
                    const correoTables = (
                      <>
                        <EnviosCollapsibleSection
                          variant={nested ? 'plain' : 'section'}
                          title="Con datos de envío"
                          count={ordersConDatosEnvio.length}
                          open={isConDatosExpanded}
                          onOpenChange={(open) => setConDatosOpen(open)}
                          actions={
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs"
                              disabled={!ordersConDatosEnvio.length || isBulkResettingEnvio}
                              onClick={() => void handleBulkResetSinEnvioConDatos()}
                            >
                              {isBulkResettingEnvio ? 'Aplicando…' : 'Todos → Sin envío'}
                            </Button>
                          }
                          empty={
                            eligibleOrders.length
                              ? 'Ningún pedido de Correo Argentino con datos de envío.'
                              : 'No hay pedidos en esta lista.'
                          }
                        >
                          <div className="overflow-auto max-h-[min(50vh,420px)]">
                            <table className={getTableClass(true)}>
                              {tableHead(true, { showShippingDetails: true, showWhatsapp: true })}
                              <tbody>
                                {ordersConDatosEnvio.map((o) =>
                                  renderOrderRow(o, {
                                    showCsvLine: true,
                                    showShippingDetails: true,
                                    showWhatsapp: true,
                                  }),
                                )}
                              </tbody>
                            </table>
                          </div>
                        </EnviosCollapsibleSection>

                        <EnviosCollapsibleSection
                          variant={nested ? 'plain' : 'section'}
                          title="Pendientes de cargar datos"
                          count={ordersPendientesDatos.length}
                          open={isPendientesExpanded}
                          onOpenChange={(open) => setPendientesOpen(open)}
                          empty={
                            eligibleOrders.length
                              ? 'No hay pedidos pendientes con venta en Foto enviada o Transferido.'
                              : 'No hay órdenes con fabricación lista y filtro de envío aplicable.'
                          }
                        >
                          <div className="overflow-auto max-h-[min(50vh,420px)]">
                            <table className={getTableClass(false)}>
                              {tableHead(false, { showWhatsapp: true })}
                              <tbody>
                                {ordersPendientesDatos.map((o) =>
                                  renderOrderRow(o, { showWhatsapp: true }),
                                )}
                              </tbody>
                            </table>
                          </div>
                        </EnviosCollapsibleSection>
                      </>
                    );

                    if (!nested) return correoTables;

                    return (
                      <EnviosCollapsibleSection
                        variant="panel"
                        title="Envíos Correo Argentino"
                        count={correoGroupCount}
                        open={isCorreoGroupExpanded}
                        onOpenChange={(open) => setCorreoGroupOpen(open)}
                      >
                        {correoTables}
                      </EnviosCollapsibleSection>
                    );
                  })()
                ) : null}

                {showViaCargoSection ? (
                  <EnviosCollapsibleSection
                    title="Via Cargo"
                    count={ordersViaCargo.length}
                    open={isViaCargoExpanded}
                    onOpenChange={(open) => setViaCargoOpen(open)}
                    empty="No hay pedidos de Via Cargo listos para envío."
                    actions={
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1.5 text-xs"
                        disabled={!viaCargoPrintableOrders.length || printingViaCargoIds.size > 0}
                        title="Una etiqueta 100×152 por cada pedido con datos confirmados"
                        onClick={() => void handlePrintViaCargoLabels(viaCargoPrintableOrders)}
                      >
                        {printingViaCargoIds.size > 0 ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Printer className="h-3.5 w-3.5" />
                        )}
                        Imprimir etiquetas ({viaCargoPrintableOrders.length})
                      </Button>
                    }
                  >
                    <div className="overflow-auto max-h-[min(50vh,420px)]">
                      <table className={getTableClass(true)}>
                        {tableHead(false, { showShippingDetails: true, showWhatsapp: true })}
                        <tbody>
                          {ordersViaCargo.map((o) =>
                            renderOrderRow(o, {
                              showShippingDetails: true,
                              showWhatsapp: true,
                              viaCargo: true,
                            }),
                          )}
                        </tbody>
                      </table>
                    </div>
                  </EnviosCollapsibleSection>
                ) : null}

                {lastCsvSkipped.length > 0 && showCorreoSection ? (
                  <div className="rounded-xl border bg-muted/20 p-4">
                    <p className="mb-2 text-sm font-medium">Órdenes excluidas del último CSV</p>
                    <ul className="max-h-40 space-y-1 overflow-auto text-sm text-muted-foreground">
                      {lastCsvSkipped.map((entry) => (
                        <li key={entry.orderId}>
                          {entry.orderId}: {entry.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </>
      )}

      <Dialog open={!!selectedOrder} onOpenChange={(open) => !open && closeShippingDialog()}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {selectedOrder && isWebPendingShippingConfirmation(selectedOrder)
                ? isBotShippingData(selectedOrder)
                  ? 'Confirmar datos de envío (cargados por Francisco)'
                  : 'Confirmar datos de envío (web)'
                : 'Cargar datos de envío'}
            </DialogTitle>
            <DialogDescription>
              {selectedOrder && isWebPendingShippingConfirmation(selectedOrder)
                ? isBotShippingData(selectedOrder)
                  ? 'Francisco los pidió por WhatsApp y el cliente los confirmó. Revisalos, corregí si hace falta y confirmá antes de generar etiqueta.'
                  : 'Revisá los datos del checkout, corregí si hace falta y confirmá antes de generar etiqueta.'
                : 'Pegá el mensaje del cliente, revisá el parseo y confirmá antes de guardar.'}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="raw-shipping-text">Texto del cliente</Label>
              <Textarea
                id="raw-shipping-text"
                value={rawShippingText}
                onChange={(event) => setRawShippingText(event.target.value)}
                placeholder="Pegá acá los datos de envío..."
                className="min-h-[240px]"
              />
              <Button variant="outline" onClick={handleParse} disabled={isParsingWithAi}>
                {isParsingWithAi ? 'Interpretando...' : 'Interpretar texto'}
              </Button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant={shippingTypeDraft === 'DOMICILIO' ? 'default' : 'outline'}
                  onClick={() => {
                    setShippingTypeDraft('DOMICILIO');
                    setManualSucursalCode('');
                  }}
                >
                  Domicilio
                </Button>
                <Button
                  variant={shippingTypeDraft === 'SUCURSAL' ? 'default' : 'outline'}
                  onClick={() => {
                    if (shippingTypeDraft === 'DOMICILIO') {
                      setShippingForm((prev) => ({
                        ...prev,
                        postalCode: '',
                        province: '',
                        locality: '',
                        address: '',
                      }));
                    } else {
                      setShippingForm((prev) => ({ ...prev, postalCode: '' }));
                    }
                    setShippingTypeDraft('SUCURSAL');
                  }}
                >
                  Sucursal
                </Button>
              </div>

              <div className="space-y-2">
                <Label>Nombre completo</Label>
                <Input
                  value={shippingForm.fullName}
                  onChange={(event) => setShippingForm((prev) => ({ ...prev, fullName: event.target.value }))}
                  onBlur={(event) =>
                    setShippingForm((prev) => ({ ...prev, fullName: stripAccents(event.target.value.trim()) }))
                  }
                />
              </div>
              {shippingTypeDraft === 'DOMICILIO' ? (
                <>
                  {isLoadingAddressCatalog ? (
                    <p className="text-xs text-muted-foreground">Cargando padrón de provincias…</p>
                  ) : null}
                  {!isLoadingAddressCatalog && !hasAddressCatalog ? (
                    <p className="text-xs text-muted-foreground">
                      Sin padrón en correo_sucursales. No se puede elegir provincia hasta cargar la tabla.
                    </p>
                  ) : null}
                  <div className="space-y-2">
                    <Label>Provincia</Label>
                    <Select
                      disabled={isLoadingAddressCatalog || !hasAddressCatalog}
                      value={shippingForm.province.trim() ? shippingForm.province : SELECT_EMPTY_VALUE}
                      onValueChange={(newProvince) => {
                        if (newProvince === SELECT_EMPTY_VALUE) {
                          setShippingForm((prev) => ({ ...prev, province: '' }));
                          return;
                        }
                        setShippingForm((prev) => ({
                          ...prev,
                          province: newProvince,
                          locality: normalizeLocalityForCorreo(
                            canonicalizeProvince(newProvince) || newProvince,
                            prev.locality,
                          ),
                        }));
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Provincia (padrón Correo)" />
                      </SelectTrigger>
                      <SelectContent className="max-h-[min(60vh,320px)]">
                        <SelectItem value={SELECT_EMPTY_VALUE}>(vacío)</SelectItem>
                        {provinceSelectOptions.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Localidad</Label>
                    <Input
                      value={shippingForm.locality}
                      onChange={(event) =>
                        setShippingForm((prev) => ({
                          ...prev,
                          locality: normalizeLocalityWhileTyping(event.target.value),
                        }))
                      }
                      onBlur={(event) =>
                        setShippingForm((prev) => ({
                          ...prev,
                          locality: normalizeLocalityForCorreo(
                            canonicalizeProvince(prev.province) || prev.province,
                            event.target.value,
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Domicilio (calle y número)</Label>
                    <Input
                      value={shippingForm.address}
                      onChange={(event) => setShippingForm((prev) => ({ ...prev, address: event.target.value }))}
                      onBlur={(event) =>
                        setShippingForm((prev) => ({ ...prev, address: stripAccents(event.target.value.trim()) }))
                      }
                      placeholder="Calle, número, piso…"
                    />
                  </div>
                </>
              ) : (
                <>
                  {isLoadingAddressCatalog ? (
                    <p className="text-xs text-muted-foreground">Cargando padrón…</p>
                  ) : null}
                  {!isLoadingAddressCatalog && !hasAddressCatalog ? (
                    <p className="text-xs text-muted-foreground">Sin padrón en correo_sucursales. Usá código manual.</p>
                  ) : null}
                  <div className="space-y-2">
                    <Label>Provincia</Label>
                    <Select
                      disabled={isLoadingAddressCatalog || !hasAddressCatalog}
                      value={shippingForm.province.trim() ? shippingForm.province : SELECT_EMPTY_VALUE}
                      onValueChange={(newProvince) => {
                        if (newProvince === SELECT_EMPTY_VALUE) {
                          setShippingForm((prev) => ({
                            ...prev,
                            province: '',
                            locality: '',
                            address: '',
                            postalCode: '',
                          }));
                          return;
                        }
                        setShippingForm((prev) => {
                          const pCanon = canonicalizeProvince(newProvince) || newProvince.trim();
                          const locOpts = catalogLocalityOptions(addressCatalogRows, pCanon);
                          const newLoc = locOpts[0] ?? '';
                          const addrOpts = newLoc
                            ? catalogAddressOptions(addressCatalogRows, pCanon, newLoc)
                            : [];
                          const newAddr = addrOpts[0] ?? '';
                          const cp = findPostalCodeInCatalog(
                            addressCatalogRows,
                            pCanon,
                            newLoc,
                            newAddr,
                          );
                          return {
                            ...prev,
                            province: newProvince,
                            locality: newLoc,
                            address: newAddr,
                            postalCode: cp ?? '',
                          };
                        });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Provincia" />
                      </SelectTrigger>
                      <SelectContent className="max-h-[min(60vh,320px)]">
                        <SelectItem value={SELECT_EMPTY_VALUE}>(vacío)</SelectItem>
                        {provinceSelectOptions.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Localidad</Label>
                    <Select
                      disabled={isLoadingAddressCatalog || !hasAddressCatalog}
                      value={shippingForm.locality.trim() ? shippingForm.locality : SELECT_EMPTY_VALUE}
                      onValueChange={(newLoc) => {
                        if (newLoc === SELECT_EMPTY_VALUE) {
                          setShippingForm((prev) => ({ ...prev, locality: '', address: '', postalCode: '' }));
                          return;
                        }
                        setShippingForm((prev) => {
                          const pCanon = canonicalizeProvince(prev.province) || prev.province.trim();
                          const addrOpts = catalogAddressOptions(addressCatalogRows, pCanon, newLoc);
                          const newAddr = addrOpts[0] ?? '';
                          const cp = findPostalCodeInCatalog(
                            addressCatalogRows,
                            pCanon,
                            newLoc,
                            newAddr,
                          );
                          return {
                            ...prev,
                            locality: newLoc,
                            address: newAddr,
                            postalCode: cp ?? '',
                          };
                        });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Localidad" />
                      </SelectTrigger>
                      <SelectContent className="max-h-[min(60vh,320px)]">
                        <SelectItem value={SELECT_EMPTY_VALUE}>(vacío)</SelectItem>
                        {localitySelectOptions.map((loc) => (
                          <SelectItem key={loc} value={loc}>
                            {loc}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Dirección de la sucursal</Label>
                    <Select
                      disabled={isLoadingAddressCatalog || !hasAddressCatalog}
                      value={
                        shippingForm.address.trim()
                          ? manualSucursalCode.trim()
                            ? `${shippingForm.address.trim()}||${manualSucursalCode.trim()}`
                            : shippingForm.address.trim()
                          : SELECT_EMPTY_VALUE
                      }
                      onValueChange={(newAddr) => {
                        if (newAddr === SELECT_EMPTY_VALUE) {
                          setManualSucursalCode('');
                          setShippingForm((prev) => ({ ...prev, address: '', postalCode: '' }));
                          return;
                        }
                        const parts = newAddr.split('||');
                        const domicilio = (parts[0] || '').trim();
                        const codigo = (parts[1] || '').trim();
                        if (codigo) setManualSucursalCode(codigo);

                        setShippingForm((prev) => {
                          const pCanon = canonicalizeProvince(prev.province) || prev.province.trim();
                          const loc =
                            pCanon === 'Capital Federal'
                              ? catalogLocalityOptions(addressCatalogRows, pCanon)[0] || prev.locality.trim()
                              : prev.locality.trim();
                          const cp = findPostalCodeInCatalog(addressCatalogRows, pCanon, loc, domicilio);
                          return {
                            ...prev,
                            address: domicilio,
                            postalCode: cp ?? prev.postalCode,
                          };
                        });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Calle y número (padrón)" />
                      </SelectTrigger>
                      <SelectContent className="max-h-[min(60vh,360px)]">
                        <SelectItem value={SELECT_EMPTY_VALUE}>(vacío)</SelectItem>
                        {sucursalAddressOptionsWithCode.length > 0
                          ? sucursalAddressOptionsWithCode.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value} className="whitespace-normal">
                                {opt.domicilio}
                              </SelectItem>
                            ))
                          : addressSelectOptions.map((addr) => (
                              <SelectItem key={addr} value={addr} className="whitespace-normal">
                                {addr}
                              </SelectItem>
                            ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}
              {shippingTypeDraft === 'SUCURSAL' ? (
                <div className="space-y-2">
                  <Label htmlFor="manual-sucursal-code">Código de sucursal (manual)</Label>
                  <Input
                    id="manual-sucursal-code"
                    value={manualSucursalCode}
                    onChange={(event) => setManualSucursalCode(event.target.value)}
                    placeholder="Código MiCorreo (opcional)"
                    autoComplete="off"
                  />
                </div>
              ) : null}
              <div className={shippingTypeDraft === 'SUCURSAL' ? 'space-y-2' : 'grid grid-cols-2 gap-2'}>
                {shippingTypeDraft === 'DOMICILIO' ? (
                  <div className="space-y-2">
                    <Label>Código postal</Label>
                    <Input
                      value={shippingForm.postalCode}
                      onChange={(event) => setShippingForm((prev) => ({ ...prev, postalCode: event.target.value }))}
                    />
                  </div>
                ) : null}
                <div className="space-y-2">
                  <Label>Teléfono</Label>
                  <Input
                    value={shippingForm.phone}
                    onChange={(event) =>
                      setShippingForm((prev) => ({
                        ...prev,
                        phone: normalizePhoneDigitsForEnvios(event.target.value),
                      }))
                    }
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input
                  value={shippingForm.email}
                  onChange={(event) => setShippingForm((prev) => ({ ...prev, email: event.target.value }))}
                />
              </div>
            </div>
          </div>

          {showParseConfirmation ? (
            <div className="rounded-md border p-3 bg-muted/30 text-sm">
              Confirmación final: se guardará la dirección, la venta pasará a Transferido si corresponde, y la
              etiqueta se subirá a MiCorreo en segundo plano.
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={closeShippingDialog}>
              Cancelar
            </Button>
            {!showParseConfirmation ? (
              <Button onClick={handleContinueToConfirmation} disabled={isLoadingExistingShippingData}>
                Continuar con confirmación
              </Button>
            ) : (
              <Button onClick={handleSaveShippingData} disabled={isSavingShippingData}>
                {isSavingShippingData ? 'Guardando...' : 'Confirmar y subir etiqueta'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ViaCargoDatosDialog
        order={viaCargoDatosOrder}
        userId={user?.id}
        onClose={() => setViaCargoDatosOrder(null)}
        onSaved={() => void fetchOrders({ silent: true })}
      />

      <Dialog open={!!previewImageUrl} onOpenChange={(open) => !open && setPreviewImageUrl(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Vista previa del archivo</DialogTitle>
          </DialogHeader>
          {previewImageUrl ? (
            <div className="w-full max-h-[70vh] overflow-auto rounded-md border bg-white p-4">
              <img
                src={previewImageUrl}
                alt="Preview ampliado"
                className="mx-auto h-auto max-h-[65vh] w-auto object-contain"
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Toaster />
    </AppMain>
  );
}
