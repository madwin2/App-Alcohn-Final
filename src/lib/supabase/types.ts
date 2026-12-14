// Tipos de base de datos de Supabase
export interface Database {
  public: {
    Tables: {
      clientes: {
        Row: {
          id: string;
          nombre: string;
          apellido: string;
          medio_contacto: 'Whatsapp' | 'Facebook' | 'Instagram' | 'Mail' | 'Web' | 'Otro' | null;
          telefono: string;
          dni: string | null;
          mail: string | null;
          es_interno?: boolean | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: Omit<Database['public']['Tables']['clientes']['Row'], 'id' | 'created_at' | 'updated_at'>;
        Update: Partial<Database['public']['Tables']['clientes']['Insert']>;
      };
      direcciones: {
        Row: {
          id: string;
          cliente_id: string;
          activa: boolean | null;
          codigo_postal: string;
          provincia: string;
          localidad: string;
          domicilio: string;
          codigo_sucursal_micorreo: string | null;
          nombre: string;
          apellido: string;
          telefono: string | null;
          dni: string | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: Omit<Database['public']['Tables']['direcciones']['Row'], 'id' | 'created_at' | 'updated_at'>;
        Update: Partial<Database['public']['Tables']['direcciones']['Insert']>;
      };
      ordenes: {
        Row: {
          id: string;
          cliente_id: string;
          direccion_id: string | null;
          empresa_envio: 'Andreani' | 'Correo Argentino' | 'Via Cargo' | 'Retiro' | 'Retiro en Persona' | 'DHL' | null;
          tipo_envio: 'Domicilio' | 'Sucursal' | 'Retiro' | null;
          cantidad_sellos: number | null;
          senia_total: number | null;
          valor_total: number | null;
          costo_fabricacion_total: number | null;
          margen_fabricacion_total: number | null;
          restante: number | null;
          seguimiento: string | null;
          estado_orden: 'Señado' | 'Hecho' | 'Foto' | 'Transferido' | 'Hacer Etiqueta' | 'Etiqueta Lista' | 'Despachado' | 'Seguimiento Enviado' | null;
          fecha: string | null;
          estado_envio:
            | 'Sin envio'
            | 'Hacer Etiqueta'
            | 'Etiqueta Lista'
            | 'Error de Etiqueta'
            | 'Despachado'
            | 'Seguimiento Enviado'
            | null;
          /** Fecha en que el pedido pasó a Seguimiento Enviado (trigger + backfill). */
          seguimiento_enviado_at?: string | null;
          error_etiqueta_mensaje?: string | null;
          taken_by: string | null;
          envio_datos_cargado_por?: string | null;
          envio_datos_cargado_at?: string | null;
          envio_datos_editado?: boolean | null;
          micorreo_subiendo_at?: string | null;
          micorreo_subiendo_por?: string | null;
          etiqueta_estado?: 'pendiente' | 'generando' | 'generada' | 'pagando' | 'pagada' | 'error' | null;
          etiqueta_error_codigo?: string | null;
          etiqueta_error_mensaje?: string | null;
          etiqueta_generada_at?: string | null;
          etiqueta_pagada_at?: string | null;
          etiqueta_actualizada_at?: string | null;
          /** Pedidos de la web Alcohn (ver migración 001_web_alcohn_integration.sql). */
          origen?: 'Web' | 'App' | null;
          metodo_pago?: 'Openpay' | 'Transferencia' | null;
          estado_pago_web?:
            | 'pendiente'
            | 'pago_fallido'
            | 'esperando_comprobante'
            | 'pagado'
            | 'abandonado'
            | null;
          mockup_solicitud_id?: string | null;
          web_checkout_ref?: string | null;
          openpay_order_id?: string | null;
          pago_error_codigo?: string | null;
          pago_error_mensaje?: string | null;
          ultimo_intento_pago_at?: string | null;
          pago_confirmado_at?: string | null;
          comprobante_path?: string | null;
          comprobante_url?: string | null;
          comprobante_subido_at?: string | null;
          comprobante_validado_at?: string | null;
          comprobante_validado_por?: string | null;
          notas_web?: Record<string, unknown> | null;
          carrito_json?: Record<string, unknown> | null;
          /** Venta (default) | Prueba | Regalo | Garantía. No cambiar después del INSERT. */
          tipo_pedido?: 'Venta' | 'Prueba' | 'Regalo' | 'Garantía' | null;
          motivo_prueba?: string | null;
          /** Pedido original cuando tipo_pedido = Garantía. */
          orden_origen_id?: string | null;
          /** true: no se manda ningún WhatsApp automático de este pedido. */
          sin_mensajes_automaticos?: boolean;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: Omit<Database['public']['Tables']['ordenes']['Row'], 'id' | 'created_at' | 'updated_at' | 'cantidad_sellos' | 'senia_total' | 'valor_total' | 'restante'>;
        Update: Partial<Database['public']['Tables']['ordenes']['Insert']>;
      };
      sellos: {
        Row: {
          id: string;
          orden_id: string;
          programa_id: string | null;
          programa_nombre?: string | null;
          fecha: string | null;
          tipo: 'Clasico' | '3mm' | 'Lacre' | 'Alimento' | 'ABC' | 'Personalizado' | null;
          senia: number | null;
          fecha_limite: string | null;
          diseno: string | null;
          nota: string | null;
          valor: number;
          costo_fabricacion: number | null;
          margen_fabricacion: number | null;
          restante: number | null;
          estado_fabricacion: 'Sin Hacer' | 'Haciendo' | 'Hecho' | 'Rehacer' | 'Retocar' | 'Prioridad' | 'Verificar' | 'Programado' | null;
          estado_fabricacion_previo?: string | null;
          estado_venta: 'Señado' | 'Foto' | 'Transferido' | null;
          archivo_base: string | null;
          archivo_base_mejorado?: string | null;
          archivo_base_mejorado_at?: string | null;
          foto_sello: string | null;
          archivo_vector_preview: string | null;
          estado_vectorizacion?: 'BASE' | 'VECTORIZADO' | 'DESCARGADO' | 'EN_PROCESO' | 'ERROR' | null;
          error_vectorizacion_mensaje?: string | null;
          tipo_planchuela: 100 | 63 | 38 | 25 | 19 | 12 | null;
          tiempo: number | null;
          maquina: 'C' | 'G' | 'XL' | null;
          estado_aspire: 'Aspire G' | 'Aspire G Check' | 'Aspire C' | 'Aspire C Check' | 'Aspire XL' | 'Aspire XL Check' | null;
          item_type: 'SELLO' | 'ABECEDARIO' | 'SOLDADOR' | 'MANGO_GOLPE' | 'BASE_REMACHADORA' | null;
          item_config: Record<string, any> | null;
          largo_real: number | null;
          ancho_real: number | null;
          largo_fabricacion_mm: number | null;
          ancho_fabricacion_mm: number | null;
          es_prioritario?: boolean | null;
          /** Solicitud de mockup web asociada (cuando el sello viene del wizard). */
          mockup_solicitud_id?: string | null;
          motivo_salida_programa?: string | null;
          no_importado_motivo?: string | null;
          /** Ítem sin cargo (regalo). */
          es_regalo?: boolean | null;
          /** Ítem original del que se clonó (pedido Garantía). */
          sello_origen_id?: string | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: Omit<Database['public']['Tables']['sellos']['Row'], 'id' | 'created_at' | 'updated_at' | 'restante'>;
        Update: Partial<Database['public']['Tables']['sellos']['Insert']>;
      };
      vector_jobs: {
        Row: {
          id: string;
          sello_id: string;
          orden_id: string;
          estado: 'PENDING' | 'PROCESSING' | 'DONE' | 'ERROR';
          attempts: number;
          max_attempts: number;
          locked_at: string | null;
          run_after: string | null;
          last_error: string | null;
          worker_id: string | null;
          created_at: string;
          updated_at: string;
          finished_at: string | null;
        };
        Insert: {
          id?: string;
          sello_id: string;
          orden_id: string;
          estado?: 'PENDING' | 'PROCESSING' | 'DONE' | 'ERROR';
          attempts?: number;
          max_attempts?: number;
          locked_at?: string | null;
          run_after?: string | null;
          last_error?: string | null;
          worker_id?: string | null;
          created_at?: string;
          updated_at?: string;
          finished_at?: string | null;
        };
        Update: Partial<{
          sello_id: string;
          orden_id: string;
          estado: 'PENDING' | 'PROCESSING' | 'DONE' | 'ERROR';
          attempts: number;
          max_attempts: number;
          locked_at: string | null;
          run_after: string | null;
          last_error: string | null;
          worker_id: string | null;
          updated_at: string;
          finished_at: string | null;
        }>;
      };
      programa: {
        Row: {
          id: string;
          fecha: string | null;
          nombre: string;
          cantidad_sellos: number | null;
          maquina: 'C' | 'G' | 'XL' | 'ABC' | 'Circular' | null;
          estado_fabricacion: 'Sin Hacer' | 'Haciendo' | 'Hecho' | 'Verificado' | 'Rehacer' | null;
          tiempo_maximo: number | null;
          largo_usado_63: number | null;
          largo_usado_38: number | null;
          largo_usado_25: number | null;
          largo_usado_19: number | null;
          largo_usado_12: number | null;
          verificado: boolean | null;
          bloqueado?: boolean | null;
          bloqueado_at?: string | null;
          bloqueado_por?: string | null;
          descripcion?: string | null;
          archivo_zip_url?: string | null;
          archivo_zip_generado_at?: string | null;
          archivo_aspire_url?: string | null;
          archivo_aspire_nombre?: string | null;
          archivo_aspire_subido_at?: string | null;
          sync_at?: string | null;
          sync_origen?: 'GADGET' | 'ARCHIVO_SUBIDO' | null;
          sync_payload?: Record<string, unknown> | null;
          maquinado_minutos?: number | null;
          material_real_por_planchuela?: Record<string, number> | null;
          preview_url?: string | null;
          dirty?: boolean | null;
          estado_programa?: 'BORRADOR' | 'LISTO' | 'BLOQUEADO' | 'EN_FABRICACION' | 'FINALIZADO' | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: Omit<Database['public']['Tables']['programa']['Row'], 'id' | 'created_at' | 'updated_at' | 'cantidad_sellos'>;
        Update: Partial<Database['public']['Tables']['programa']['Insert']>;
      };
      programa_archivos_base: {
        Row: {
          maquina: 'C' | 'G' | 'XL';
          archivo_base_url: string;
          archivo_gadget_url?: string | null;
          updated_at: string;
        };
        Insert: {
          maquina: 'C' | 'G' | 'XL';
          archivo_base_url: string;
          archivo_gadget_url?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['programa_archivos_base']['Insert']>;
      };
      costos_de_envio: {
        Row: {
          id: string;
          empresa: 'Andreani' | 'Correo Argentino' | 'Via Cargo';
          servicio: 'Domicilio' | 'Sucursal';
          costo: number;
          activo_desde: string | null;
          activo: boolean | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: Omit<Database['public']['Tables']['costos_de_envio']['Row'], 'id' | 'created_at' | 'updated_at'>;
        Update: Partial<Database['public']['Tables']['costos_de_envio']['Insert']>;
      };
      fabricacion_parametros: {
        Row: {
          id: string;
          effective_from: string;
          params: Record<string, number>;
          created_at: string;
          note: string | null;
        };
        Insert: {
          id?: string;
          effective_from: string;
          params: Record<string, number>;
          note?: string | null;
          created_at?: string;
        };
        Update: Partial<{
          effective_from: string;
          params: Record<string, number>;
          note: string | null;
        }>;
      };
      bronce_consumo: {
        Row: {
          id: string;
          sello_id: string;
          tipo_planchuela_ref: 12 | 19 | 25 | 38 | 63;
          largo_cm: number;
          costo_pesos: number | null;
          consumed_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          sello_id: string;
          tipo_planchuela_ref: 12 | 19 | 25 | 38 | 63;
          largo_cm: number;
          costo_pesos?: number | null;
          consumed_at?: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['bronce_consumo']['Insert']>;
      };
      estado_historial: {
        Row: {
          id: string;
          orden_id: string;
          sello_id: string | null;
          campo: 'estado_fabricacion' | 'estado_venta' | 'estado_envio' | 'estado_orden' | 'estado_vectorizacion';
          estado_anterior: string | null;
          estado_nuevo: string | null;
          changed_at: string;
        };
        Insert: {
          id?: string;
          orden_id: string;
          sello_id?: string | null;
          campo: 'estado_fabricacion' | 'estado_venta' | 'estado_envio' | 'estado_orden' | 'estado_vectorizacion';
          estado_anterior?: string | null;
          estado_nuevo?: string | null;
          changed_at?: string;
        };
        Update: Partial<Database['public']['Tables']['estado_historial']['Insert']>;
      };
      envio_eventos: {
        Row: {
          id: string;
          orden_id: string;
          tipo_evento: 'csv_generado' | 'etiqueta_descargada' | 'etiqueta_reimpresa';
          created_at: string;
          created_by: string | null;
          meta: Record<string, unknown> | null;
        };
        Insert: {
          id?: string;
          orden_id: string;
          tipo_evento: 'csv_generado' | 'etiqueta_descargada' | 'etiqueta_reimpresa';
          created_at?: string;
          created_by?: string | null;
          meta?: Record<string, unknown> | null;
        };
        Update: Partial<Database['public']['Tables']['envio_eventos']['Insert']>;
      };
      economia_movimientos_reales: {
        Row: {
          id: string;
          movement_date: string;
          movement_type: 'USD_PURCHASE' | 'INV_EMPRESA' | 'INV_CYPREA';
          amount_ars: number;
          amount_usd: number | null;
          usd_rate: number | null;
          note: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          movement_date: string;
          movement_type: 'USD_PURCHASE' | 'INV_EMPRESA' | 'INV_CYPREA';
          amount_ars: number;
          amount_usd?: number | null;
          usd_rate?: number | null;
          note?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<{
          movement_date: string;
          movement_type: 'USD_PURCHASE' | 'INV_EMPRESA' | 'INV_CYPREA';
          amount_ars: number;
          amount_usd: number | null;
          usd_rate: number | null;
          note: string | null;
          updated_at: string;
        }>;
      };
      economia_settings: {
        Row: {
          user_id: string;
          usd_reference: number;
          caja_efectivo: number;
          caja_mercadopago: number;
          caja_santander_catalina: number;
          caja_santander_julian: number;
          caja_bbva: number;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          usd_reference?: number;
          caja_efectivo?: number;
          caja_mercadopago?: number;
          caja_santander_catalina?: number;
          caja_santander_julian?: number;
          caja_bbva?: number;
          updated_at?: string;
        };
        Update: Partial<{
          usd_reference: number;
          caja_efectivo: number;
          caja_mercadopago: number;
          caja_santander_catalina: number;
          caja_santander_julian: number;
          caja_bbva: number;
          updated_at: string;
        }>;
      };
      economia_gastos_mensuales: {
        Row: {
          user_id: string;
          months: Record<string, unknown>;
          legacy_fixed_scalar: number;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          months?: Record<string, unknown>;
          legacy_fixed_scalar?: number;
          updated_at?: string;
        };
        Update: Partial<{
          months: Record<string, unknown>;
          legacy_fixed_scalar: number;
          updated_at: string;
        }>;
      };
      mockup_solicitudes: {
        Row: {
          id: string;
          nombre_muestra: string | null;
          nombre_slug: string;
          whatsapp: string | null;
          /**
           * App actual: 'cuero' | 'madera' | 'ambos'. La migración web añade
           * 'ceramica' | 'alimentos' | 'otros' al CHECK constraint.
           */
          material: 'cuero' | 'madera' | 'ambos' | 'ceramica' | 'alimentos' | 'otros';
          omitir_analisis: boolean;
          preparado_con_simplificar_ia: boolean;
          estado: 'procesando' | 'pendiente_aprobacion' | 'completado' | 'error';
          /** Web Alcohn (ver migración 001_web_alcohn_integration.sql). */
          cliente_id?: string | null;
          orden_id?: string | null;
          origen?: 'app' | 'web';
          email?: string | null;
          checkout_iniciado_at?: string | null;
          checkout_completado_at?: string | null;
          carrito_json?: Record<string, unknown> | null;
          metadata_web?: Record<string, unknown>;
          web_session_id?: string | null;
          archivo_base_url: string | null;
          archivo_base_path: string | null;
          validacion: Record<string, unknown> | null;
          imagen_optimizada_url: string | null;
          imagen_optimizada_path: string | null;
          mockup_cuero_url: string | null;
          mockup_cuero_path: string | null;
          mockup_madera_url: string | null;
          mockup_madera_path: string | null;
          intentos_optimizacion: number;
          logo_trazo_ancho_px: number | null;
          logo_trazo_alto_px: number | null;
          logo_trazo_ratio_w_h: number | null;
          logo_trazo_ratio_label: string | null;
          logo_trazo_bbox_fallback: boolean | null;
          medidas_cotizacion_json: Record<string, unknown>[] | null;
          mensaje_error: string | null;
          creado_por: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          nombre_muestra?: string | null;
          nombre_slug: string;
          whatsapp?: string | null;
          material: 'cuero' | 'madera' | 'ambos' | 'ceramica' | 'alimentos' | 'otros';
          omitir_analisis?: boolean;
          preparado_con_simplificar_ia?: boolean;
          estado?: 'procesando' | 'pendiente_aprobacion' | 'completado' | 'error';
          archivo_base_url?: string | null;
          archivo_base_path?: string | null;
          validacion?: Record<string, unknown> | null;
          imagen_optimizada_url?: string | null;
          imagen_optimizada_path?: string | null;
          mockup_cuero_url?: string | null;
          mockup_cuero_path?: string | null;
          mockup_madera_url?: string | null;
          mockup_madera_path?: string | null;
          intentos_optimizacion?: number;
          logo_trazo_ancho_px?: number | null;
          logo_trazo_alto_px?: number | null;
          logo_trazo_ratio_w_h?: number | null;
          logo_trazo_ratio_label?: string | null;
          logo_trazo_bbox_fallback?: boolean | null;
          medidas_cotizacion_json?: Record<string, unknown>[] | null;
          mensaje_error?: string | null;
          creado_por?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<{
          nombre_muestra: string | null;
          nombre_slug: string;
          whatsapp: string | null;
          material: 'cuero' | 'madera' | 'ambos' | 'ceramica' | 'alimentos' | 'otros';
          omitir_analisis: boolean;
          preparado_con_simplificar_ia: boolean;
          estado: 'procesando' | 'pendiente_aprobacion' | 'completado' | 'error';
          archivo_base_url: string | null;
          archivo_base_path: string | null;
          validacion: Record<string, unknown> | null;
          imagen_optimizada_url: string | null;
          imagen_optimizada_path: string | null;
          mockup_cuero_url: string | null;
          mockup_cuero_path: string | null;
          mockup_madera_url: string | null;
          mockup_madera_path: string | null;
          intentos_optimizacion: number;
          logo_trazo_ancho_px: number | null;
          logo_trazo_alto_px: number | null;
          logo_trazo_ratio_w_h: number | null;
          logo_trazo_ratio_label: string | null;
          logo_trazo_bbox_fallback: boolean | null;
          medidas_cotizacion_json: Record<string, unknown>[] | null;
          mensaje_error: string | null;
          creado_por: string | null;
          updated_at: string;
        }>;
      };
      precios_config: {
        Row: {
          user_id: string;
          nota_presupuesto: string | null;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          nota_presupuesto?: string | null;
          updated_at?: string;
        };
        Update: Partial<{
          nota_presupuesto: string | null;
          updated_at: string;
        }>;
      };
      precios_sello_grupo: {
        Row: {
          user_id: string;
          codigo: string;
          titulo: string;
          medidas_resumen: string | null;
          precio_transferencia: number;
          orden: number;
        };
        Insert: {
          user_id: string;
          codigo: string;
          titulo: string;
          medidas_resumen?: string | null;
          precio_transferencia?: number;
          orden?: number;
        };
        Update: Partial<{
          titulo: string;
          medidas_resumen: string | null;
          precio_transferencia: number;
          orden: number;
        }>;
      };
      precios_sello_medida_grupo: {
        Row: {
          user_id: string;
          ancho: number;
          largo: number;
          grupo_codigo: string;
        };
        Insert: {
          user_id: string;
          ancho: number;
          largo: number;
          grupo_codigo: string;
        };
        Update: Partial<{
          grupo_codigo: string;
        }>;
      };
      precios_sello_medida_fija: {
        Row: {
          user_id: string;
          ancho: number;
          largo: number;
          etiqueta: string | null;
          precio_transferencia: number;
        };
        Insert: {
          user_id: string;
          ancho: number;
          largo: number;
          etiqueta?: string | null;
          precio_transferencia: number;
        };
        Update: Partial<{
          etiqueta: string | null;
          precio_transferencia: number;
        }>;
      };
      precios_accesorio: {
        Row: {
          user_id: string;
          codigo: string;
          etiqueta: string;
          precio_transferencia: number;
        };
        Insert: {
          user_id: string;
          codigo: string;
          etiqueta: string;
          precio_transferencia?: number;
        };
        Update: Partial<{
          etiqueta: string;
          precio_transferencia: number;
        }>;
      };
      precios_abecedario: {
        Row: {
          id: string;
          user_id: string;
          categoria: string;
          detalle: string;
          precio_transferencia: number;
          orden: number;
        };
        Insert: {
          id?: string;
          user_id: string;
          categoria: string;
          detalle: string;
          precio_transferencia?: number;
          orden?: number;
        };
        Update: Partial<{
          categoria: string;
          detalle: string;
          precio_transferencia: number;
          orden: number;
        }>;
      };
      precios_sello_redondo: {
        Row: {
          id: string;
          user_id: string;
          rango: string;
          precio_simple: number;
          precio_intermedio: number;
          precio_complejo: number;
          orden: number;
        };
        Insert: {
          id?: string;
          user_id: string;
          rango: string;
          precio_simple?: number;
          precio_intermedio?: number;
          precio_complejo?: number;
          orden?: number;
        };
        Update: Partial<{
          rango: string;
          precio_simple: number;
          precio_intermedio: number;
          precio_complejo: number;
          orden: number;
        }>;
      };
      comercial_exclusiones: {
        Row: {
          id: string;
          entity_type: 'cliente' | 'mockup' | 'orden';
          entity_id: string;
          motivo: string | null;
          excluido_por: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          entity_type: 'cliente' | 'mockup' | 'orden';
          entity_id: string;
          motivo?: string | null;
          excluido_por?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['comercial_exclusiones']['Insert']>;
      };
      envios_andreani_links: {
        Row: {
          id: string;
          url: string;
          estado: 'disponible' | 'asignado' | 'descartado';
          orden_id: string | null;
          creado_en: string;
          asignado_en: string | null;
          nota: string | null;
          /** Revisión de links (andreani-worker check-links). */
          revisado_en: string | null;
          usado_en: string | null;
          pedido_andreani_id: string | null;
          destinatario: string | null;
          tracking: string | null;
        };
        Insert: {
          id?: string;
          url: string;
          estado?: 'disponible' | 'asignado' | 'descartado';
          orden_id?: string | null;
          creado_en?: string;
          asignado_en?: string | null;
          nota?: string | null;
          revisado_en?: string | null;
          usado_en?: string | null;
          pedido_andreani_id?: string | null;
          destinatario?: string | null;
          tracking?: string | null;
        };
        Update: Partial<Database['public']['Tables']['envios_andreani_links']['Insert']>;
      };
      envios_andreani_etiquetas: {
        Row: {
          id: string;
          tracking: string;
          nro_operacion: string | null;
          destinatario: string | null;
          destino: string | null;
          fecha_portal: string | null;
          estado_portal: string | null;
          orden_id: string | null;
          estado: 'asignada' | 'huerfano' | 'erronea';
          pdf_path: string | null;
          nota: string | null;
          creado_en: string;
          asignado_en: string | null;
        };
        Insert: {
          id?: string;
          tracking: string;
          nro_operacion?: string | null;
          destinatario?: string | null;
          destino?: string | null;
          fecha_portal?: string | null;
          estado_portal?: string | null;
          orden_id?: string | null;
          estado?: 'asignada' | 'huerfano' | 'erronea';
          pdf_path?: string | null;
          nota?: string | null;
          creado_en?: string;
          asignado_en?: string | null;
        };
        Update: Partial<Database['public']['Tables']['envios_andreani_etiquetas']['Insert']>;
      };
      web_analytics_events: {
        Row: {
          id: string;
          created_at: string | null;
          /** Esquema web actual (tienda Alcohn). */
          event_name: string | null;
          page_path: string | null;
          page_url: string | null;
          referrer: string | null;
          utm_source: string | null;
          utm_medium: string | null;
          utm_campaign: string | null;
          utm_content: string | null;
          utm_term: string | null;
          visitor_id: string | null;
          session_id: string | null;
          anonymous_id: string | null;
          ip: string | null;
          user_agent: string | null;
          metadata: Record<string, unknown> | null;
          /** Alias legacy (docs antiguos). */
          event_type?: string | null;
          page_title?: string | null;
        };
        Insert: {
          id?: string;
          created_at?: string | null;
          event_name?: string | null;
          page_path?: string | null;
          page_url?: string | null;
          referrer?: string | null;
          utm_source?: string | null;
          utm_medium?: string | null;
          utm_campaign?: string | null;
          utm_content?: string | null;
          utm_term?: string | null;
          visitor_id?: string | null;
          session_id?: string | null;
          anonymous_id?: string | null;
          ip?: string | null;
          user_agent?: string | null;
          metadata?: Record<string, unknown> | null;
          event_type?: string | null;
          page_title?: string | null;
        };
        Update: Partial<Database['public']['Tables']['web_analytics_events']['Insert']>;
      };
      sello_rehacer_eventos: {
        Row: {
          id: string;
          sello_id: string;
          orden_id: string;
          motivo: string;
          descripcion: string | null;
          fabricacion_estado_previo: string | null;
          venta_estado_previo: string | null;
          foto_sello_previo: string | null;
          envio_estado_previo: string | null;
          envio_seguimiento_previo: string | null;
          envio_empresa_previo: string | null;
          envio_fecha_previo: string | null;
          cobro_adicional_monto: number | null;
          cobro_adicional_concepto: string | null;
          cobro_adicional_cobrado: boolean;
          archivo_base_snapshot: string | null;
          archivo_vector_snapshot: string | null;
          archivo_base_mejorado_snapshot: string | null;
          ancho_real_previo: string | null;
          largo_real_previo: string | null;
          ancho_fabricacion_mm_previo: number | null;
          largo_fabricacion_mm_previo: number | null;
          programa_id_previo: string | null;
          sello_nuevo_id?: string | null;
          orden_garantia_id?: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          sello_id: string;
          orden_id: string;
          motivo: string;
          descripcion?: string | null;
          fabricacion_estado_previo?: string | null;
          venta_estado_previo?: string | null;
          foto_sello_previo?: string | null;
          envio_estado_previo?: string | null;
          envio_seguimiento_previo?: string | null;
          envio_empresa_previo?: string | null;
          envio_fecha_previo?: string | null;
          cobro_adicional_monto?: number | null;
          cobro_adicional_concepto?: string | null;
          cobro_adicional_cobrado?: boolean;
          archivo_base_snapshot?: string | null;
          archivo_vector_snapshot?: string | null;
          archivo_base_mejorado_snapshot?: string | null;
          ancho_real_previo?: string | null;
          largo_real_previo?: string | null;
          ancho_fabricacion_mm_previo?: number | null;
          largo_fabricacion_mm_previo?: number | null;
          programa_id_previo?: string | null;
          sello_nuevo_id?: string | null;
          orden_garantia_id?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['sello_rehacer_eventos']['Insert']>;
      };
      usuario_area: {
        Row: {
          user_id: string;
          area: 'produccion' | 'logistica' | 'ventas';
          created_at: string;
        };
        Insert: {
          user_id: string;
          area: 'produccion' | 'logistica' | 'ventas';
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['usuario_area']['Insert']>;
      };
      notificaciones: {
        Row: {
          id: string;
          tipo: string;
          area: 'produccion' | 'logistica' | 'ventas' | null;
          autor_id: string | null;
          autor_nombre: string | null;
          titulo: string;
          cuerpo: string | null;
          entidad_tipo: string | null;
          entidad_id: string | null;
          link_path: string | null;
          severidad: 'info' | 'warning' | 'urgent';
          dedup_key: string | null;
          metadata: Record<string, unknown>;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['notificaciones']['Row'], 'id' | 'created_at'> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['notificaciones']['Insert']>;
      };
      notificacion_destinatarios: {
        Row: {
          id: string;
          notificacion_id: string;
          user_id: string;
          leida_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          notificacion_id: string;
          user_id: string;
          leida_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['notificacion_destinatarios']['Insert']>;
      };
    };
  };
}

