import { useSyncExternalStore } from 'react';

/** Mismo corte que `md` de Tailwind: debajo de 768 px la app usa la versión de celular. */
const MOBILE_QUERY = '(max-width: 767.98px)';

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(MOBILE_QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

/** true en pantallas de celular. Para cambios de estructura; para estilos alcanza con `max-md:`. */
export function useIsMobile(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}
