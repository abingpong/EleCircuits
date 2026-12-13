import { useEffect } from "react";
import type { CircuitMode } from "../types/circuit";

interface UseKeyboardShortcutsOptions {
  activeMode: CircuitMode;
  hasSelection: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onDuplicate: () => void;
  onSave: () => void;
  onTogglePlay: () => void;
  onRotate: () => void;
  onToggleProbe: () => void;
  onDelete: () => void;
  onEscape: () => void;
  onFocusPaletteSearch: () => void;
  onToggleShortcuts: () => void;
}

/** Mendaftarkan pintasan keyboard global untuk papan blueprint simulator. */
export function useKeyboardShortcuts(opts: UseKeyboardShortcutsOptions): void {
  const {
    activeMode,
    hasSelection,
    onUndo,
    onRedo,
    onCopy,
    onPaste,
    onDuplicate,
    onSave,
    onTogglePlay,
    onRotate,
    onToggleProbe,
    onDelete,
    onEscape,
    onFocusPaletteSearch,
    onToggleShortcuts,
  } = opts;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, select, textarea, dialog[open]")) return;

      const mod = event.ctrlKey || event.metaKey;
      const lower = event.key.toLowerCase();

      if (mod && lower === "z") {
        event.preventDefault();
        if (event.shiftKey) onRedo();
        else onUndo();
      } else if (mod && lower === "y") {
        event.preventDefault();
        onRedo();
      } else if (mod && lower === "c") {
        event.preventDefault();
        onCopy();
      } else if (mod && lower === "v") {
        event.preventDefault();
        onPaste();
      } else if (mod && lower === "d") {
        if (hasSelection) {
          event.preventDefault();
          onDuplicate();
        }
      } else if (mod && lower === "s") {
        event.preventDefault();
        onSave();
      } else if (event.key === "/" && !mod) {
        event.preventDefault();
        onFocusPaletteSearch();
      } else if (event.key === "?" && !mod) {
        event.preventDefault();
        onToggleShortcuts();
      } else if (event.code === "Space") {
        event.preventDefault();
        onTogglePlay();
      } else if (lower === "r" && !mod) {
        onRotate();
      } else if (lower === "p" && !mod && activeMode === "electronic") {
        onToggleProbe();
      } else if (event.key === "Delete" || event.key === "Backspace") {
        if (hasSelection) {
          event.preventDefault();
          onDelete();
        }
      } else if (event.key === "Escape") {
        onEscape();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    activeMode,
    hasSelection,
    onUndo,
    onRedo,
    onCopy,
    onPaste,
    onDuplicate,
    onSave,
    onTogglePlay,
    onRotate,
    onToggleProbe,
    onDelete,
    onEscape,
    onFocusPaletteSearch,
    onToggleShortcuts,
  ]);
}
