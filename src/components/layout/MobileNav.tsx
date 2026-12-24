import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Factory,
  Home,
  Image,
  Layers,
  LogOut,
  Menu,
  Package,
  Pin,
  Receipt,
  ShoppingCart,
  Sparkles,
  Tag,
  TrendingUp,
  Truck,
  User,
  Video,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { NotificationBell } from '@/components/notificaciones/NotificationBell';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/use-toast';
import { isFbTestUser } from '@/lib/auth/access';
import { useAuth } from '@/lib/hooks/useAuth';
import { useEquipoRol } from '@/lib/hooks/useEquipoRol';
import { useSidebarNotifications } from '@/lib/hooks/useSidebarNotifications';
import { cn } from '@/lib/utils/cn';
import { getUserProfileImage } from '@/lib/utils/userImages';

interface Destino {
  icon: LucideIcon;
  label: string;
  path: string;
  badge?: number;
}

function Contador({ valor }: { valor: number }) {
  if (valor <= 0) return null;
  return (
    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white">
      {valor > 99 ? '99+' : valor}
    </span>
  );
}

const claseTab =
  'flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium outline-none focus-visible:bg-accent/60 disabled:opacity-40';

/** Navegación de celular: barra inferior con lo más usado y «Más» con el resto de las pantallas. */
export function MobileNav() {
  const { user, signOut } = useAuth();
  const { toast } = useToast();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { pedidosBadge, comercialBadge, programasBadge, corchoBadge } = useSidebarNotifications();
  const { esMiembroActivo } = useEquipoRol();
  const [masAbierto, setMasAbierto] = useState(false);
  const [confirmarSalida, setConfirmarSalida] = useState(false);

  // Mismos permisos que la barra lateral de escritorio.
  const restringido = isFbTestUser(user);
  const verEconomia = !restringido && user?.email?.toLowerCase() === 'julian.475@hotmail.com';
  const nombre = user?.user_metadata?.nombre
    ? `${user.user_metadata.nombre} ${user.user_metadata.apellido || ''}`.trim()
    : 'Usuario Actual';
  const foto = getUserProfileImage(nombre);

  useEffect(() => {
    setMasAbierto(false);
  }, [pathname]);

  useEffect(() => {
    if (!masAbierto) setConfirmarSalida(false);
  }, [masAbierto]);

  const principales: Destino[] = [
    { icon: Home, label: 'Inicio', path: '/' },
    { icon: ShoppingCart, label: 'Pedidos', path: '/pedidos', badge: pedidosBadge },
    { icon: Factory, label: 'Producción', path: '/produccion' },
  ];
  const resto: Destino[] = [
    { icon: Truck, label: 'Envíos', path: '/envios' },
    { icon: Package, label: 'Stock', path: '/stock' },
    { icon: Calendar, label: 'Programas', path: '/programas', badge: programasBadge },
    { icon: Image, label: 'Mockups', path: '/mockups' },
    { icon: Layers, label: 'Vectorización', path: '/vectorizacion' },
    { icon: Video, label: 'Cámara', path: '/camara' },
    { icon: TrendingUp, label: 'Comercial', path: '/comercial', badge: comercialBadge },
    { icon: AlertTriangle, label: 'Errores', path: '/errores' },
    { icon: Tag, label: 'Precios', path: '/precios' },
    { icon: Sparkles, label: 'Innovación', path: '/innovacion' },
    ...(!restringido && esMiembroActivo
      ? [{ icon: Pin, label: 'Corcho', path: '/corcho', badge: corchoBadge }]
      : []),
    ...(verEconomia
      ? [
          { icon: Calendar, label: 'Economía', path: '/economia' },
          { icon: Wallet, label: 'Gastos', path: '/gastos' },
          { icon: Receipt, label: 'Facturas', path: '/facturas' },
        ]
      : []),
    { icon: BookOpen, label: 'Centro Alcohn', path: '/centro' },
  ];

  const estaActivo = (path: string) =>
    path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`);
  const activoEnResto = !principales.some((d) => estaActivo(d.path));
  const avisosEnResto = restringido ? 0 : resto.reduce((suma, d) => suma + (d.badge ?? 0), 0);

  const ir = (path: string) => {
    setMasAbierto(false);
    navigate(path);
  };

  const cerrarSesion = async () => {
    try {
      await signOut();
      toast({ title: 'Sesión cerrada', description: 'Has cerrado sesión correctamente' });
      navigate('/login');
    } catch {
      toast({ title: 'Error', description: 'No se pudo cerrar sesión', variant: 'destructive' });
    }
  };

  return (
    <>
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-white/10 bg-zinc-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
      >
        {principales.map(({ icon: Icon, label, path, badge = 0 }) => {
          const activo = estaActivo(path);
          return (
            <button
              key={path}
              type="button"
              disabled={restringido}
              aria-current={activo ? 'page' : undefined}
              onClick={() => ir(path)}
              className={cn(claseTab, activo ? 'text-white' : 'text-zinc-400')}
            >
              <span className="relative">
                <Icon className="h-[22px] w-[22px]" strokeWidth={activo ? 2.25 : 1.75} />
                <Contador valor={restringido ? 0 : badge} />
              </span>
              {label}
            </button>
          );
        })}
        {!restringido && <NotificationBell enBarra />}
        <button
          type="button"
          aria-expanded={masAbierto}
          aria-haspopup="dialog"
          onClick={() => setMasAbierto(true)}
          className={cn(claseTab, activoEnResto || masAbierto ? 'text-white' : 'text-zinc-400')}
        >
          <span className="relative">
            <Menu className="h-[22px] w-[22px]" strokeWidth={activoEnResto ? 2.25 : 1.75} />
            <Contador valor={avisosEnResto} />
          </span>
          Más
        </button>
      </nav>

      <Sheet open={masAbierto} onOpenChange={setMasAbierto}>
        <SheetContent
          side="bottom"
          className="max-h-[85dvh] overflow-y-auto rounded-t-3xl border-white/10 bg-zinc-950 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-5"
        >
          <SheetTitle className="px-1 text-base">Todas las pantallas</SheetTitle>
          <SheetDescription className="sr-only">Elegí a qué pantalla ir.</SheetDescription>
          {/* Arriba y con confirmación: abajo quedaba justo donde está la barra y era fácil tocarlo sin querer. */}
          <div className="mt-3 flex min-h-14 items-center gap-2 border-b border-white/10 pb-3">
            {confirmarSalida ? (
              <>
                <p className="min-w-0 flex-1 px-1 text-sm">¿Cerrar sesión?</p>
                <Button variant="ghost" className="h-11" onClick={() => setConfirmarSalida(false)}>
                  No
                </Button>
                <Button variant="destructive" className="h-11" onClick={() => void cerrarSesion()}>
                  Sí, cerrar
                </Button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={restringido}
                  onClick={() => ir('/perfil')}
                  className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-2xl px-1 text-left active:bg-white/10"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-800">
                    {foto ? (
                      <img src={foto} alt="" className="h-full w-full object-cover" draggable={false} />
                    ) : (
                      <User className="h-5 w-5" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{nombre}</span>
                    <span className="block text-xs text-muted-foreground">Mi perfil</span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="Cerrar sesión"
                  onClick={() => setConfirmarSalida(true)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground active:bg-white/10"
                >
                  <LogOut className="h-5 w-5" />
                </button>
              </>
            )}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {resto.map(({ icon: Icon, label, path, badge = 0 }) => {
              const activo = estaActivo(path);
              return (
                <button
                  key={path}
                  type="button"
                  disabled={restringido}
                  aria-current={activo ? 'page' : undefined}
                  onClick={() => ir(path)}
                  className={cn(
                    'flex h-20 min-w-0 flex-col items-center justify-center gap-2 rounded-2xl px-1 text-xs font-medium transition-colors active:bg-white/15 disabled:opacity-40',
                    activo ? 'bg-white text-black' : 'bg-white/[0.05] text-zinc-200',
                  )}
                >
                  <span className="relative">
                    <Icon className="h-5 w-5" />
                    <Contador valor={restringido ? 0 : badge} />
                  </span>
                  <span className="max-w-full truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
