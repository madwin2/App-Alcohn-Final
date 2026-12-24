import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Order, StampType, FabricationState, SaleState, ShippingState, ItemType, SoldadorPower } from '@/lib/types/index';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Upload, X } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { fetchPreciosAccesorios, fetchPreciosResolverInputForCotizacion } from '@/lib/supabase/services/preciosPro.service';
import type { PreciosResolverInput } from '@/lib/precios/resolverPrecioSello';
import { cotizarSelloRectangularCm, mmPedidoAcm, parseMedidaMmAString } from '@/lib/precios/cotizacionMedida';
import { AbecedarioFields } from '@/components/pedidos/abecedario/AbecedarioFields';
import {
  itemConfigFromForm,
  writeAbecedarioFields,
  type AbecedarioFormFields,
} from '@/lib/abecedario/abecedarioConfig';
import { OrderTypeBadge } from '@/components/pedidos/OrderTypeBadge';
import { esOrdenSinCargo } from '@/lib/pedidos/tipoPedido';
import { NonSvgVectorConfirmDialog } from '@/components/shared/NonSvgVectorConfirmDialog';
import { isSvgFileName } from '@/lib/utils/vectorFileFormat';
import { MecanizadoPersonalizadoDialog } from '@/components/pedidos/MecanizadoPersonalizadoDialog';
import { describeMecanizado, readMecanizado, type MecanizadoPersonalizado } from '@/lib/pedidos/mecanizadoPersonalizado';

const addStampSchema = z.object({
  itemType: z.enum(['SELLO', 'ABECEDARIO', 'SOLDADOR', 'MANGO_GOLPE', 'BASE_REMACHADORA']),
  designName: z.string().optional(),
  requestedWidthMm: z.number().min(1, 'La medida debe ser mayor a 0'),
  requestedHeightMm: z.number().min(1, 'La medida debe ser mayor a 0'),
  stampType: z.enum(['3MM', 'ALIMENTO', 'CLASICO', 'ABC', 'LACRE', 'PERSONALIZADO']),
  mecanizado: z.custom<MecanizadoPersonalizado>().optional(),
  soldadorPower: z.enum(['100W', '200W']).optional(),
  abecedarioTipografia: z.string().optional(),
  abecedarioAlturaMm: z.number().optional(),
  abecedarioMayusculas: z.number().optional(),
  abecedarioMinusculas: z.number().optional(),
  abecedarioNumeros: z.number().optional(),
  abecedarioExtraLetterCounts: z.record(z.string(), z.number()).optional(),
  abecedarioSpecialCharsCount: z.number().optional(),
  abecedarioSpecialCharsDescription: z.string().optional(),
  abecedarioCase: z.enum(['MAYUSCULA', 'MINUSCULA', 'AMBAS']).optional(),
  abecedarioExtraLetters: z.string().optional(),
  notes: z.string().optional(),
  itemValue: z.number().min(0, 'El valor debe ser mayor o igual a 0'),
  depositValueItem: z.number().min(0, 'La seña debe ser mayor o igual a 0'),
  fabricationState: z.enum(['SIN_HACER', 'HACIENDO', 'VERIFICAR', 'HECHO', 'REHACER', 'RETOCAR', 'PROGRAMADO']),
  saleState: z.enum(['SEÑADO', 'FOTO_ENVIADA', 'TRANSFERIDO', 'DEUDOR']),
  shippingState: z.enum(['SIN_ENVIO', 'HACER_ETIQUETA', 'ERROR_ETIQUETA', 'ETIQUETA_LISTA', 'DESPACHADO', 'SEGUIMIENTO_ENVIADO']),
  isPriority: z.boolean(),
  /** Casilla "Regalo (sin cargo)": solo aplica en órdenes Venta. */
  isGift: z.boolean().optional(),
}).superRefine((data, ctx) => {
  if (data.itemType === 'SELLO' && !data.designName?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'El nombre del diseño es requerido',
      path: ['designName'],
    });
  }
});

