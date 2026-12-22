// Paso de la cámara de la CNC por el VPS (pm2: camara-relay). Sin dependencias.
//
// app → https://webhook.alcohncnc.com/camara/ → este relay → túnel de la PC del taller
// (SOCKS 11081) → vivo.py en esa PC (127.0.0.1:8795).
//
// - Solo deja pasar usuarios de la app con la cuenta APROBADA.
// - Mientras alguien mira mantiene UNA conexión con la PC, por la que llegan los
//   segmentos de corrido (por el túnel cada pedido nuevo tarda ~2 s). Los guarda en
//   memoria y arma la lista: si miran varios, por el túnel baja una sola vez.

import http from 'node:http';
import net from 'node:net';
import { createHash } from 'node:crypto';

const PORT = Number(process.env.RELAY_PORT || 8791);
// 0 = sin túnel (para probar en la misma PC).
const SOCKS_PORT = Number(process.env.RELAY_SOCKS_PORT ?? 11081);
const CAM_PORT = Number(process.env.RELAY_CAM_PORT || 8795);
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const CUENTA_DE_PRUEBA = 'fbtest@alcohn.app';
const PATH_RE = /^\/camara\/(?:index\.m3u8|(s\d+_\d+\.ts))$/;
const AUTH_OK_MS = 60_000;
const INACTIVO_MS = 20_000;
const ESPERA_INICIO_MS = 25_000;
const EN_LISTA = 10;
const EN_MEMORIA = 20;

if (!SUPABASE_URL || !ANON_KEY) {
  console.error('Faltan SUPABASE_URL / SUPABASE_ANON_KEY');
  process.exit(1);
}

// ---- usuario (mismo criterio que api/_knowledge/auth.js) ----
const sesiones = new Map();

async function consultarUsuario(token) {
  const opts = {
    headers: { Authorization: `Bearer ${token}`, apikey: ANON_KEY },
    signal: AbortSignal.timeout(8000),
  };
  const u = await fetch(`${SUPABASE_URL}/auth/v1/user`, opts);
  if (u.status >= 500) throw new Error('supabase');
  if (!u.ok) return 401;
  const user = await u.json();
  if (!user?.id || String(user.email || '').toLowerCase() === CUENTA_DE_PRUEBA) return 403;
  const s = await fetch(
    `${SUPABASE_URL}/rest/v1/solicitudes_registro?user_id=eq.${encodeURIComponent(user.id)}&select=estado&limit=1`,
    opts
  );
  if (s.status >= 500) throw new Error('supabase');
  if (!s.ok) return 403;
  const rows = await s.json();
  return rows?.[0]?.estado === 'APROBADO' ? 200 : 403;
}

async function autorizar(req) {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '')?.[1];
  if (!token) return 401;
  const key = createHash('sha256').update(token).digest('hex');
  const previa = sesiones.get(key);
  if (previa && previa.hasta > Date.now()) return previa.estado;
  const estado = consultarUsuario(token);
  sesiones.set(key, { estado, hasta: Date.now() + AUTH_OK_MS });
  try {
    const codigo = await estado;
    if (codigo !== 200) sesiones.delete(key);
    return codigo;
  } catch (err) {
    sesiones.delete(key);
    throw err;
  }
}

