import { useState, useEffect, useCallback, useRef } from 'react';
import { FabricationState, Program, ProgramMachineType, ProgramStamp } from '../types/index';
import * as programsService from '../supabase/services/programs.service';
import { generateAndDownloadProgramPackage } from '../programas/packageZip';
import type { PreparationDocument } from '../programas/preparation';
import type { StampStateAssignment } from '../programas/motivos';
import { supabase } from '../supabase/client';

const REALTIME_DEBOUNCE_MS = 400;

export const usePrograms = () => {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const realtimeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchPrograms = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    try {
      if (!silent) setLoading(true);
      setError(null);
      const data = await programsService.getPrograms();
      setPrograms(data);
      // Preview de Aspire grandes (zip del gadget) se arma en el browser.
      const needingPreview = data.filter((p) => p.archivoAspireUrl && !p.previewUrl);
      for (const p of needingPreview) {
        void programsService.ensureProgramAspirePreview(p.id).then((updated) => {
          if (!updated?.previewUrl) return;
          setPrograms((prev) =>
            prev.map((row) => (row.id === p.id ? { ...row, previewUrl: updated.previewUrl } : row)),
          );
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Error al cargar programas'));
      console.error('Error fetching programs:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPrograms();
  }, [fetchPrograms]);

  // Realtime: cambios en programas o sellos (asignación / dirty) desde esta u otra PC
  useEffect(() => {
    const scheduleRefresh = () => {
      if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current);
      realtimeTimerRef.current = setTimeout(() => {
        realtimeTimerRef.current = null;
        void fetchPrograms({ silent: true });
      }, REALTIME_DEBOUNCE_MS);
    };

    const channel = supabase
      .channel('programs-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'programa' },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sellos' },
        scheduleRefresh,
      )
      .subscribe();

    return () => {
      if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [fetchPrograms]);

  // Al volver a la pestaña visible, refrescar por si se perdió un evento realtime
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchPrograms({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [fetchPrograms]);

  const createProgram = async (program: Partial<Program>): Promise<Program> => {
    const newProgram = await programsService.createProgram(program);
    await fetchPrograms({ silent: true });
    return newProgram;
  };

  const updateProgram = async (programId: string, updates: Partial<Program>): Promise<Program> => {
    const updatedProgram = await programsService.updateProgram(programId, updates);
    setPrograms((prev) => prev.map((p) => (p.id === programId ? updatedProgram : p)));
    return updatedProgram;
  };

  const setFabricationStateForProgram = async (
    programId: string,
    state: FabricationState,
  ): Promise<Program> => {
    const updated = await programsService.setFabricationStateForProgram(programId, state);
    setPrograms((prev) => prev.map((p) => (p.id === programId ? updated : p)));
    return updated;
  };

  const startProgram = async (
    programId: string,
    haciendo: string[],
    noSeHacen: programsService.SelloNoSeHace[],
  ): Promise<void> => {
    const updated = await programsService.startProgram(programId, haciendo, noSeHacen);
    setPrograms((prev) => prev.map((p) => (p.id === programId ? updated : p)));
  };

  const setStampFabricationStates = async (
    programId: string,
    assignments: StampStateAssignment[],
  ): Promise<Program> => {
    const updated = await programsService.setStampFabricationStates(programId, assignments);
    setPrograms((prev) => prev.map((p) => (p.id === programId ? updated : p)));
    return updated;
  };

  const deleteProgram = async (
    programId: string,
    options?: {
      restoreMode?: programsService.RemoveStampRestoreMode;
      newFabricationState?: FabricationState;
    },
  ): Promise<void> => {
    await programsService.deleteProgram(programId, options);
    setPrograms((prev) => prev.filter((p) => p.id !== programId));
  };

  const addStamps = async (
    programId: string,
    stampIds: string[],
  ): Promise<Program> => {
    const updated = await programsService.addStampsToProgram(programId, stampIds);
    setPrograms((prev) => prev.map((p) => (p.id === programId ? updated : p)));
    return updated;
  };

  const removeStamp = async (
    programId: string,
    stampId: string,
    options: {
      restoreMode: programsService.RemoveStampRestoreMode;
      newFabricationState?: FabricationState;
    },
  ): Promise<void> => {
    const updated = await programsService.removeStampFromProgram(programId, stampId, options);
    if (updated) {
      setPrograms((prev) => prev.map((p) => (p.id === programId ? updated : p)));
    } else {
      await fetchPrograms({ silent: true });
    }
  };

  const lockProgram = async (programId: string): Promise<void> => {
    const updated = await programsService.lockProgram(programId);
    setPrograms((prev) => prev.map((p) => (p.id === programId ? updated : p)));
  };

  const unlockProgram = async (programId: string): Promise<void> => {
    const updated = await programsService.unlockProgram(programId);
    setPrograms((prev) => prev.map((p) => (p.id === programId ? updated : p)));
  };

  const uploadVerifiedAspire = async (programId: string, file: File): Promise<Program> => {
    const updated = await programsService.uploadVerifiedAspire(programId, file);
    setPrograms((prev) => prev.map((p) => (p.id === programId ? updated : p)));
    return updated;
  };

  const syncProgramFromAspireFile = async (
    programId: string,
    file: File,
  ): Promise<programsService.SyncProgramFromFileResult> => {
    const result = await programsService.syncProgramFromAspireFile(programId, file);
    setPrograms((prev) => prev.map((p) => (p.id === programId ? result.program : p)));
    return result;
  };

  const applyProgramReconciliation = async (
    programId: string,
    decisions: {
      soloEnApp: programsService.SoloEnAppDecision[];
      soloEnArchivo: programsService.SoloEnArchivoDecision[];
    },
  ): Promise<Program> => {
    const updated = await programsService.applyProgramReconciliation(programId, decisions);
    setPrograms((prev) => prev.map((p) => (p.id === programId ? updated : p)));
    return updated;
  };

  /**
   * `arrangement`: lo armado en la mesa (gadget anterior). Con eso siempre se
   * arma un paquete nuevo: bajar el Aspire ya subido traería el acomodo viejo.
   */
  const downloadPackage = async (programId: string, arrangement?: PreparationDocument): Promise<void> => {
    const program = programs.find((p) => p.id === programId)
      ?? (await programsService.getProgramById(programId));
    if (!program) throw new Error('Programa no encontrado');

    // Si ya hay Aspire subido (gadget / sync), bajamos ese archivo — no el pack base.
    if (program.archivoAspireUrl && !arrangement) {
      await programsService.downloadProgramAspireFile(program);
      return;
    }

    const updated = await generateAndDownloadProgramPackage(programId, arrangement);
    setPrograms((prev) => prev.map((p) => (p.id === programId ? updated : p)));
  };

  const getEligibleStamps = async (
    machine: ProgramMachineType,
    excludeStampIds?: string[],
  ): Promise<ProgramStamp[]> => {
    return programsService.getEligibleStamps({ machine, excludeStampIds });
  };

  return {
    programs,
    loading,
    error,
    fetchPrograms,
    createProgram,
    updateProgram,
    setFabricationStateForProgram,
    startProgram,
    setStampFabricationStates,
    deleteProgram,
    addStamps,
    removeStamp,
    lockProgram,
    unlockProgram,
    uploadVerifiedAspire,
    syncProgramFromAspireFile,
    applyProgramReconciliation,
    downloadPackage,
    getEligibleStamps,
  };
};