type AddStampFormData = z.infer<typeof addStampSchema>;

interface AddStampDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: Order;
  onAddStamp: (orderId: string, item: Partial<any>, files?: { base?: File; vector?: File; photo?: File }) => Promise<void>;
  /** Abierto desde "Sumar regalo": fuerza ítem sin cargo (solo tiene sentido en Venta). */
  forceGift?: boolean;
}

const stampTypeOptions = [
  { value: '3MM', label: '3MM' },
  { value: 'ALIMENTO', label: 'Alimento' },
  { value: 'CLASICO', label: 'Clásico' },
  { value: 'ABC', label: 'ABC' },
  { value: 'LACRE', label: 'Lacre' },
  { value: 'PERSONALIZADO', label: 'Personalizado' },
];

const itemTypeOptions: { value: ItemType; label: string }[] = [
  { value: 'SELLO', label: 'Sello' },
  { value: 'ABECEDARIO', label: 'Abecedario' },
  { value: 'SOLDADOR', label: 'Soldador Eléctrico' },
  { value: 'MANGO_GOLPE', label: 'Mango de Golpe' },
  { value: 'BASE_REMACHADORA', label: 'Base para Remachadora' },
];

const fabricationOptions = [
  { value: 'SIN_HACER', label: 'Sin Hacer' },
  { value: 'HACIENDO', label: 'Haciendo' },
  { value: 'VERIFICAR', label: 'Verificar' },
  { value: 'HECHO', label: 'Hecho' },
  { value: 'REHACER', label: 'Rehacer' },
  { value: 'RETOCAR', label: 'Retocar' },
];

const saleOptions = [
  { value: 'SEÑADO', label: 'Señado' },
  { value: 'FOTO_ENVIADA', label: 'Foto Enviada' },
  { value: 'TRANSFERIDO', label: 'Transferido' },
  { value: 'DEUDOR', label: 'Deudor' },
];

const shippingOptions = [
  { value: 'SIN_ENVIO', label: 'Sin Envío' },
  { value: 'HACER_ETIQUETA', label: 'Hacer Etiqueta' },
  { value: 'ERROR_ETIQUETA', label: 'Error de Etiqueta' },
  { value: 'ETIQUETA_LISTA', label: 'Etiqueta Lista' },
  { value: 'DESPACHADO', label: 'Despachado' },
  { value: 'SEGUIMIENTO_ENVIADO', label: 'Seguimiento Enviado' },
];

