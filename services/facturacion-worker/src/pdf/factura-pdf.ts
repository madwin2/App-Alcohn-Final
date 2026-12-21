/**
 * PDF de la factura de Alcohn (A4). Cumple con los datos que tiene que mostrar un comprobante
 * electrónico (emisor, letra y código, número, fechas, receptor, detalle, IVA, CAE y QR) y con
 * la Ley 27.743 en Factura B (IVA contenido).
 *
 * Diseño: blanco y negro con acento bronce (marca: blanco, negro, dorado, bronce; sans serif recta).
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
import { workerRoot } from '../config.js';
import { ALICUOTA_IVA, IVA_21, round2, type DetalleCalculado, type Linea } from '../domain/comprobante.js';
import {
  CONDICION_IVA,
  TIPOS,
  cuitConGuiones,
  documentoReceptor,
  fechaAr,
  numeroComprobante,
  partirTexto,
  pesos,
} from './formato.js';

export type Emisor = {
  nombreFantasia: string; // "Alcohn"
  razonSocial: string;
  cuit: string;
  domicilio: string;
  condicionIva: string; // "IVA Responsable Inscripto"
  ingresosBrutos: string;
  inicioActividades: string; // yyyy-mm-dd o yyyy-mm
  web?: string;
  lema?: string;
};

export type FacturaPdf = {
  ambiente: 'homologacion' | 'produccion';
  emisor: Emisor;
  tipo: number;
  puntoVenta: number;
  numero: number;
  fecha: string; // yyyy-mm-dd
  receptor: { nombre: string; docTipo: number; docNumero: string; condicionIvaId: number; domicilio?: string };
  condicionVenta?: string;
  items: Linea[];
  importes: DetalleCalculado;
  cae: string;
  caeVencimiento: string; // yyyymmdd o yyyy-mm-dd
  qrUrl: string;
  asociado?: { tipo: number; puntoVenta: number; numero: number };
};

// --- Estilo ---
const NEGRO = rgb(0.07, 0.07, 0.07);
const GRIS = rgb(0.42, 0.42, 0.42);
const GRIS_CLARO = rgb(0.86, 0.86, 0.86);
const BRONCE = rgb(0.66, 0.45, 0.26);
const FONDO = rgb(0.965, 0.955, 0.94);

const A4 = { w: 595.28, h: 841.89 };
const M = 40; // margen
const DER = A4.w - M;
const PIE_ALTO = 128; // reservado para CAE/QR

type Ctx = { doc: PDFDocument; page: PDFPage; reg: PDFFont; bold: PDFFont; logo: PDFImage | null };

function texto(ctx: Ctx, s: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; alinear?: 'izq' | 'der' | 'centro'; espaciado?: number } = {}) {
  const font = o.bold ? ctx.bold : ctx.reg;
  const size = o.size ?? 9;
  const esp = o.espaciado ?? 0;
  // Con espaciado se dibuja letra por letra: medir igual (suma de letras), si no el texto alineado a la derecha se pasa del margen.
  const ancho = esp
    ? [...s].reduce((a, ch) => a + font.widthOfTextAtSize(ch, size), 0) + esp * Math.max(0, [...s].length - 1)
    : font.widthOfTextAtSize(s, size);
  const x0 = o.alinear === 'der' ? x - ancho : o.alinear === 'centro' ? x - ancho / 2 : x;
  if (!esp) {
    ctx.page.drawText(s, { x: x0, y, size, font, color: o.color ?? NEGRO });
    return;
  }
  let cx = x0;
  for (const ch of s) {
    ctx.page.drawText(ch, { x: cx, y, size, font, color: o.color ?? NEGRO });
    cx += font.widthOfTextAtSize(ch, size) + esp;
  }
}

function linea(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, color = GRIS_CLARO, grosor = 0.6) {
  ctx.page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: grosor, color });
}

function etiqueta(ctx: Ctx, s: string, x: number, y: number) {
  texto(ctx, s.toUpperCase(), x, y, { size: 6.5, color: GRIS, espaciado: 0.6 });
}

async function cargarLogo(doc: PDFDocument): Promise<PDFImage | null> {
  try {
    return await doc.embedPng(await readFile(path.join(workerRoot, 'assets', 'logo-alcohn.png')));
  } catch {
    return null;
  }
}

function marcaDeAgua(ctx: Ctx) {
  ctx.page.drawText('HOMOLOGACIÓN · SIN VALIDEZ FISCAL', {
    x: 70,
    y: 190,
    size: 30,
    font: ctx.bold,
    color: rgb(0.85, 0.2, 0.2),
    opacity: 0.12,
    rotate: degrees(35),
  });
}

/** Encabezado: emisor (izq.), letra (centro), comprobante (der.). Devuelve la Y donde termina. */
function encabezado(ctx: Ctx, f: FacturaPdf): number {
  const t = TIPOS[f.tipo];
  const top = A4.h - M;

  // Emisor
  if (ctx.logo) ctx.page.drawImage(ctx.logo, { x: M - 4, y: top - 46, width: 48, height: 48 });
  texto(ctx, f.emisor.nombreFantasia.toUpperCase(), M + 50, top - 26, { size: 20, bold: true, espaciado: 3 });
  if (f.emisor.lema) texto(ctx, f.emisor.lema, M + 51, top - 40, { size: 7.5, color: BRONCE });

  let y = top - 68;
  texto(ctx, f.emisor.razonSocial, M, y, { size: 8.5, bold: true });
  for (const l of [f.emisor.domicilio, f.emisor.condicionIva]) {
    y -= 12;
    texto(ctx, l, M, y, { size: 8 });
  }

  // Letra
  const cx = A4.w / 2;
  const caja = 44;
  ctx.page.drawRectangle({ x: cx - caja / 2, y: top - caja, width: caja, height: caja, borderColor: NEGRO, borderWidth: 1.2, color: rgb(1, 1, 1) });
  texto(ctx, t.letra, cx, top - 31, { size: 26, bold: true, alinear: 'centro' });
  texto(ctx, `COD. ${t.codigo}`, cx, top - caja - 10, { size: 6.5, color: GRIS, alinear: 'centro' });
  linea(ctx, cx, top - caja - 16, cx, top - 112, GRIS_CLARO, 0.6);

  // Comprobante
  texto(ctx, t.nombre, DER, top - 18, { size: 15, bold: true, alinear: 'der', espaciado: 1.2 });
  texto(ctx, `N° ${numeroComprobante(f.puntoVenta, f.numero)}`, DER, top - 34, { size: 11, bold: true, alinear: 'der', color: BRONCE });
  const filas: [string, string][] = [
    ['Fecha de emisión', fechaAr(f.fecha)],
    ['CUIT', cuitConGuiones(f.emisor.cuit)],
    ['Ingresos Brutos', f.emisor.ingresosBrutos],
    ['Inicio de actividades', fechaAr(f.emisor.inicioActividades)],
  ];
  let yr = top - 56;
  for (const [k, v] of filas) {
    texto(ctx, v, DER, yr, { size: 8, alinear: 'der', bold: k === 'Fecha de emisión' });
    texto(ctx, `${k}:`, DER - ctx.reg.widthOfTextAtSize(v, 8) - (k === 'Fecha de emisión' ? 8 : 4), yr, { size: 8, color: GRIS, alinear: 'der' });
    yr -= 12;
  }

  const fin = top - 122;
  linea(ctx, M, fin, DER, fin, BRONCE, 1.4);
  return fin;
}

