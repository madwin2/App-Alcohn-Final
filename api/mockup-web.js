/**
 * Puente al generador de muestras de la web (repo «Alcohn Web»), que corre en
 * su servidor con las escenas, texturas y productos. El navegador de la app no
 * lo puede llamar directo (otro dominio, sin CORS), así que pasa por acá.
 *
 * POST JSON: { endpoint: 'generate' | 'product', body: {...} }
 *   generate → { logo, size: "40x30mm", material }
 *   product  → { logo, objeto, ladoMayorMm }
 * Respuesta: la de la web tal cual.
 *
 * Requiere sesión aprobada (Authorization: Bearer <token de Supabase>).
 * Base de la web: MOCKUP_WEB_URL (por defecto https://www.alcohnsellos.com).
 */
import { requireApprovedUser } from './_knowledge/auth.js';

export const config = {
  maxDuration: 60,
  api: { bodyParser: { sizeLimit: '4mb' } },
};

const ENDPOINTS = new Set(['generate', 'product']);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: { message: 'Method not allowed' } });
    return;
  }
  const auth = await requireApprovedUser(req);
  if (!auth.ok) {
    res.status(auth.status).json({ success: false, error: { message: auth.error } });
    return;
  }
  const endpoint = String(req.body?.endpoint || '');
  const body = req.body?.body;
  if (!ENDPOINTS.has(endpoint) || !body || typeof body !== 'object') {
    res.status(400).json({ success: false, error: { message: 'Pedido inválido' } });
    return;
  }
  const base = (process.env.MOCKUP_WEB_URL || 'https://www.alcohnsellos.com').replace(/\/$/, '');
  try {
    const upstream = await fetch(`${base}/api/mockups/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', 'application/json');
    res.end(text);
  } catch (e) {
    res.status(502).json({
      success: false,
      error: { message: e instanceof Error ? `No responde el generador de la web: ${e.message}` : 'No responde el generador de la web' },
    });
  }
}
