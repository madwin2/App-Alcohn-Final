import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils/cn';
import { ChromaKeyVideo } from '@/components/home/ChromaKeyVideo';

export interface DockUser {
  id: string;
  name: string;
  profile: string;
  /** Video con fondo verde para hover (chroma key). */
  barraVideo?: string | null;
}

const BASE_SIZE = 72;
const MAX_SCALE = 1.42;
/** Distancia (px) desde el centro del avatar donde el efecto decae a escala base. */
const MAGNIFY_RANGE = 130;

/** Curva suave tipo macOS dock (cos^12), inspirada en Cult UI Dock. */
function scaleFromDistance(distance: number): number {
  if (!Number.isFinite(distance)) return 1;
  const abs = Math.abs(distance);
  if (abs >= MAGNIFY_RANGE) return 1;
  const t = Math.cos((abs / MAGNIFY_RANGE) * (Math.PI / 2)) ** 12;
  return 1 + (MAX_SCALE - 1) * t;
}

interface HomeUserDockProps {
  users: DockUser[];
  /** Id del usuario logueado: su foto navega a /perfil. */
  currentUserId?: string | null;
  className?: string;
}

/** Barra de avatares con efecto dock estilo macOS (magnificación por proximidad al cursor). */
export function HomeUserDock({ users, currentUserId, className }: HomeUserDockProps) {
  const navigate = useNavigate();
  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const applyScales = useCallback(
    (mousePageX: number | null) => {
      users.forEach((u) => {
        const el = itemRefs.current.get(u.id);
        if (!el) return;
        if (mousePageX === null) {
          el.style.transform = 'scale(1)';
          el.style.zIndex = '';
          return;
        }
        const rect = el.getBoundingClientRect();
        const centerPageX = rect.left + window.scrollX + rect.width / 2;
        const distance = mousePageX - centerPageX;
        const scale = scaleFromDistance(distance);
        el.style.transform = `scale(${scale})`;
        el.style.zIndex = scale > 1.05 ? String(Math.round(scale * 10)) : '';
      });
    },
    [users],
  );

  const handleMouseMove = (e: React.MouseEvent) => {
    applyScales(e.pageX);
  };

  const handleMouseLeave = () => {
    setHoveredId(null);
    itemRefs.current.forEach((el) => {
      el.style.transition = 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)';
    });
    applyScales(null);
    window.setTimeout(() => {
      itemRefs.current.forEach((el) => {
        el.style.transition = '';
      });
    }, 300);
  };

  if (users.length === 0) return null;

  return (
    <div className={cn('flex justify-center min-h-[120px] items-end overflow-visible max-md:min-h-0', className)}>
      <div
        className="flex items-end justify-center gap-3 px-8 py-2 max-md:gap-2 max-md:px-4 rounded-full border-2 border-white/15 bg-black/40 shadow-[0_0_40px_rgba(0,0,0,0.6)] backdrop-blur-sm overflow-visible"
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        {users.map((u) => {
          const isHovered = hoveredId === u.id;
          const hasVideo = Boolean(u.barraVideo);

          return (
            <div
              key={u.id}
              ref={(node) => {
                if (node) itemRefs.current.set(u.id, node);
                else itemRefs.current.delete(u.id);
              }}
              title={
                currentUserId && u.id === currentUserId
                  ? `${u.name} · Mi perfil`
                  : u.name
              }
              role={currentUserId && u.id === currentUserId ? 'link' : undefined}
              tabIndex={currentUserId && u.id === currentUserId ? 0 : undefined}
              style={{ width: BASE_SIZE, height: BASE_SIZE, clipPath: 'circle(50%)' }}
              className="relative shrink-0 max-md:!h-12 max-md:!w-12 origin-bottom overflow-hidden cursor-pointer bg-transparent will-change-transform"
              onClick={() => {
                if (currentUserId && u.id === currentUserId) {
                  navigate('/perfil');
                }
              }}
              onKeyDown={(e) => {
                if (
                  currentUserId &&
                  u.id === currentUserId &&
                  (e.key === 'Enter' || e.key === ' ')
                ) {
                  e.preventDefault();
                  navigate('/perfil');
                }
              }}
              onMouseEnter={() => {
                if (hasVideo) setHoveredId(u.id);
              }}
              onMouseLeave={() => {
                setHoveredId((prev) => (prev === u.id ? null : prev));
              }}
            >
              <img
                src={u.profile}
                alt={u.name}
                className={cn(
                  'absolute inset-0 block h-full w-full object-cover object-center select-none transition-opacity duration-150',
                  isHovered && hasVideo ? 'opacity-0' : 'opacity-100',
                )}
                draggable={false}
              />
              {hasVideo && u.barraVideo ? (
                <div
                  className={cn(
                    'absolute inset-0 transition-opacity duration-150',
                    isHovered ? 'opacity-100' : 'opacity-0 pointer-events-none',
                  )}
                >
                  <ChromaKeyVideo src={u.barraVideo} active={isHovered} />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
