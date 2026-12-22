import { useCallback, useEffect, useRef, useState } from 'react';
import type Hls from 'hls.js';
import { Loader2, Maximize, RefreshCw, VideoOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase/client';

const CAMARA_URL = (
  (import.meta.env.VITE_CAMARA_URL as string | undefined) || 'https://webhook.alcohncnc.com/camara'
).replace(/\/$/, '');
const REINTENTO_MS = 5000;

type Estado = 'conectando' | 'en-vivo' | 'error';

function mensajeDeError(codigo?: number): string {
  if (codigo === 401 || codigo === 403) return 'Tu cuenta no tiene acceso a la cámara. Probá cerrar sesión y volver a entrar.';
  if (codigo === 502) return 'No se puede llegar a la PC del taller. Fijate que esté prendida y con internet.';
  if (codigo === 503) return 'La cámara no responde. Fijate que esté enchufada y conectada al WiFi.';
  return 'Se cortó la conexión con la cámara.';
}

/** Video en vivo de la cámara de la CNC. Se corta solo al salir o al cambiar de pestaña. */
export function CamaraEnVivo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const marcoRef = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<Estado>('conectando');
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);
  const [visible, setVisible] = useState(() => !document.hidden);

  useEffect(() => {
    const onChange = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelado = false;
    let hls: Hls | null = null;
    let reintento: ReturnType<typeof setTimeout> | undefined;

    const fallar = (texto: string, reintentar: boolean) => {
      if (cancelado) return;
      setError(texto);
      setEstado('error');
      hls?.destroy();
      hls = null;
      if (reintentar) reintento = setTimeout(() => setIntento((n) => n + 1), REINTENTO_MS);
    };

    const iniciar = async () => {
      setEstado('conectando');
      const { default: HlsLib } = await import('hls.js');
      const video = videoRef.current;
      if (cancelado || !video) return;
      if (!HlsLib.isSupported()) {
        fallar('Este navegador no puede mostrar el video. Actualizalo o probá con Chrome.', false);
        return;
      }
      hls = new HlsLib({
        liveSyncDurationCount: 4, // por el túnel hay pausas de hasta ~3 s
        liveMaxLatencyDurationCount: 8,
        maxLiveSyncPlaybackRate: 1.2,
        backBufferLength: 10,
        // La primera respuesta espera a que la cámara arranque.
        manifestLoadingTimeOut: 35_000,
        manifestLoadingMaxRetry: 0,
        // Se pide en cada descarga: Supabase renueva el token mientras se mira.
        xhrSetup: async (xhr, url) => {
          const { data } = await supabase.auth.getSession();
          xhr.open('GET', url, true);
          xhr.setRequestHeader('Authorization', `Bearer ${data.session?.access_token ?? ''}`);
        },
      });
      hls.on(HlsLib.Events.ERROR, (_e, d) => {
        if (!d.fatal) return;
        const codigo = d.response?.code;
        fallar(mensajeDeError(codigo), codigo !== 401 && codigo !== 403);
      });
      hls.on(HlsLib.Events.MANIFEST_PARSED, () => void video.play().catch(() => undefined));
      hls.loadSource(`${CAMARA_URL}/index.m3u8`);
      hls.attachMedia(video);
    };

    iniciar().catch(() => fallar(mensajeDeError(), true));

    return () => {
      cancelado = true;
      clearTimeout(reintento);
      hls?.destroy();
    };
  }, [visible, intento]);

  const pantallaCompleta = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void marcoRef.current?.requestFullscreen?.();
  }, []);

  return (
    <div ref={marcoRef} className="relative aspect-video w-full overflow-hidden rounded-xl border bg-black">
      <video
        ref={videoRef}
        muted
        autoPlay
        playsInline
        onPlaying={() => setEstado('en-vivo')}
        aria-label="Cámara de la CNC en vivo"
        className="h-full w-full object-contain"
      />
      {estado === 'en-vivo' && (
        <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white">
          <span className="h-2 w-2 rounded-full bg-red-500" /> En vivo
        </span>
      )}
      {estado !== 'en-vivo' && (
        <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 p-6 text-center text-sm text-white">
          {estado === 'conectando' ? (
            <>
              <Loader2 className="h-6 w-6 animate-spin" />
              Conectando con la cámara…
            </>
          ) : (
            <>
              <VideoOff className="h-6 w-6" />
              <p className="max-w-sm">{error}</p>
              <Button variant="secondary" size="sm" onClick={() => setIntento((n) => n + 1)}>
                <RefreshCw className="mr-2 h-4 w-4" /> Reintentar
              </Button>
            </>
          )}
        </div>
      )}
      <Button
        variant="ghost"
        size="icon"
        onClick={pantallaCompleta}
        aria-label="Pantalla completa"
        title="Pantalla completa"
        className="absolute bottom-3 right-3 bg-black/60 text-white hover:bg-black/80 hover:text-white"
      >
        <Maximize className="h-4 w-4" />
      </Button>
    </div>
  );
}
