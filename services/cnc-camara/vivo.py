"""Cámara de la CNC en vivo para la app (corre en la PC del taller).

Lee la cámara (RTSP, H.265), la convierte a H.264 en segmentos de 1 s y los manda
de corrido por http://127.0.0.1:8795/camara/flujo. Es una sola conexión larga a
propósito: por el túnel de la oficina cada pedido nuevo tarda ~2 s. Solo escucha en
esta PC: del otro lado del túnel está relay/index.js, que controla el usuario.

Convierte solo mientras el relay está conectado (o sea, mientras alguien mira) y se
apaga INACTIVO_S segundos después.

Uso: vivo.py    (config en camara.env; opcionales VIVO_PUERTO, VIVO_KBPS, VIVO_ALTO)
"""
import logging
import logging.handlers
import os
import re
import shutil
import socket
import subprocess
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import av

AQUI = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(AQUI, 'camara.env'), encoding='utf-8') as _f:
    cfg = dict(l.strip().split('=', 1) for l in _f if '=' in l and not l.startswith('#'))

PUERTO = int(cfg.get('VIVO_PUERTO', '8795'))
KBPS = int(cfg.get('VIVO_KBPS', '800'))
ALTO = int(cfg.get('VIVO_ALTO', '720'))
INACTIVO_S = 30
RELOJ = Fraction(1, 90000)
SEGMENTO = re.compile(r'^s\d+_\d+\.ts$')

log = logging.getLogger('vivo')
log.setLevel(logging.INFO)
_h = logging.handlers.RotatingFileHandler(os.path.join(AQUI, 'vivo.log'), maxBytes=1_000_000, backupCount=1, encoding='utf-8')
_h.setFormatter(logging.Formatter('%(asctime)s %(message)s'))
log.addHandler(_h)


def abierto(ip, puerto=554, t=1.0):
    try:
        socket.create_connection((ip, puerto), t).close()
        return True
    except OSError:
        return False


def buscar_por_mac():
    """La cámara cambia de IP por DHCP: la ubica por MAC en la misma red."""
    mac = cfg.get('CAM_MAC', '').lower().replace(':', '-')
    if not mac:
        return None
    base = cfg['CAM_IP'].rsplit('.', 1)[0]
    ips = [f'{base}.{i}' for i in range(1, 255)]
    with ThreadPoolExecutor(64) as ex:
        vivas = [ip for ip, ok in zip(ips, ex.map(abierto, ips)) if ok]
    arp = subprocess.run(['arp', '-a'], capture_output=True, text=True, errors='replace',
                         creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0)).stdout.lower()
    for ip in vivas:
        m = re.search(re.escape(ip) + r'\s+([0-9a-f-]{17})', arp)
        if m and m.group(1) == mac:
            return ip
    return None


