import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', () => ({ supabase: {} }));

const { muestraIdDe, versionDe } = await import('./versiones');

describe('versiones de una muestra', () => {
  it('una muestra vieja es su propia versión 1', () => {
    const row = { id: 'a', validacion: { approved: true } } as never;
    expect(muestraIdDe(row)).toBe('a');
    expect(versionDe(row)).toBe(1);
  });

  it('una versión nueva apunta a la primera', () => {
    const row = { id: 'c', validacion: { muestra_id: 'a', version: 3, version_de: 'b' } } as never;
    expect(muestraIdDe(row)).toBe('a');
    expect(versionDe(row)).toBe(3);
  });
});