// ---- conexión a la PC del taller por el SOCKS del túnel ----
function conectar() {
  return new Promise((resolve, reject) => {
    const directo = SOCKS_PORT === 0;
    const sock = net.connect({ host: '127.0.0.1', port: directo ? CAM_PORT : SOCKS_PORT });
    const fallar = (msg) => {
      sock.destroy();
      reject(new Error(msg));
    };
    sock.setTimeout(25_000, () => fallar('timeout'));
    sock.once('error', () => fallar('tunel'));
    sock.once('connect', () => {
      if (directo) return resolve(sock);
      let buf = Buffer.alloc(0);
      let saludo = false;
      const onData = (d) => {
        buf = Buffer.concat([buf, d]);
        if (!saludo) {
          if (buf.length < 2) return;
          if (buf[0] !== 5 || buf[1] !== 0) return fallar('socks');
          saludo = true;
          buf = buf.subarray(2);
          // CONNECT 127.0.0.1:CAM_PORT, visto desde la PC del taller
          sock.write(Buffer.from([5, 1, 0, 1, 127, 0, 0, 1, CAM_PORT >> 8, CAM_PORT & 255]));
        }
        if (buf.length < 5) return;
        if (buf[1] !== 0) return fallar('servicio');
        const largo = buf[3] === 1 ? 10 : buf[3] === 4 ? 22 : 7 + buf[4];
        if (buf.length < largo) return;
        sock.off('data', onData);
        sock.pause();
        if (buf.length > largo) sock.unshift(buf.subarray(largo));
        resolve(sock);
      };
      sock.on('data', onData);
      sock.write(Buffer.from([5, 1, 0]));
    });
  });
}

// ---- video: una sola conexión, segmentos en memoria ----
let segmentos = []; // { nombre, sesion, n, seq, salto, dur, datos }
let seq = 0;
let saltosViejos = 0;
let flujo = null;
let ultimoPedido = 0;
let ultimoIntento = 0;
let pcResponde = false;

function vaciar() {
  saltosViejos += segmentos.filter((s) => s.salto).length;
  segmentos = [];
}

/** Duración real del segmento: primer y último PTS de video del MPEG-TS. */
function duracion(ts) {
  let min = Infinity;
  let max = -Infinity;
  let cuadros = 0;
  for (let i = 0; i + 188 <= ts.length; i += 188) {
    if (ts[i] !== 0x47 || !(ts[i + 1] & 0x40) || !(ts[i + 3] & 0x10)) continue;
    const p = i + 4 + (ts[i + 3] & 0x20 ? 1 + ts[i + 4] : 0);
    if (p + 14 > i + 188) continue;
    if (ts[p] || ts[p + 1] || ts[p + 2] !== 1 || (ts[p + 3] & 0xf0) !== 0xe0 || !(ts[p + 7] & 0x80)) continue;
    const pts =
      ((ts[p + 9] >> 1) & 7) * 2 ** 30 +
      (ts[p + 10] << 22) + ((ts[p + 11] >> 1) << 15) + (ts[p + 12] << 7) + (ts[p + 13] >> 1);
    min = Math.min(min, pts);
    max = Math.max(max, pts);
    cuadros++;
  }
  if (cuadros < 2) return 1;
  return ((max - min) / 90_000) * (cuadros / (cuadros - 1));
}

function agregar(nombre, datos) {
  const [, sesion, n] = /^s(\d+)_(\d+)\.ts$/.exec(nombre);
  if (segmentos.some((s) => s.nombre === nombre)) return;
  const previo = segmentos.at(-1);
  // La cámara se reconectó o se perdió un segmento: el reproductor tiene que saberlo.
  const salto = previo ? previo.sesion !== sesion || Number(n) !== previo.n + 1 : seq > 0;
  segmentos.push({ nombre, sesion, n: Number(n), seq: seq++, salto, dur: duracion(datos), datos });
  while (segmentos.length > EN_MEMORIA) if (segmentos.shift().salto) saltosViejos++;
}

