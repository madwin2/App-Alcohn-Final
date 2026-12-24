import { cn } from '@/lib/utils/cn';
import type { ReactNode } from 'react';

/**
 * Contenido principal con margen para la sidebar fija (la sidebar vive en AuthenticatedLayout).
 * En celular no hay sidebar: se deja lugar abajo para la barra inferior (MobileNav).
 */
export function AppMain({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(
        'flex min-h-screen flex-1 flex-col bg-background ml-20',
        'max-md:ml-0 max-md:min-w-0 max-md:pb-[calc(4rem+env(safe-area-inset-bottom))]',
        className,
      )}>
      {children}
    </div>
  );
}
