import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils/cn';

/** Subpáginas de Comercial: el embudo de la tienda web (con sus listas) y el dashboard general. */
const LINKS = [
  { to: '/comercial/dashboard', label: 'Dashboard' },
  { to: '/comercial', label: 'Tienda web', end: true },
];

export function ComercialNav({ className }: { className?: string }) {
  return (
    <nav className={cn('inline-flex rounded-full bg-muted/60 p-0.5 text-sm', className)} aria-label="Secciones de Comercial">
      {LINKS.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          end={l.end}
          className={({ isActive }) =>
            cn(
              'rounded-full px-4 py-1.5 transition-colors',
              isActive ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )
          }
        >
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}
