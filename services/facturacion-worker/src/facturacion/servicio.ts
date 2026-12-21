/**
 * Configuración y clientes del servicio de facturación (tanda diaria + emisión al aprobar).
 * Variables nuevas en .env (además de las de ARCA):
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY            → base de la app
 *   BOT_SUPABASE_URL, BOT_SUPABASE_SERVICE_ROLE_KEY    → base del bot (mensajes_wa y sus archivos)
 *   OPENAI_API_KEY, OPENAI_MODEL (default gpt-4o)       → lectura de comprobantes
 *   FACTURAR_DESDE (default 2027-01-02T00:00:00-03:00)  → solo ventas hechas desde esa fecha
 *   TANDA_HORA (default 21, hora Argentina)            → cuándo se arma la tanda diaria
 *   TANDA_MAX_VENTAS (solo pruebas)                     → tope de ventas por tanda
 *   ENVIAR_FACTURAS_WHATSAPP=true, BOT_WEBHOOK_TOKEN,   → mandar la factura por el bot (aviso factura_emitida)
 *   BOT_WEBHOOK_URL (default http://127.0.0.1:3000/webhook/pedido)
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import { loadConfig } from '../config.js';

export type ServicioConfig = {
  app: SupabaseClient;
  bot: SupabaseClient | null;
  openaiKey: string | null;
  openaiModel: string;
  facturarDesde: string;
  tandaHora: number;
  /** Solo para pruebas: máximo de ventas por tanda (0 = sin límite). */
  tandaMaxVentas: number;
  ambiente: 'homologacion' | 'produccion';
};

function requerida(nombre: string): string {
  const v = process.env[nombre]?.trim();
  if (!v) throw new Error(`Falta ${nombre} en services/facturacion-worker/.env`);
  return v;
}

export function cargarServicio(): ServicioConfig {
  const arca = loadConfig();
  // Node 20 (el del VPS) no trae WebSocket: Realtime usa el paquete `ws`.
  const opciones = { auth: { persistSession: false }, realtime: { transport: WebSocket as never } };
  const app = createClient(requerida('SUPABASE_URL'), requerida('SUPABASE_SERVICE_ROLE_KEY'), opciones);
  const botUrl = process.env.BOT_SUPABASE_URL?.trim();
  const botKey = process.env.BOT_SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bot = botUrl && botKey ? createClient(botUrl, botKey, opciones) : null;
  const hora = Number(process.env.TANDA_HORA ?? 21);
  return {
    app,
    bot,
    openaiKey: process.env.OPENAI_API_KEY?.trim() || null,
    openaiModel: process.env.OPENAI_MODEL?.trim() || 'gpt-4o',
    facturarDesde: process.env.FACTURAR_DESDE?.trim() || '2027-01-02T00:00:00-03:00',
    tandaHora: Number.isInteger(hora) && hora >= 0 && hora <= 23 ? hora : 21,
    tandaMaxVentas: Math.max(0, Number(process.env.TANDA_MAX_VENTAS ?? 0) || 0),
    ambiente: arca.env,
  };
}

export const log = (...a: unknown[]) => console.log(new Date().toISOString(), '[facturacion]', ...a);