async function abrirFlujo() {
  pcResponde = false;
  const sock = await conectar();
  const nada = () => Date.now() - ultimoPedido > INACTIVO_MS;
  await new Promise((resolve, reject) => {
    const r = http.request({ path: '/camara/flujo', headers: { Host: 'camara' }, createConnection: () => sock }, (res) => {
      if (res.statusCode !== 200) return reject(new Error(`servicio ${res.statusCode}`));
      pcResponde = true;
      let buf = Buffer.alloc(0);
      let falta = null;
      res.on('data', (d) => {
        buf = Buffer.concat([buf, d]);
        for (;;) {
          if (!falta) {
            const fin = buf.indexOf(10);
            if (fin < 0) {
              if (buf.length > 100) sock.destroy();
              return;
            }
            const m = /^(s\d+_\d+\.ts) (\d{1,7})$/.exec(buf.subarray(0, fin).toString('latin1'));
            if (!m) return sock.destroy();
            falta = { nombre: m[1], largo: Number(m[2]) };
            buf = buf.subarray(fin + 1);
          }
          if (buf.length < falta.largo) return;
          agregar(falta.nombre, Buffer.from(buf.subarray(0, falta.largo)));
          buf = buf.subarray(falta.largo);
          falta = null;
        }
      });
      res.on('error', reject);
      res.on('close', resolve);
    });
    const reloj = setInterval(() => nada() && sock.destroy(), 2000);
    sock.on('close', () => clearInterval(reloj));
    // Tras el saludo SOCKS el socket quedó en pausa.
    r.on('socket', (s) => s.resume());
    r.on('error', reject);
    r.end();
  }).catch((err) => {
    if (!nada()) throw err;
  });
  if (nada()) vaciar();
}

function mirar() {
  ultimoPedido = Date.now();
  if (flujo || Date.now() - ultimoIntento < 2000) return;
  ultimoIntento = Date.now();
  flujo = abrirFlujo()
    .catch((err) => console.warn(`[camara] ${new Date().toISOString()} ${err.message}`))
    .finally(() => {
      flujo = null;
    });
}

async function lista() {
  const limite = Date.now() + ESPERA_INICIO_MS;
  mirar();
  // Dos segmentos para arrancar sin cortes.
  while (segmentos.length < 2) {
    if (Date.now() > limite || !flujo) return null;
    await new Promise((r) => setTimeout(r, 100));
  }
  const visibles = segmentos.slice(-EN_LISTA);
  const fuera = segmentos.slice(0, -EN_LISTA).filter((s) => s.salto).length;
  return [
    '#EXTM3U',
    '#EXT-X-VERSION:6',
    `#EXT-X-TARGETDURATION:${Math.max(1, ...visibles.map((s) => Math.round(s.dur)))}`,
    `#EXT-X-MEDIA-SEQUENCE:${visibles[0].seq}`,
    `#EXT-X-DISCONTINUITY-SEQUENCE:${saltosViejos + fuera}`,
    '#EXT-X-INDEPENDENT-SEGMENTS',
    ...visibles.flatMap((s) => [
      ...(s.salto ? ['#EXT-X-DISCONTINUITY'] : []),
      `#EXTINF:${s.dur.toFixed(3)},`,
      s.nombre,
    ]),
    '',
  ].join('\n');
}

http
  .createServer(async (req, res) => {
    const enviar = (status, body, type = 'text/plain; charset=utf-8') => {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        // El permiso va en el token, no en cookies: el origen no da acceso a nada.
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization',
        'Access-Control-Max-Age': '86400',
      });
      res.end(body);
    };
    try {
      const path = (req.url || '').split('?')[0];
      if (req.method === 'OPTIONS') return enviar(204);
      const ruta = PATH_RE.exec(path);
      if (req.method !== 'GET' || !ruta) return enviar(404, 'no existe');
      const permiso = await autorizar(req);
      if (permiso !== 200) return enviar(permiso, 'No autorizado');
      if (ruta[1]) {
        mirar();
        const s = segmentos.find((x) => x.nombre === ruta[1]);
        return s ? enviar(200, s.datos, 'video/mp2t') : enviar(404, 'no existe');
      }
      const m3u8 = await lista();
      if (!m3u8) {
        return pcResponde ? enviar(503, 'La cámara no responde') : enviar(502, 'No se pudo llegar a la PC del taller');
      }
      enviar(200, m3u8, 'application/vnd.apple.mpegurl');
    } catch (err) {
      console.warn(`[camara] ${new Date().toISOString()} ${err.message}`);
      enviar(500, 'No se pudo validar el usuario');
    }
  })
  .listen(PORT, '127.0.0.1', () => console.log(`[camara] escuchando en 127.0.0.1:${PORT}`));