/** Bloque del receptor. */
function receptor(ctx: Ctx, f: FacturaPdf, yTop: number): number {
  const alto = f.asociado || f.receptor.domicilio ? 80 : 66;
  const y0 = yTop - 12 - alto;
  ctx.page.drawRectangle({ x: M, y: y0, width: DER - M, height: alto, color: FONDO });

  const col2 = M + 300;
  let y = yTop - 26;
  etiqueta(ctx, 'Cliente', M + 10, y);
  etiqueta(ctx, 'Documento', col2, y);
  y -= 12;
  texto(ctx, f.receptor.nombre, M + 10, y, { size: 10, bold: true });
  texto(ctx, documentoReceptor(f.receptor.docTipo, f.receptor.docNumero), col2, y, { size: 9 });

  y -= 18;
  etiqueta(ctx, 'Condición frente al IVA', M + 10, y);
  etiqueta(ctx, 'Condición de venta', col2, y);
  y -= 11;
  texto(ctx, CONDICION_IVA[f.receptor.condicionIvaId] ?? `Código ${f.receptor.condicionIvaId}`, M + 10, y, { size: 8.5 });
  texto(ctx, f.condicionVenta ?? 'Contado', col2, y, { size: 8.5 });
  if (f.receptor.domicilio) {
    texto(ctx, f.receptor.domicilio, M + 10, y - 12, { size: 8, color: GRIS });
  }
  if (f.asociado) {
    const a = f.asociado;
    const ta = TIPOS[a.tipo];
    texto(ctx, `Comprobante asociado: ${ta.nombre.toLowerCase().replace(/^./, (c) => c.toUpperCase())} ${ta.letra} N° ${numeroComprobante(a.puntoVenta, a.numero)}`, col2, y - 12, { size: 8, color: GRIS });
  }
  return y0;
}

