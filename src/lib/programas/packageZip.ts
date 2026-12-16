import JSZip from 'jszip';
import { supabase } from '@/lib/supabase/client';
import {
  canDownloadPackage,
  getBaseFileUrl,
  getMachineMaxLengthMm,
  getOrCreateProgramSyncToken,
  getProgramById,
  markProgramPackageReady,
  ProgramServiceError,
} from '@/lib/supabase/services/programs.service';
import { vectorUrlFromPreview } from '@/lib/utils/vectorUrlFromPreview';
import type { Program, ProgramStamp } from '@/lib/types/index';
import { getProgramPreparation } from '@/lib/supabase/services/programPreparation.service';
import { PREPARATION_RULES, type PreparationDocument } from './preparation';

/**
 * Gadget anterior (sin preparación guardada): el manifest solo lleva medida y
 * orden, y el gadget pone cada sello en la planchuela más chica donde entra.
 * Para que respete lo armado en la mesa, se mandan las medidas de la mesa y el
 * orden de cada planchuela (de arriba hacia abajo).
 */
export function applyArrangement(stamps: ProgramStamp[], doc: PreparationDocument): ProgramStamp[] {
  const columnOrder = new Map(doc.columns.map((c, i) => [c.id, i]));
  const placed = doc.stamps
    .filter((s) => !s.excluded)
    .sort((a, b) => (columnOrder.get(a.columnId) ?? 99) - (columnOrder.get(b.columnId) ?? 99) || b.topY - a.topY);
  const excluded = new Set(doc.stamps.filter((s) => s.excluded).map((s) => s.selloId));
  const byId = new Map(stamps.map((s) => [s.id, s]));
  const out: ProgramStamp[] = [];
  for (const p of placed) {
    const stamp = byId.get(p.selloId);
    if (!stamp) continue;
    byId.delete(p.selloId);
    const column = doc.columns.find((c) => c.id === p.columnId);
    out.push({ ...stamp, widthMm: p.widthMm, heightMm: p.heightMm, stampType: p.recipe,
      tipoPlanchuela: (column?.nominalMm ?? stamp.tipoPlanchuela) as ProgramStamp['tipoPlanchuela'] });
  }
  // Lo que la mesa no tiene (recién sumado) va al final, con su medida de siempre.
  for (const stamp of byId.values()) if (!excluded.has(stamp.id)) out.push(stamp);
  return out;
}

function slugifyProgramName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'programa';
}

/** Nombre de archivo seguro para el ZIP / .crv3d (conserva el nombre del programa). */
function safeDownloadBasename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || 'programa';
}

function stampLayer(stamp: ProgramStamp): string {
  return stamp.stampType || 'CLASICO';
}

function toolpathTemplatesFor(stamp: ProgramStamp): string[] {
  const tipo = (stamp.stampType || 'CLASICO').toLowerCase();
  return [`roughing_${tipo}.ToolpathTemplate`, `profile_${tipo}.ToolpathTemplate`];
}

