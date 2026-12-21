/** Valida CUIT/CUIL (11 dígitos, dígito verificador módulo 11). */
export function esCuitValido(raw: string): boolean {
  const cuit = raw.replace(/\D/g, '');
  if (!/^\d{11}$/.test(cuit)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, p, i) => acc + p * Number(cuit[i]), 0);
  let dv = 11 - (suma % 11);
  if (dv === 11) dv = 0;
  if (dv === 10) return false; // no se asignan CUIT con DV 10
  return dv === Number(cuit[10]);
}