/** Tabla de ítems. En A los importes van sin IVA; en B con IVA incluido. */
function tabla(ctx: Ctx, f: FacturaPdf, yTop: number, nuevaPagina: () => Ctx): { ctx: Ctx; y: number } {
  const esA = TIPOS[f.tipo].letra === 'A';
  const xCant = 340;
  const xUnit = esA ? 425 : 452;
  const xIva = 462;
  const anchoDesc = xCant - M - 40;

  const dibujarEncabezado = (c: Ctx, y: number) => {
    linea(c, M, y, DER, y, NEGRO, 0.8);
    etiqueta(c, 'Descripción', M, y - 12);
    texto(c, 'CANT.', xCant, y - 12, { size: 6.5, color: GRIS, alinear: 'der', espaciado: 0.6 });
    texto(c, esA ? 'P. UNIT. NETO' : 'P. UNITARIO', xUnit, y - 12, { size: 6.5, color: GRIS, alinear: 'der', espaciado: 0.6 });
    if (esA) texto(c, 'IVA', xIva, y - 12, { size: 6.5, color: GRIS, alinear: 'der', espaciado: 0.6 });
    texto(c, esA ? 'SUBTOTAL' : 'IMPORTE', DER, y - 12, { size: 6.5, color: GRIS, alinear: 'der', espaciado: 0.6 });
    linea(c, M, y - 18, DER, y - 18, GRIS_CLARO);
    return y - 18; // borde superior de la primera fila
  };

  // Cada fila: margen arriba, texto (una o más líneas de 12 pt), margen abajo y separador
  // en el borde inferior. Así el separador nunca pisa el texto de la fila siguiente.
  const INTERLINEA = 12;
  const PAD_ARRIBA = 14; // borde superior → primera línea base
  const PAD_ABAJO = 9; // última línea base → separador

  let y = dibujarEncabezado(ctx, yTop - 16);
  f.items.forEach((it, idx) => {
    const cant = it.cantidad ?? 1;
    const pct = ALICUOTA_IVA[it.alicuotaId ?? IVA_21];
    const total = esA ? round2(it.totalConIva / (1 + pct / 100)) : it.totalConIva;
    const unit = round2(total / cant);
    const lineas = partirTexto(it.descripcion, anchoDesc, (s) => ctx.reg.widthOfTextAtSize(s, 9));
    const alto = PAD_ARRIBA + (lineas.length - 1) * INTERLINEA + PAD_ABAJO;
    if (y - alto < PIE_ALTO + 110) {
      ctx = nuevaPagina();
      y = dibujarEncabezado(ctx, A4.h - M);
    }
    const base = y - PAD_ARRIBA;
    lineas.forEach((l, i) => texto(ctx, l, M, base - i * INTERLINEA, { size: 9 }));
    texto(ctx, String(cant), xCant, base, { size: 9, alinear: 'der' });
    texto(ctx, pesos(unit), xUnit, base, { size: 9, alinear: 'der' });
    if (esA) texto(ctx, `${pct}%`, xIva, base, { size: 9, alinear: 'der' });
    texto(ctx, pesos(total), DER, base, { size: 9, alinear: 'der' });
    y -= alto;
    // separador entre filas (la última cierra con una línea un poco más marcada)
    const ultima = idx === f.items.length - 1;
    linea(ctx, M, y, DER, y, ultima ? GRIS : GRIS_CLARO, ultima ? 0.6 : 0.4);
  });
  return { ctx, y: y - 8 };
}

