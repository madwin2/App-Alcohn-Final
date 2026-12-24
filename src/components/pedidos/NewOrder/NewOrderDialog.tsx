import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { NewOrderStepForm } from './NewOrderStepForm';
import { NewOrderFormData, Order, OrderItem } from '@/lib/types/index';
import type { OrderType } from '@/lib/pedidos/tipoPedido';
import { useToast } from '@/components/ui/use-toast';
import { useSound } from '@/lib/hooks/useSound';
import { useOrders } from '@/lib/hooks/useOrders';
import { useRef, useState } from 'react';
import { notifyOrderRegistered } from '@/lib/supabase/services/orders.service';
import { itemConfigFromForm } from '@/lib/abecedario/abecedarioConfig';
import type { PaisInternacional } from '@/lib/internacional';
import type { SavedDesignData } from './newOrderDesignUtils';
import { NonSvgVectorConfirmDialog } from '@/components/shared/NonSvgVectorConfirmDialog';
import { isSvgFileName } from '@/lib/utils/vectorFileFormat';

interface NewOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Opcional: inyectar funciones desde la página (recomendado) para que el estado de la tabla
   * se actualice sin refrescar. Si no se provee, el dialog usa su propio useOrders (estado aislado).
   */
  createOrder?: (formData: NewOrderFormData) => Promise<Order>;
  addStampToOrder?: (
    orderId: string,
    item: Partial<OrderItem>,
    files?: { base?: File; vector?: File; photo?: File },
    options?: { notifyCustomer?: boolean },
  ) => Promise<any>;
  fetchOrders?: () => Promise<void>;
  /** Pedidos cargados (para ofrecer sumar un regalo a un pedido abierto del cliente). Default: los del contexto. */
  orders?: Order[];
  /** Datos precargados del paso 1 (p. ej. desde la extensión de WhatsApp). Siguen siendo editables. */
  initialCustomer?: Partial<NewOrderFormData['customer']>;
  /** Se llama con el pedido recién creado, antes de cerrar. */
  onCreated?: (order: Order) => void;
  /** 'page': mismo formulario sin la ventana modal (página `/extension/nuevo-pedido`). */
  layout?: 'dialog' | 'page';
}

export type SaveDesignOptions = {
  /** Si se indica, reemplaza el diseño en ese índice en lugar de agregar uno nuevo. */
  index?: number;
  createOrder?: boolean;
  /** Tras guardar el primer diseño, pasar al paso 3 para agregar más. */
  advanceToStep3?: boolean;
};

/** Regalo/Prueba: valor y seña en 0; Regalo marca el ítem como regalo; Prueba sin transportista. */
function alignDesignToOrderType(design: SavedDesignData, type: OrderType): SavedDesignData {
  if (type === 'VENTA') return design;
  return {
    ...design,
    order: { ...design.order, isGift: type === 'REGALO' },
    values: { totalValue: 0, depositValue: 0 },
    shipping:
      type === 'PRUEBA'
        ? ({ ...design.shipping, carrier: undefined, service: undefined } as unknown as SavedDesignData['shipping'])
        : design.shipping,
  };
}

