import { AppMain } from '@/components/layout/AppMain';
import { CamaraEnVivo } from '@/components/camara/CamaraEnVivo';

export default function CamaraPage() {
  return (
    <AppMain>
      <div className="mx-auto w-full max-w-6xl space-y-4 p-6">
        <div>
          <h1 className="text-2xl font-semibold">Cámara</h1>
          <p className="text-sm text-muted-foreground">CNC Chica en vivo, con unos segundos de demora.</p>
        </div>
        <CamaraEnVivo />
      </div>
    </AppMain>
  );
}
