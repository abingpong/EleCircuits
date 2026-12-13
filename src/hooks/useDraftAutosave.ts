import { useEffect } from "react";
import type { CircuitComponent, CircuitMode, Wire } from "../types/circuit";

const DRAFT_STORAGE_KEY = "elecircuits.draft.v1";

export interface DraftBoardData {
  components: CircuitComponent[];
  wires: Wire[];
  presetId: string;
  activeProjectId: string | null;
  activeProjectName: string | null;
}

export interface StoredDraft {
  electronic?: DraftBoardData;
  logic?: DraftBoardData;
  savedAt: number;
}

function isValidDraftBoard(raw: unknown): raw is DraftBoardData {
  if (!raw || typeof raw !== "object") return false;
  const d = raw as Partial<DraftBoardData>;
  return Array.isArray(d.components) && Array.isArray(d.wires) && typeof d.presetId === "string";
}

/** Memuat draft lokal terakhir dari `localStorage` jika tersedia dan valid. */
export function loadLocalDraft(): StoredDraft | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraft>;
    if (!parsed || typeof parsed !== "object") return null;
    const result: StoredDraft = {
      savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : Date.now(),
    };
    if (isValidDraftBoard(parsed.electronic)) result.electronic = parsed.electronic;
    if (isValidDraftBoard(parsed.logic)) result.logic = parsed.logic;
    return result.electronic || result.logic ? result : null;
  } catch {
    return null;
  }
}

export function clearLocalDraft(): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

interface UseDraftAutosaveOptions {
  boards: Record<CircuitMode, DraftBoardData>;
  hasUnsavedChanges: boolean;
  enabled: boolean;
}

/**
 * Menyimpan draft papan ke `localStorage` dengan debounce 600 ms
 * serta mengingatkan pengguna lewat `beforeunload` jika ada perubahan belum disimpan ke cloud.
 */
export function useDraftAutosave({
  boards,
  hasUnsavedChanges,
  enabled,
}: UseDraftAutosaveOptions): void {
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => {
      try {
        if (typeof localStorage === "undefined") return;
        const payload: StoredDraft = {
          electronic: {
            components: boards.electronic.components.slice(0, 120),
            wires: boards.electronic.wires.slice(0, 300),
            presetId: boards.electronic.presetId,
            activeProjectId: boards.electronic.activeProjectId,
            activeProjectName: boards.electronic.activeProjectName,
          },
          logic: {
            components: boards.logic.components.slice(0, 120),
            wires: boards.logic.wires.slice(0, 300),
            presetId: boards.logic.presetId,
            activeProjectId: boards.logic.activeProjectId,
            activeProjectName: boards.logic.activeProjectName,
          },
          savedAt: Date.now(),
        };
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Ignore quota errors
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [boards, enabled]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedChanges]);
}