export function NewOrderDialog({
  open,
  onOpenChange,
  createOrder: createOrderProp,
  addStampToOrder: addStampToOrderProp,
  fetchOrders: fetchOrdersProp,
  orders: ordersProp,
  initialCustomer,
  onCreated,
  layout = 'dialog',
}: NewOrderDialogProps) {
  const { toast } = useToast();
  const { playSound } = useSound();
  const ordersApi = useOrders();
  const createOrder = createOrderProp ?? ordersApi.createOrder;
  const addStampToOrder = addStampToOrderProp ?? ordersApi.addStampToOrder;
  const fetchOrders = fetchOrdersProp ?? ordersApi.fetchOrders;
  const ordersForGift = ordersProp ?? ordersApi.orders;
  const [currentStep, setCurrentStep] = useState(1);
  const [customerData, setCustomerData] = useState<NewOrderFormData['customer'] | null>(null);
  const [skipConfirmationWebhook, setSkipConfirmationWebhook] = useState(false);
  const [muteAutoMessages, setMuteAutoMessages] = useState(false);
  const [orderType, setOrderType] = useState<OrderType>('VENTA');
  const [testReason, setTestReason] = useState('');
  const [attachGiftToOrderId, setAttachGiftToOrderId] = useState<string | null>(null);
  const [internationalCountryIso2, setInternationalCountryIso2] = useState<PaisInternacional['iso2'] | null>(null);
  const [designs, setDesigns] = useState<SavedDesignData[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingNonSvgFileName, setPendingNonSvgFileName] = useState<string | null>(null);
  const pendingSubmitRef = useRef<{
    designs: SavedDesignData[];
    customer: NewOrderFormData['customer'];
  } | null>(null);

  const findFirstNonSvgVector = (list: SavedDesignData[]): File | null => {
    for (const design of list) {
      const vector = design.files?.vector;
      if (vector && !isSvgFileName(vector.name)) return vector;
    }
    return null;
  };

  const handleStepSubmit = (
    stepData: {
      customer?: NewOrderFormData['customer'];
      skipConfirmationWebhook?: boolean;
      muteAutoMessages?: boolean;
      internationalCountryIso2?: PaisInternacional['iso2'] | null;
      orderType?: OrderType;
      testReason?: string;
      attachGiftToOrderId?: string | null;
    },
    step: number,
  ) => {
    if (step === 1) {
      const nextType = stepData.orderType ?? 'VENTA';
      setCustomerData(stepData.customer!);
      setOrderType(nextType);
      setTestReason(nextType === 'PRUEBA' ? stepData.testReason?.trim() ?? '' : '');
      setAttachGiftToOrderId(nextType === 'REGALO' ? stepData.attachGiftToOrderId ?? null : null);
      // Prueba nunca avisa al cliente (cliente interno sin teléfono).
      setSkipConfirmationWebhook(nextType === 'PRUEBA' || stepData.skipConfirmationWebhook === true);
      setMuteAutoMessages(
        nextType !== 'PRUEBA' && stepData.skipConfirmationWebhook === true && stepData.muteAutoMessages === true,
      );
      setInternationalCountryIso2(nextType === 'VENTA' ? stepData.internationalCountryIso2 ?? null : null);
      if (nextType !== orderType) {
        // Si cambió el tipo con diseños ya guardados, alinearlos (valores en 0, marca de regalo, sin envío en Prueba).
        setDesigns((prev) => prev.map((d) => alignDesignToOrderType(d, nextType)));
      }
      setCurrentStep(2);
    }
  };

  const handleDesignSave = (designData: SavedDesignData, options: SaveDesignOptions = {}) => {
    setDesigns((prev) => {
      const updated =
        options.index !== undefined
          ? prev.map((d, i) => (i === options.index ? designData : d))
          : [...prev, designData];

      if (options.createOrder && customerData) {
        setTimeout(() => {
          handleFinalSubmitWithDesigns(updated, customerData);
        }, 100);
      }

      return updated;
    });

    if (options.advanceToStep3) {
      setCurrentStep(3);
    }
  };

  const handleFinalSubmit = async () => {
    if (!customerData || designs.length === 0) {
      toast({
        title: 'Error',
        description: 'Debe completar la información del cliente y agregar al menos un diseño',
        variant: 'destructive',
      });
      return;
    }
    handleFinalSubmitWithDesigns(designs, customerData);
  };

  const handleFinalSubmitWithDesigns = async (
    designsToUse: SavedDesignData[],
    customerToUse: NewOrderFormData['customer'],
    options?: { skipNonSvgCheck?: boolean },
  ) => {
    if (!customerToUse || designsToUse.length === 0) {
      toast({
        title: 'Error',
        description: 'Debe completar la información del cliente y agregar al menos un diseño',
        variant: 'destructive',
      });
      return;
    }

    if (!options?.skipNonSvgCheck) {
      const nonSvg = findFirstNonSvgVector(designsToUse);
      if (nonSvg) {
        pendingSubmitRef.current = { designs: designsToUse, customer: customerToUse };
        setPendingNonSvgFileName(nonSvg.name);
        return;
      }
    }

    try {
      setIsSubmitting(true);

      const firstDesign = designsToUse[0];
      const orderData: NewOrderFormData = {
        customer: customerToUse,
        internationalCountryIso2,
        orderType,
        testReason: orderType === 'PRUEBA' ? testReason : undefined,
        attachGiftToOrderId: orderType === 'REGALO' ? attachGiftToOrderId : null,
        skipConfirmationWebhook,
        muteAutoMessages,
        order: {
          ...firstDesign.order,
          requestedHeightMm: firstDesign.order.requestedHeightMm || firstDesign.order.requestedWidthMm,
        },
        values: firstDesign.values,
        shipping: firstDesign.shipping,
        states: firstDesign.states,
        files: firstDesign.files || {},
      };

      const createdOrder = await createOrder(orderData);

      for (let i = 1; i < designsToUse.length; i++) {
        const design = designsToUse[i];
        await addStampToOrder(
          createdOrder.id,
          {
            designName: design.order.designName,
            requestedWidthMm: design.order.requestedWidthMm,
            requestedHeightMm: design.order.requestedHeightMm || design.order.requestedWidthMm,
            itemType: design.order.itemType || 'SELLO',
            stampType: design.order.stampType,
            itemConfig: itemConfigFromForm(design.order.itemType, design.order),
            notes: design.order.notes,
            isGift: orderType === 'REGALO' || design.order.isGift === true,
            itemValue: design.values.totalValue,
            fabricationState: design.states.fabrication,
            isPriority: design.states.isPriority,
            saleState: design.states.sale || 'SEÑADO',
            shippingState: design.states.shipping || 'SIN_ENVIO',
            depositValueItem: design.values.depositValue,
            restPaidAmountItem: design.values.totalValue - design.values.depositValue,
            paidAmountItemCached: design.values.depositValue,
            balanceItemCached: design.values.totalValue - design.values.depositValue,
            files: {},
            contact: {
              channel: customerToUse.channel,
              phoneE164: customerToUse.phoneE164,
            },
          },
          design.files,
          { notifyCustomer: false },
        );
      }

      await fetchOrders();

      // Prueba nunca notifica. Regalo sumado a un pedido abierto tampoco (el cliente ya fue avisado de ese pedido).
      const shouldNotifyCustomer =
        !skipConfirmationWebhook && orderType !== 'PRUEBA' && !(orderType === 'REGALO' && attachGiftToOrderId);
      if (shouldNotifyCustomer) {
        await notifyOrderRegistered(createdOrder);
      }

      playSound('success');

      toast({
        title:
          orderType === 'PRUEBA' ? '¡Prueba creada!' : orderType === 'REGALO' ? '¡Regalo creado!' : '¡Pedido creado!',
        description:
          orderType === 'PRUEBA'
            ? `Se ha creado la prueba interna con ${designsToUse.length} diseño(s)`
            : orderType === 'REGALO' && attachGiftToOrderId
              ? `Se sumó el regalo (${designsToUse.length} diseño(s)) al pedido abierto de ${customerToUse.firstName} ${customerToUse.lastName}`
              : `Se ha creado el pedido${orderType === 'REGALO' ? ' de regalo' : ''} con ${designsToUse.length} diseño(s) para ${customerToUse.firstName} ${customerToUse.lastName}`,
      });

      if (createdOrder.shipping?.carrier === 'ANDREANI' && !createdOrder.andreaniLinkUrl) {
        toast({
          title: 'Sin links Andreani',
          description: 'Sin links Andreani disponibles — generá más',
          variant: 'destructive',
        });
      }

      onCreated?.(createdOrder);
      setCurrentStep(1);
      setCustomerData(null);
      setSkipConfirmationWebhook(false);
      setMuteAutoMessages(false);
      setOrderType('VENTA');
      setTestReason('');
      setAttachGiftToOrderId(null);
      setInternationalCountryIso2(null);
      setDesigns([]);
      onOpenChange(false);
    } catch (error) {
      console.error('Error creating order:', error);
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'No se pudo crear el pedido',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    setCurrentStep(1);
    setCustomerData(null);
    setSkipConfirmationWebhook(false);
    setMuteAutoMessages(false);
    setOrderType('VENTA');
    setTestReason('');
    setAttachGiftToOrderId(null);
    setInternationalCountryIso2(null);
    setDesigns([]);
    onOpenChange(false);
  };

  const handleBack = () => {
    if (currentStep === 3) {
      setCurrentStep(2);
    } else {
      setCurrentStep(1);
    }
  };

  const handleCreateOrder = (currentDesign?: SavedDesignData, editIndex?: number) => {
    if (currentDesign) {
      handleDesignSave(currentDesign, {
        index: editIndex,
        createOrder: true,
      });
      return;
    }

    if (designs.length === 0) {
      toast({
        title: 'Error',
        description: 'Debe agregar al menos un diseño antes de crear el pedido',
        variant: 'destructive',
      });
      return;
    }
    handleFinalSubmit();
  };

  const title = (
    <>
      Nuevo Pedido - Paso {currentStep} de {currentStep === 1 ? 3 : currentStep === 2 ? 3 : 'Final'}
      {designs.length > 0 && (
        <span className="ml-2 text-sm font-normal text-muted-foreground">
          ({designs.length} diseño{designs.length > 1 ? 's' : ''} agregado{designs.length > 1 ? 's' : ''})
        </span>
      )}
    </>
  );

  const stepForm = (
    <NewOrderStepForm
      currentStep={currentStep}
      onStepSubmit={handleStepSubmit}
      onDesignSave={handleDesignSave}
      onCancel={handleCancel}
      onBack={handleBack}
      onCreateOrder={handleCreateOrder}
      initialData={{
        ...(customerData
          ? { customer: customerData }
          : initialCustomer
            ? { customer: initialCustomer as NewOrderFormData['customer'] }
            : {}),
        skipConfirmationWebhook,
        muteAutoMessages,
        internationalCountryIso2,
        orderType,
        testReason,
        attachGiftToOrderId,
      }}
      savedDesigns={designs}
      isSubmitting={isSubmitting}
      orders={ordersForGift}
    />
  );

  return (
    <>
      {layout === 'page' ? (
        <div>
          <h1 className="pb-6 mb-6 border-b text-xl font-semibold">{title}</h1>
          {stepForm}
        </div>
      ) : (
        <Dialog open={open} onOpenChange={onOpenChange}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-8 max-md:p-4 border border-white/20 shadow-[0_0_80px_rgba(255,255,255,0.075),0_0_150px_rgba(255,255,255,0.05),0_0_220px_rgba(255,255,255,0.025)]">
            <DialogHeader className="pb-6 border-b">
              <DialogTitle className="text-xl">{title}</DialogTitle>
            </DialogHeader>
            {stepForm}
          </DialogContent>
        </Dialog>
      )}
      <NonSvgVectorConfirmDialog
        open={Boolean(pendingNonSvgFileName)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setPendingNonSvgFileName(null);
            pendingSubmitRef.current = null;
          }
        }}
        fileName={pendingNonSvgFileName ?? ''}
        onConfirm={() => {
          const pending = pendingSubmitRef.current;
          setPendingNonSvgFileName(null);
          pendingSubmitRef.current = null;
          if (pending) {
            void handleFinalSubmitWithDesigns(pending.designs, pending.customer, {
              skipNonSvgCheck: true,
            });
          }
        }}
        onCancel={() => {
          setPendingNonSvgFileName(null);
          pendingSubmitRef.current = null;
        }}
      />
    </>
  );
}