function buildManifestLua(
  program: Program,
  vectorFiles: { stamp: ProgramStamp; archivo: string }[],
  syncToken: string,
): string {
  const largoMaximoMm = getMachineMaxLengthMm(program.machine);
  const sellosLua = vectorFiles
    .map(({ stamp, archivo }, index) => {
      const templates = toolpathTemplatesFor(stamp)
        .map((t) => `"${t}"`)
        .join(', ');
      const diseno = (stamp.designName || '').replace(/"/g, '\\"');
      return `    {
      orden = ${index + 1},
      sello_id = "${stamp.id}",
      diseno = "${diseno}",
      archivo = "${archivo}",
      ancho_mm = ${(stamp.widthMm || 0).toFixed(1)},
      largo_mm = ${(stamp.heightMm || 0).toFixed(1)},
      tipo = "${stamp.stampType}",
      tipo_planchuela = ${stamp.tipoPlanchuela ?? 'nil'},
      layer = "${stampLayer(stamp)}",
      toolpath_templates = { ${templates} },
    }`;
    })
    .join(',\n');

  return `return {
  programa_id = "${program.id}",
  token = "${syncToken}",
  programa_nombre = "${program.name.replace(/"/g, '\\"')}",
  maquina = "${program.machine}",
  largo_maximo_mm = ${largoMaximoMm ?? 'nil'},
  sellos = {
${sellosLua}
  },
}
`;
}

async function fetchBinary(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new ProgramServiceError(`No se pudo descargar archivo (${res.status}): ${url}`);
  return res.arrayBuffer();
}

function extensionFromUrl(url: string, fallback: string): string {
  try {
    const path = new URL(url).pathname;
    const m = path.match(/\.([a-zA-Z0-9]+)$/);
    return m ? m[1].toLowerCase() : fallback;
  } catch {
    const m = url.match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
    return m ? m[1].toLowerCase() : fallback;
  }
}

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Genera el paquete ZIP del programa (vectores + manifest + .crv3d base),
 * lo sube a Storage, marca el programa LISTO y dispara la descarga en el navegador.
 *
 * El gadget .lua NO va en el ZIP: se instala una vez por PC desde Storage.
 * Nota: por ahora se incluyen los vectores en el formato disponible (EPS/preview).
 * La conversión a DXF/SVG hace falta para que el gadget importe sin intervención manual.
 */
export async function generateAndDownloadProgramPackage(programId: string, arrangement?: PreparationDocument): Promise<Program> {
  // Una preparación nueva necesita el manifest del servidor y sus plantillas.
  // Descargar sus archivos nunca equivale a validar el mecanizado.
  const prepared = await getProgramPreparation(programId).catch((error) => {
    if (error.message.includes('migración pendiente')) return null;
    throw error;
  });
  if (prepared) {
    const current = await getProgramById(programId);
    if (!current) throw new ProgramServiceError('Programa no encontrado');
    const { data, error } = await supabase.functions.invoke(`programa-sync?accion=paquete&gadget_protocol=${PREPARATION_RULES.protocol}&programa_id=${encodeURIComponent(programId)}`, { method: 'GET' });
    if (error || !data?.manifest_lua || !Array.isArray(data.vectores)) throw new ProgramServiceError('No se pudo preparar el paquete. Revisá los controles y las plantillas en Preparar programa.');
    const zip = new JSZip();
    zip.file('manifest.lua', data.manifest_lua);
    for (const file of data.vectores as { archivo: string; url: string }[]) {
      if (!/^(vectores|plantillas)\/[\w ./-]+$/.test(file.archivo) || file.archivo.includes('..')) throw new ProgramServiceError('Ruta de paquete inválida.');
      zip.file(file.archivo, await fetchBinary(file.url));
    }
    const baseUrl = current.archivoAspireUrl || await getBaseFileUrl(current.machine);
    if (baseUrl) zip.file(`${safeDownloadBasename(current.name)}.crv3d`, await fetchBinary(baseUrl));
    zip.file('LEEME.txt', 'Abrí el archivo de Aspire y ejecutá el gadget 3.2 de esta máquina. El programa queda listo después de sincronizar, recalcular y confirmar el archivo del mismo resultado.\n');
    triggerBrowserDownload(await zip.generateAsync({ type: 'blob' }), `${safeDownloadBasename(current.name)}.zip`);
    return current;
  }
  const program = await getProgramById(programId);
  if (!program) throw new ProgramServiceError('Programa no encontrado');

  if (!canDownloadPackage(program.machine)) {
    throw new ProgramServiceError(
      'Los programas de máquina ABC no generan paquete: se arman a mano.',
    );
  }

  if (!program.stamps.length) {
    throw new ProgramServiceError('El programa no tiene sellos para empaquetar.');
  }
  const stamps = arrangement ? applyArrangement(program.stamps, arrangement) : program.stamps;

  const zip = new JSZip();
  const vectorMeta: { stamp: ProgramStamp; archivo: string }[] = [];
  const failures: string[] = [];

  for (let i = 0; i < stamps.length; i++) {
    const stamp = stamps[i];
    const preview = stamp.vectorPreviewUrl;
    if (!preview) {
      failures.push(`${stamp.designName}: sin archivo de vector`);
      continue;
    }

    const vectorUrl = vectorUrlFromPreview(preview) || preview;
    const ext = extensionFromUrl(vectorUrl, 'eps');
    const orden = String(i + 1).padStart(3, '0');
    const archivo = `vectores/${orden}_${stamp.id}.${ext}`;

    try {
      const bytes = await fetchBinary(vectorUrl);
      zip.file(archivo, bytes);
      vectorMeta.push({ stamp, archivo });
    } catch (e) {
      failures.push(`${stamp.designName}: ${e instanceof Error ? e.message : 'error de descarga'}`);
    }
  }

  if (failures.length && vectorMeta.length === 0) {
    throw new ProgramServiceError(`No se pudo armar el ZIP:\n${failures.join('\n')}`);
  }

  const syncToken = await getOrCreateProgramSyncToken(programId);
  zip.file('manifest.lua', buildManifestLua(program, vectorMeta, syncToken));

  const downloadBase = safeDownloadBasename(program.name);
  const crv3dName = `${downloadBase}.crv3d`;

  const baseUrl = await getBaseFileUrl(program.machine);
  if (baseUrl) {
    try {
      const baseBytes = await fetchBinary(baseUrl);
      // Nombre del programa (para Aspire) + alias fijo por compatibilidad con gadgets/docs.
      zip.file(crv3dName, baseBytes);
      if (crv3dName !== 'programa.crv3d') {
        zip.file('programa.crv3d', baseBytes);
      }
    } catch (e) {
      failures.push(
        `Archivo base .crv3d: ${e instanceof Error ? e.message : 'no se pudo descargar'}`,
      );
    }
  } else {
    zip.file(
      'LEEME.txt',
      'No hay .crv3d base registrado para esta máquina en programa_archivos_base.\n'
        + 'Subí el archivo base desde la UI de Programas para incluirlo en futuros paquetes.\n'
        + 'Por ahora el ZIP trae vectores + manifest.lua.\n',
    );
  }

  if (failures.length) {
    zip.file('ERRORES.txt', failures.join('\n') + '\n');
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `${downloadBase}.zip`;
  const storagePath = `${program.id}/${slugifyProgramName(program.name)}-${Date.now()}.zip`;

  const { error: uploadError } = await supabase.storage
    .from('programas-zip')
    .upload(storagePath, blob, { contentType: 'application/zip', upsert: true });

  if (uploadError) {
    triggerBrowserDownload(blob, filename);
    throw new ProgramServiceError(
      `El ZIP se descargó localmente pero no se pudo guardar en Storage: ${uploadError.message}`,
    );
  }

  const { data: publicData } = supabase.storage.from('programas-zip').getPublicUrl(storagePath);
  const zipUrl = publicData.publicUrl;

  const updated = await markProgramPackageReady(programId, zipUrl);
  triggerBrowserDownload(blob, filename);
  return updated;
}