/** Totales y, en B, la leyenda de la Ley 27.743. */
function totales(ctx: Ctx, f: FacturaPdf, yTop: number) {
  const esA = TIPOS[f.tipo].letra === 'A';
  const xLabel = 420;
  let y = yTop - 10;

  if (esA) {
    texto(ctx, 'Subtotal neto gravado', xLabel, y, { size: 8.5, color: GRIS, alinear: 'der' });
    texto(ctx, pesos(f.importes.impNeto), DER, y, { size: 9, alinear: 'der' });
    for (const a of f.importes.alicuotas) {
      y -= 14;
      texto(ctx, `IVA ${ALICUOTA_IVA[a.Id]}%`, xLabel, y, { size: 8.5, color: GRIS, alinear: 'der' });
      texto(ctx, pesos(a.Importe), DER, y, { size: 9, alinear: 'der' });
    }
    y -= 10;
  }

  ctx.page.drawRectangle({ x: xLabel - 110, y: y - 24, width: DER - (xLabel - 110), height: 26, color: NEGRO });
  texto(ctx, 'TOTAL', xLabel - 98, y - 15, { size: 9, bold: true, color: rgb(1, 1, 1), espaciado: 1.5 });
  texto(ctx, pesos(f.importes.impTotal), DER - 10, y - 16, { size: 13, bold: true, color: rgb(1, 1, 1), alinear: 'der' });
  y -= 40;

  if (!esA) {
    texto(ctx, 'Régimen de Transparencia Fiscal al Consumidor (Ley 27.743)', M, y, { size: 7.5, bold: true, color: GRIS });
    y -= 11;
    texto(ctx, `IVA contenido: ${pesos(f.importes.impIva)}`, M, y, { size: 7.5, color: GRIS });
    texto(ctx, `Otros impuestos nacionales indirectos: ${pesos(0)}`, M + 150, y, { size: 7.5, color: GRIS });
  }
}

async function pie(ctx: Ctx, f: FacturaPdf, pagina: number, totalPaginas: number) {
  const yLinea = M + PIE_ALTO - 18;
  linea(ctx, M, yLinea, DER, yLinea, BRONCE, 1.4);

  if (pagina === totalPaginas) {
    const qrPng = await QRCode.toBuffer(f.qrUrl, { margin: 0, width: 320, errorCorrectionLevel: 'M' });
    const qr = await ctx.doc.embedPng(qrPng);
    const lado = 78;
    const yQr = yLinea - 12 - lado;
    ctx.page.drawImage(qr, { x: M, y: yQr, width: lado, height: lado });

    texto(ctx, 'Comprobante autorizado por ARCA', M + lado + 14, yQr + lado - 10, { size: 9, bold: true });
    texto(ctx, 'Escaneá el código QR para verificar esta factura en el sitio de ARCA.', M + lado + 14, yQr + lado - 23, { size: 7.5, color: GRIS });

    etiqueta(ctx, 'CAE N°', DER - 150, yQr + lado - 10);
    texto(ctx, f.cae, DER, yQr + lado - 10, { size: 10, bold: true, alinear: 'der' });
    etiqueta(ctx, 'Vencimiento CAE', DER - 150, yQr + lado - 26);
    texto(ctx, fechaAr(f.caeVencimiento), DER, yQr + lado - 26, { size: 9, alinear: 'der' });
  }

  const marca = [f.emisor.nombreFantasia, f.emisor.lema, f.emisor.web].filter(Boolean).join('  ·  ');
  texto(ctx, marca, A4.w / 2, M - 14, { size: 7, color: BRONCE, alinear: 'centro', espaciado: 0.5 });
  if (totalPaginas > 1) texto(ctx, `Página ${pagina} de ${totalPaginas}`, DER, M - 14, { size: 7, color: GRIS, alinear: 'der' });
}

export async function generarFacturaPdf(f: FacturaPdf): Promise<Uint8Array> {
  if (!TIPOS[f.tipo]) throw new Error(`Tipo de comprobante sin diseño: ${f.tipo}`);
  const doc = await PDFDocument.create();
  const t = TIPOS[f.tipo];
  doc.setTitle(`${t.nombre} ${t.letra} ${numeroComprobante(f.puntoVenta, f.numero)} — ${f.emisor.nombreFantasia}`);
  doc.setAuthor(f.emisor.razonSocial);
  doc.setCreator('Alcohn AI');
  doc.setCreationDate(new Date());

  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await cargarLogo(doc);
  const paginas: Ctx[] = [];
  const nuevaPagina = () => {
    const c: Ctx = { doc, page: doc.addPage([A4.w, A4.h]), reg, bold, logo };
    if (f.ambiente === 'homologacion') marcaDeAgua(c);
    paginas.push(c);
    return c;
  };

  let ctx = nuevaPagina();
  let y = encabezado(ctx, f);
  y = receptor(ctx, f, y);
  const r = tabla(ctx, f, y, nuevaPagina);
  ctx = r.ctx;
  totales(ctx, f, r.y);

  for (let i = 0; i < paginas.length; i++) await pie(paginas[i], f, i + 1, paginas.length);
  return doc.save();
}