export function AddStampDialog({ open, onOpenChange, order, onAddStamp, forceGift = false }: AddStampDialogProps) {
  const { toast } = useToast();
  const [files, setFiles] = useState<{
    base?: File;
    vector?: File;
    photo?: File;
  }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mecanizadoOpen, setMecanizadoOpen] = useState(false);
  const [measureInput, setMeasureInput] = useState('');
  const [pendingNonSvgFileName, setPendingNonSvgFileName] = useState<string | null>(null);
  const pendingAddStampRef = useRef<AddStampFormData | null>(null);

  const { register, handleSubmit, formState: { errors }, setValue, watch, reset, control } = useForm<AddStampFormData>({
    resolver: zodResolver(addStampSchema),
    defaultValues: {
      itemType: 'SELLO',
      stampType: 'CLASICO',
      fabricationState: 'SIN_HACER',
      saleState: 'SEÑADO',
      shippingState: 'SIN_ENVIO',
      isPriority: false,
      isGift: forceGift,
      itemValue: 0,
      depositValueItem: 0,
      requestedWidthMm: 1,
      requestedHeightMm: 1,
    },
  });

  const [preciosCotizacion, setPreciosCotizacion] = useState<PreciosResolverInput | null>(null);
  const [preciosFetchHecho, setPreciosFetchHecho] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPreciosFetchHecho(false);
    void fetchPreciosResolverInputForCotizacion()
      .then((p) => {
        setPreciosCotizacion(p);
        setPreciosFetchHecho(true);
      })
      .catch(() => {
        setPreciosCotizacion(null);
        setPreciosFetchHecho(true);
      });
  }, [open]);

  const watchedValues = watch(['itemValue', 'depositValueItem']);
  const selectedItemType = watch('itemType');

  const orderType = order.orderType ?? 'VENTA';
  const ordenSinCargo = esOrdenSinCargo(order);
  /** Regalo forzado desde el menú, o casilla en una Venta. */
  const itemIsGiftCheckbox =
    forceGift || (watch('isGift') === true && orderType === 'VENTA');
  /** Valor y seña bloqueados en 0: orden Regalo/Prueba o ítem marcado como regalo. */
  const valoresBloqueados = ordenSinCargo || itemIsGiftCheckbox;

  useEffect(() => {
    if (!open) return;
    setValue('isGift', forceGift, { shouldDirty: false });
    if (forceGift) {
      setValue('itemValue', 0, { shouldDirty: false });
      setValue('depositValueItem', 0, { shouldDirty: false });
    }
  }, [open, forceGift, setValue]);

  useEffect(() => {
    if (!valoresBloqueados) return;
    setValue('itemValue', 0, { shouldDirty: true, shouldValidate: true });
    setValue('depositValueItem', 0, { shouldDirty: true, shouldValidate: true });
  }, [valoresBloqueados, setValue]);
  const abcFields: AbecedarioFormFields = {
    abecedarioTipografia: watch('abecedarioTipografia'),
    abecedarioAlturaMm: watch('abecedarioAlturaMm'),
    abecedarioMayusculas: watch('abecedarioMayusculas'),
    abecedarioMinusculas: watch('abecedarioMinusculas'),
    abecedarioNumeros: watch('abecedarioNumeros'),
    abecedarioExtraLetterCounts: watch('abecedarioExtraLetterCounts'),
    abecedarioSpecialCharsCount: watch('abecedarioSpecialCharsCount'),
    abecedarioSpecialCharsDescription: watch('abecedarioSpecialCharsDescription'),
    abecedarioCase: watch('abecedarioCase'),
    abecedarioExtraLetters: watch('abecedarioExtraLetters'),
  };
  const handleAbecedarioChange = (patch: Partial<AbecedarioFormFields>) => {
    writeAbecedarioFields(abcFields, patch, (key, value) => {
      setValue(key as 'abecedarioTipografia', value as never);
    });
  };
  const itemValue = watchedValues[0] || 0;
  const depositValue = watchedValues[1] || 0;
  const restante = Math.max(0, itemValue - depositValue);

  const wMmWatch = useWatch({ control, name: 'requestedWidthMm' });
  const hMmWatch = useWatch({ control, name: 'requestedHeightMm' });

  useEffect(() => {
    if (selectedItemType !== 'SELLO') return;
    // La cotización automática no aplica a regalos ni pruebas.
    if (valoresBloqueados) return;
    if (!preciosCotizacion) return;
    const w = Number(wMmWatch) || 0;
    const h = Number(hMmWatch) || 0;
    if (w < 1 || h < 1) return;
    if (w === 1 && h === 1) return;
    const { anchoCm, altoCm } = mmPedidoAcm(w, h);
    const c = cotizarSelloRectangularCm(anchoCm, altoCm, preciosCotizacion);
    if (c) setValue('itemValue', c.precioTransferencia, { shouldDirty: true, shouldValidate: true });
  }, [preciosCotizacion, selectedItemType, wMmWatch, hMmWatch, setValue, valoresBloqueados]);

  const aplicarMedidaDesdeTexto = useCallback(
    (value: string) => {
      setMeasureInput(value);
      const parsed = parseMedidaMmAString(value);
      if (parsed) {
        setValue('requestedWidthMm', parsed.anchoMm, { shouldDirty: true, shouldValidate: true });
        setValue('requestedHeightMm', parsed.altoMm, { shouldDirty: true, shouldValidate: true });
      } else if (value.trim() === '') {
        setValue('requestedWidthMm', 1);
        setValue('requestedHeightMm', 1);
      }
    },
    [setValue],
  );

  // Accesorios: el valor sale de la lista de Precios (cambia sola con las listas programadas).
  useEffect(() => {
    if (valoresBloqueados) return;
    if (
      selectedItemType !== 'SOLDADOR' &&
      selectedItemType !== 'MANGO_GOLPE' &&
      selectedItemType !== 'BASE_REMACHADORA'
    ) {
      return;
    }
    let cancelado = false;
    fetchPreciosAccesorios()
      .then((precios) => {
        if (!cancelado) setValue('itemValue', precios[selectedItemType]);
      })
      .catch(() => {
        if (cancelado) return;
        setValue('itemValue', 0);
        toast({
          title: 'No se pudo cargar el precio del accesorio',
          description: 'Completá el valor a mano.',
          variant: 'destructive',
        });
      });
    return () => {
      cancelado = true;
    };
  }, [selectedItemType, setValue, valoresBloqueados, toast]);

  useEffect(() => {
    if (selectedItemType !== 'SELLO') {
      setValue('requestedWidthMm', 1);
      setValue('requestedHeightMm', 1);
      setValue('stampType', 'CLASICO');
    }
  }, [selectedItemType, setValue]);

  const handleItemGiftToggle = (checked: boolean) => {
    setValue('isGift', checked, { shouldDirty: true });
    if (checked) {
      setValue('itemValue', 0, { shouldDirty: true, shouldValidate: true });
      setValue('depositValueItem', 0, { shouldDirty: true, shouldValidate: true });
    }
  };

  // Resetear el campo de medida cuando se abre el diálogo
  useEffect(() => {
    if (open) {
      setMeasureInput('');
      setValue('requestedWidthMm', 1);
      setValue('requestedHeightMm', 1);
    }
  }, [open, setValue]);

  const handleFileChange = (type: 'base' | 'vector' | 'photo', file: File | undefined) => {
    setFiles(prev => ({ ...prev, [type]: file }));
  };

  const submitAddStamp = async (data: AddStampFormData) => {
    try {
      setIsSubmitting(true);

      let width = 1;
      let height = 1;
      if (data.itemType === 'SELLO') {
        const parsed = parseMedidaMmAString(measureInput);
        if (!parsed) {
          toast({
            title: 'Error',
            description: 'Formato de medida inválido. Usá milímetros, ej: 40×40 o 35',
            variant: 'destructive',
          });
          setIsSubmitting(false);
          return;
        }
        width = parsed.anchoMm;
        height = parsed.altoMm;
      }

      await onAddStamp(
        order.id,
        {
          itemType: data.itemType,
          designName: data.itemType === 'SELLO' ? data.designName || '' : '',
          requestedWidthMm: width,
          requestedHeightMm: height,
          stampType: data.stampType,
          itemConfig: itemConfigFromForm(data.itemType, data),
          notes: data.notes,
          // Regalo: todo ítem nuevo es regalo. Prueba: valor 0. Venta: según la casilla / forceGift.
          isGift: orderType === 'REGALO' || forceGift || (orderType === 'VENTA' && data.isGift === true),
          itemValue: valoresBloqueados ? 0 : data.itemValue,
          depositValueItem: valoresBloqueados ? 0 : data.depositValueItem,
          restPaidAmountItem: valoresBloqueados ? 0 : restante,
          paidAmountItemCached: valoresBloqueados ? 0 : data.depositValueItem,
          balanceItemCached: valoresBloqueados ? 0 : restante,
          fabricationState: data.fabricationState,
          saleState: data.saleState,
          shippingState: data.shippingState,
          isPriority: data.isPriority,
          files: {},
          contact: {
            channel: order.items[0]?.contact?.channel || 'OTRO',
            phoneE164: order.customer.phoneE164,
          },
        },
        files,
      );

      const itemLabel =
        data.itemType === 'ABECEDARIO'
          ? 'abecedario'
          : data.itemType === 'SOLDADOR'
            ? 'soldador'
            : data.itemType === 'MANGO_GOLPE'
              ? 'mango de golpe'
              : data.itemType === 'BASE_REMACHADORA'
                ? 'base remachadora'
                : 'sello';
      toast({
        title: forceGift || data.isGift ? '¡Regalo agregado!' : '¡Ítem agregado!',
        description: forceGift || data.isGift
          ? `Se sumó ${itemLabel} sin cargo al pedido`
          : `Se ha agregado ${itemLabel} al pedido`,
      });

      reset();
      setFiles({});
      setMeasureInput('');
      onOpenChange(false);
    } catch (error) {
      console.error('Error adding stamp:', error);
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'No se pudo agregar el sello',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const onSubmit = async (data: AddStampFormData) => {
    if (files.vector && !isSvgFileName(files.vector.name)) {
      pendingAddStampRef.current = data;
      setPendingNonSvgFileName(files.vector.name);
      return;
    }
    await submitAddStamp(data);
  };

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-8 max-md:p-4">
        <DialogHeader className="pb-6">
          <DialogTitle className="text-xl">
            {forceGift ? 'Sumar regalo al pedido' : 'Agregar Ítem al Pedido'}
          </DialogTitle>
          <p className="text-sm text-muted-foreground mt-2 flex items-center gap-2 flex-wrap">
            Cliente: {order.customer.firstName} {order.customer.lastName}
            <OrderTypeBadge orderType={order.orderType} />
            {forceGift ? (
              <span className="text-xs rounded-md border border-white/15 px-2 py-0.5 text-muted-foreground">
                Sin cargo
              </span>
            ) : null}
          </p>
        </DialogHeader>
        
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {/* Diseño */}
          <div className="space-y-4">
            <h3 className="text-lg font-medium">Diseño</h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <Label>Tipo de ítem</Label>
                <Select value={watch('itemType')} onValueChange={(value) => setValue('itemType', value as ItemType)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar tipo de ítem" />
                  </SelectTrigger>
                  <SelectContent>
                    {itemTypeOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {selectedItemType === 'SELLO' && (
                <div className="col-span-2">
                  <Label htmlFor="designName">Nombre del diseño *</Label>
                  <Input
                    id="designName"
                    {...register('designName')}
                    className={errors.designName ? 'border-red-500' : ''}
                  />
                  {errors.designName && (
                    <p className="text-xs text-red-500 mt-1">{errors.designName.message}</p>
                  )}
                </div>
              )}
              {selectedItemType === 'SELLO' && (
                <div>
                  <Label htmlFor="requestedWidthMm">Medida (mm) *</Label>
                  <Input
                    id="requestedWidthMm"
                    type="text"
                    placeholder="Ej: 40×40 o 35"
                    value={measureInput}
                    onChange={(e) => aplicarMedidaDesdeTexto(e.target.value)}
                    className={errors.requestedWidthMm ? 'border-red-500' : ''}
                  />
                  {errors.requestedWidthMm && (
                    <p className="text-xs text-red-500 mt-1">{errors.requestedWidthMm.message}</p>
                  )}
                  {measureInput && !parseMedidaMmAString(measureInput) && (
                    <p className="text-xs text-yellow-500 mt-1">Formato: 40×40 o 35 (milímetros)</p>
                  )}
                  {preciosCotizacion &&
                    Number(wMmWatch) >= 1 &&
                    Number(hMmWatch) >= 1 &&
                    !(Number(wMmWatch) === 1 && Number(hMmWatch) === 1) ? (
                    <p className="text-[11px] text-muted-foreground">
                      Valor sugerido por lista (transferencia); editable.
                    </p>
                  ) : null}
                  {selectedItemType === 'SELLO' && preciosFetchHecho && !preciosCotizacion && (
                    <p className="text-[11px] text-amber-500/90 mt-1">
                      No se pudo cargar el catálogo de precios; el valor no se autocompleta.
                    </p>
                  )}
                </div>
              )}
              {(selectedItemType === 'SELLO' || selectedItemType === 'SOLDADOR') && (
              <div>
                {selectedItemType === 'SELLO' && (
                  <>
                    <Label htmlFor="stampType">Tipo de sello</Label>
                    <Select
                      value={watch('stampType')}
                      onValueChange={(value) => {
                        // Personalizado se confirma en el modal; cancelar deja el tipo anterior.
                        if (value === 'PERSONALIZADO') setMecanizadoOpen(true);
                        else setValue('stampType', value as StampType);
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Seleccionar tipo" />
                      </SelectTrigger>
                      <SelectContent>
                        {stampTypeOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {watch('stampType') === 'PERSONALIZADO' && (
                      <button type="button" onClick={() => setMecanizadoOpen(true)}
                        className="mt-1 block text-left text-[11px] text-muted-foreground underline-offset-2 hover:underline">
                        {describeMecanizado(readMecanizado(watch('mecanizado')))} · Editar
                      </button>
                    )}
                    <MecanizadoPersonalizadoDialog
                      open={mecanizadoOpen}
                      value={watch('stampType') === 'PERSONALIZADO' ? readMecanizado(watch('mecanizado')) : undefined}
                      designName={watch('designName')}
                      onCancel={() => setMecanizadoOpen(false)}
                      onSave={(m) => {
                        setValue('mecanizado', m);
                        setValue('stampType', 'PERSONALIZADO');
                        setMecanizadoOpen(false);
                      }}
                    />
                  </>
                )}
                {selectedItemType === 'SOLDADOR' && (
                  <>
                    <Label>Potencia</Label>
                    <Select onValueChange={(value) => setValue('soldadorPower', value as SoldadorPower)} value={watch('soldadorPower') || '100W'}>
                      <SelectTrigger>
                        <SelectValue placeholder="Seleccionar potencia" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="100W">100W</SelectItem>
                        <SelectItem value="200W">200W</SelectItem>
                      </SelectContent>
                    </Select>
                  </>
                )}
              </div>
              )}
              {selectedItemType === 'ABECEDARIO' && (
                <AbecedarioFields labeled values={abcFields} onChange={handleAbecedarioChange} />
              )}
              <div className="col-span-2">
                <Label htmlFor="notes">Notas</Label>
                <Textarea
                  id="notes"
                  {...register('notes')}
                  placeholder="Notas adicionales sobre el sello..."
                  rows={2}
                />
              </div>
            </div>
          </div>

          {/* Valores */}
          <div className="space-y-4">
            <h3 className="text-lg font-medium">Valores</h3>
            {ordenSinCargo ? (
              <p className="text-sm text-muted-foreground">
                Sin cargo
                {orderType === 'REGALO'
                  ? ': todo ítem nuevo de un pedido de regalo es regalo.'
                  : ': en una prueba interna el valor es 0.'}
              </p>
            ) : (
            <div className="grid grid-cols-3 gap-4">
              <div>
                <Label htmlFor="itemValue">Valor *</Label>
                <Input
                  id="itemValue"
                  type="number"
                  {...register('itemValue', { valueAsNumber: true })}
                  className={errors.itemValue ? 'border-red-500' : ''}
                  disabled={itemIsGiftCheckbox || selectedItemType === 'SOLDADOR' || selectedItemType === 'MANGO_GOLPE' || selectedItemType === 'BASE_REMACHADORA'}
                />
                {errors.itemValue && (
                  <p className="text-xs text-red-500 mt-1">{errors.itemValue.message}</p>
                )}
              </div>
              <div>
                <Label htmlFor="depositValueItem">Seña</Label>
                <Input
                  id="depositValueItem"
                  type="number"
                  {...register('depositValueItem', { valueAsNumber: true })}
                  className={errors.depositValueItem ? 'border-red-500' : ''}
                  disabled={itemIsGiftCheckbox}
                />
                {errors.depositValueItem && (
                  <p className="text-xs text-red-500 mt-1">{errors.depositValueItem.message}</p>
                )}
              </div>
              <div>
                <Label>Restante</Label>
                <Input
                  value={itemIsGiftCheckbox ? 'Sin cargo' : `$${restante.toLocaleString()}`}
                  disabled
                  className="bg-muted"
                />
              </div>
              <div className="col-span-3 flex items-center space-x-2">
                <Checkbox
                  id="isGiftItem"
                  checked={itemIsGiftCheckbox}
                  disabled={forceGift}
                  onCheckedChange={(c) => {
                    if (forceGift) return;
                    handleItemGiftToggle(c === true);
                  }}
                />
                <Label htmlFor="isGiftItem" className={`text-sm font-medium ${forceGift ? '' : 'cursor-pointer'}`}>
                  🎁 Regalo (sin cargo)
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {forceGift
                      ? 'Este ítem viaja con el pedido y no se cobra.'
                      : 'Viaja con el pedido pero no se cobra.'}
                  </span>
                </Label>
              </div>
            </div>
            )}
          </div>

          {/* Estados */}
          <div className="space-y-4">
            <h3 className="text-lg font-medium">Estados</h3>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <Label htmlFor="fabricationState">Fabricación</Label>
                <Select onValueChange={(value) => setValue('fabricationState', value as FabricationState)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar estado" />
                  </SelectTrigger>
                  <SelectContent>
                    {fabricationOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="saleState">Venta</Label>
                <Select onValueChange={(value) => setValue('saleState', value as SaleState)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar estado" />
                  </SelectTrigger>
                  <SelectContent>
                    {saleOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="shippingState">Envío</Label>
                <Select onValueChange={(value) => setValue('shippingState', value as ShippingState)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar estado" />
                  </SelectTrigger>
                  <SelectContent>
                    {shippingOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-3">
                <div className="flex items-center space-x-2">
                  <Checkbox 
                    id="isPriority" 
                    checked={watch('isPriority')}
                    onCheckedChange={(checked) => setValue('isPriority', !!checked)}
                  />
                  <Label htmlFor="isPriority" className="text-sm font-medium">
                    🔥 Sello Prioritario
                  </Label>
                </div>
              </div>
            </div>
          </div>

          {/* Archivos */}
          <div className="space-y-4">
            <h3 className="text-lg font-medium">Archivos</h3>
            <div className="grid grid-cols-3 gap-4">
              {(['base', 'vector', 'photo'] as const).map((type) => (
                <div key={type} className="space-y-2">
                  <Label className="capitalize">
                    {type === 'base' ? 'Base' : type === 'vector' ? 'Vector' : 'Foto sello'}
                  </Label>
                  <div className="border-2 border-dashed border-muted-foreground/25 rounded-lg p-4 text-center">
                    {files[type] ? (
                      <div className="space-y-2">
                        <p className="text-sm font-medium truncate">{files[type]?.name}</p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleFileChange(type, undefined)}
                        >
                          <X className="h-4 w-4 mr-2" />
                          Quitar
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <Upload className="h-8 w-8 mx-auto text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">Subir archivo</p>
                        <input
                          type="file"
                          accept={type === 'photo' ? 'image/*' : 'image/*,.svg,.pdf,.ai,.eps,image/svg+xml'}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleFileChange(type, file);
                          }}
                          className="hidden"
                          id={`file-${type}`}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => document.getElementById(`file-${type}`)?.click()}
                        >
                          Seleccionar
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Botones */}
          <div className="flex justify-end gap-2 pt-4 border-t">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Agregando...' : 'Agregar Ítem'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    <NonSvgVectorConfirmDialog
      open={Boolean(pendingNonSvgFileName)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setPendingNonSvgFileName(null);
          pendingAddStampRef.current = null;
        }
      }}
      fileName={pendingNonSvgFileName ?? ''}
      onConfirm={() => {
        const pending = pendingAddStampRef.current;
        setPendingNonSvgFileName(null);
        pendingAddStampRef.current = null;
        if (pending) void submitAddStamp(pending);
      }}
      onCancel={() => {
        setPendingNonSvgFileName(null);
        pendingAddStampRef.current = null;
      }}
    />
    </>
  );
}