class Transmision:
    def __init__(self):
        self.lock = threading.Lock()
        self.hilo = None
        self.ultimo_pedido = 0.0
        self.error = None
        self.dir = tempfile.mkdtemp(prefix='cnc-vivo-')

    def pedir(self):
        with self.lock:
            self.ultimo_pedido = time.monotonic()
            if self.hilo is None or not self.hilo.is_alive():
                self.error = None
                self.limpiar()
                self.hilo = threading.Thread(target=self.correr, daemon=True)
                self.hilo.start()

    def alguien_mira(self):
        return time.monotonic() - self.ultimo_pedido < INACTIVO_S

    def limpiar(self):
        for n in os.listdir(self.dir):
            try:
                os.remove(os.path.join(self.dir, n))
            except OSError:
                pass

    def correr(self):
        log.info('alguien mira: arranca')
        while True:
            try:
                self.convertir()
            except Exception as e:  # la cámara corta cada tanto: se reintenta mientras miren
                # El mensaje de FFmpeg puede traer la URL con la clave: se registra solo el tipo.
                self.error = 'La cámara no responde'
                log.warning('corte de la cámara (%s)', type(e).__name__)
            with self.lock:
                if not self.alguien_mira():
                    self.hilo = None
                    self.limpiar()
                    log.info('nadie mira: se apaga')
                    return
            time.sleep(2)

    def convertir(self):
        if not abierto(cfg['CAM_IP'], t=2):
            ip = buscar_por_mac()
            if not ip:
                raise ConnectionError('cámara no encontrada')
            log.info('cámara ubicada en %s', ip)
            cfg['CAM_IP'] = ip
        url = (f"rtsp://{cfg['CAM_IP']}:554/user={cfg['CAM_USER']}&password={cfg['CAM_PASS']}"
               '&channel=1&stream=0.sdp?real_stream')
        self.limpiar()
        sesion = int(time.time())
        with av.open(url, options={'rtsp_transport': 'tcp'}, timeout=(8, 8)) as entrada:
            video = entrada.streams.video[0]
            video.thread_type = 'AUTO'
            with av.open(os.path.join(self.dir, 'index.m3u8'), 'w', format='hls', options={
                'hls_time': '1', 'hls_list_size': '6',
                'hls_flags': 'delete_segments+independent_segments+temp_file',
                'hls_segment_filename': os.path.join(self.dir, f's{sesion}_%d.ts'),
            }) as salida:
                out = None
                inicio = time.monotonic()
                ult_pts = -1
                ult_clave = -10.0
                for cuadro in entrada.decode(video):
                    if not self.alguien_mira():
                        break
                    if out is None:
                        alto = min(ALTO, cuadro.height) // 2 * 2
                        ancho = round(cuadro.width * alto / cuadro.height / 2) * 2
                        out = salida.add_stream('libx264', rate=12)
                        out.width, out.height, out.pix_fmt = ancho, alto, 'yuv420p'
                        out.time_base = out.codec_context.time_base = RELOJ
                        out.options = {'preset': 'veryfast', 'tune': 'zerolatency', 'crf': '25',
                                       'maxrate': f'{KBPS}k', 'bufsize': f'{KBPS}k', 'profile': 'main'}
                    t = time.monotonic() - inicio
                    c = cuadro.reformat(out.width, out.height, 'yuv420p')
                    # Reloj propio: las marcas de tiempo de la cámara saltan.
                    ult_pts = max(int(t * 90000), ult_pts + 1)
                    c.pts, c.time_base = ult_pts, RELOJ
                    if t - ult_clave >= 1:
                        c.pict_type = av.video.frame.PictureType.I
                        ult_clave = t
                    else:
                        c.pict_type = av.video.frame.PictureType.NONE
                    salida.mux(out.encode(c))
                    self.error = None
                if out is not None:
                    salida.mux(out.encode())


tx = Transmision()


class Pedido(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 30

    def responder(self, codigo, cuerpo, tipo='text/plain; charset=utf-8'):
        self.send_response(codigo)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_GET(self):
        if self.path != '/camara/flujo':
            return self.responder(404, b'no existe')
        self.send_response(200)
        self.send_header('Content-Type', 'application/octet-stream')
        self.send_header('Connection', 'close')
        self.end_headers()
        self.close_connection = True
        enviados = set()
        try:
            while True:
                tx.pedir()
                for nombre in self.nuevos(enviados):
                    try:
                        with open(os.path.join(tx.dir, nombre), 'rb') as f:
                            datos = f.read()
                    except OSError:
                        continue  # ya se borró: el relay marca el salto
                    # Cada segmento: "nombre largo\n" + los bytes.
                    self.wfile.write(f'{nombre} {len(datos)}\n'.encode() + datos)
                time.sleep(0.1)
        except OSError:
            pass  # el relay cortó: nadie mira

    @staticmethod
    def nuevos(enviados):
        try:
            with open(os.path.join(tx.dir, 'index.m3u8'), encoding='utf-8') as f:
                lista = [n for n in map(str.strip, f) if SEGMENTO.match(n)]
        except OSError:
            return []
        faltan = [n for n in lista if n not in enviados]
        enviados.clear()
        enviados.update(lista)
        return faltan

    def log_message(self, *_):
        pass


class Servidor(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False  # en Windows permitiría dos copias en el mismo puerto


if __name__ == '__main__':
    try:
        srv = Servidor(('127.0.0.1', PUERTO), Pedido)
        log.info('escuchando en 127.0.0.1:%s', PUERTO)
        srv.serve_forever()
    finally:
        shutil.rmtree(tx.dir, ignore_errors=True)
