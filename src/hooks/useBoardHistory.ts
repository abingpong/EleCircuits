import { useCallback, useState } from "react";
import type { CircuitComponent, CircuitMode, Wire } from "../types/circuit";

export interface BoardSnapshot {
  components: CircuitComponent[];
  wires: Wire[];
}

export interface BoardHistory {
  undo: BoardSnapshot[];
  redo: BoardSnapshot[];
}

/** Mengelola riwayat Undo/Redo per mode papan (maksimum 40 langkah per tumpukan). */
export function useBoardHistory() {
  const [histories, setHistories] = useState<Record<CircuitMode, BoardHistory>>({
    electronic: { undo: [], redo: [] },
    logic: { undo: [], redo: [] },
  });

  const pushUndoSnapshot = useCallback(
    (mode: CircuitMode, components: CircuitComponent[], wires: Wire[]) => {
      setHistories((prev) => ({
        ...prev,
        [mode]: {
          undo: [
            ...prev[mode].undo.slice(-39),
            {
              components: structuredClone(components),
              wires: structuredClone(wires),
            },
          ],
          redo: [],
        },
      }));
    },
    []
  );

  return { histories, setHistories, pushUndoSnapshot };
}
