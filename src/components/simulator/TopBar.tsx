import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import type { CircuitMode, CircuitPreset } from "../../types/circuit";

interface TopBarProps {
  activeMode: CircuitMode;
  playing: boolean;
  electronFlow: boolean;
  flowSpeed: number;
  canUndo: boolean;
  canRedo: boolean;
  scopeOpen: boolean;
  showNodeVoltages: boolean;
  isDirty: boolean;
  isAuthenticated: boolean;
  presets: CircuitPreset[];
  presetId: string;
  zoom: number;
  onModeChange: (mode: CircuitMode) => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleScope: () => void;
  onToggleNodeVoltages: () => void;
  onOpenTruthTable: () => void;
  onShareLink: () => void;
  onAutoAlign: () => void;
  onExport: (format: "png" | "svg") => void;
  onExportJson: () => void;
  onImportJson: (rawText: string) => void;
  onOpenLabReport: () => void;
  onOpenShortcuts: () => void;
  onSelectPreset: (presetId: string) => void;
  onToggleFlowDir: () => void;
  onFlowSpeedChange: (speed: number) => void;
  onOpenProjects: () => void;
  onClearBoard: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  onZoomFit: () => void;
  onTogglePalette: () => void;
  onToggleInspector: () => void;
  onOpenAuthModal: () => void;
}

export function TopBar({
  activeMode,
  playing,
  electronFlow,
  flowSpeed,
  canUndo,
  canRedo,
  scopeOpen,
  showNodeVoltages,
  isDirty,
  isAuthenticated,
  presets,
  presetId,
  zoom,
  onModeChange,
  onTogglePlay,
  onReset,
  onUndo,
  onRedo,
  onToggleScope,
  onToggleNodeVoltages,
  onOpenTruthTable,
  onShareLink,
  onAutoAlign,
  onExport,
  onExportJson,
  onImportJson,
  onOpenLabReport,
  onOpenShortcuts,
  onSelectPreset,
  onToggleFlowDir,
  onFlowSpeedChange,
  onOpenProjects,
  onClearBoard,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  onZoomFit,
  onTogglePalette,
  onToggleInspector,
  onOpenAuthModal,
}: TopBarProps) {
  const { user, displayName } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === "light";
  const [exportOpen, setExportOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <header className="sim-topbar">
      <div className="topbar-group">
        <Link className="brand" to="/" title="Kembali ke beranda">
          <span className="brand-mark" aria-hidden="true">
            <svg
              width="18"
              height="12"
              viewBox="0 0 20 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M1 7H5L7 2L10 12L13 2L15 7H19" />
            </svg>
          </span>
        </Link>

        <span className="topbar-divider" aria-hidden="true" />

        <button
          className="btn btn-secondary btn-sm mobile-drawer-btn"
          type="button"
          id="btn-toggle-palette"
          onClick={onTogglePalette}
        >
          Komponen
        </button>

        <div className="mode-switch" role="group" aria-label="Pilih mode rangkaian">
          <button
            type="button"
            data-mode="electronic"
            title="Mode Electronic Circuit"
            aria-pressed={activeMode === "electronic"}
            onClick={() => onModeChange("electronic")}
          >
            Electronic
          </button>
          <button
            type="button"
            data-mode="logic"
            title="Mode Logic Circuit"
            aria-pressed={activeMode === "logic"}
            onClick={() => onModeChange("logic")}
          >
            Logic
          </button>
        </div>
      </div>

      <div className="topbar-group">
        <button
          className="btn btn-play btn-sm"
          type="button"
          id="btn-play"
          title="Play atau Jeda simulasi (Space)"
          aria-pressed={playing}
          onClick={onTogglePlay}
        >
          {playing ? "Jeda" : "Play"}
        </button>
        <button
          className="btn btn-secondary btn-sm"
          type="button"
          id="btn-reset"
          title="Reset simulasi"
          onClick={onReset}
        >
          Reset
        </button>

        <span className="topbar-divider" aria-hidden="true" />

        <label className="sr-only" htmlFor="preset-select">
          Pilih contoh rangkaian
        </label>
        <select
          id="preset-select"
          className="select"
          style={{
            width: "auto",
            maxWidth: "9.2rem",
            minHeight: "32px",
            fontSize: "0.75rem",
            padding: "0.2rem 0.4rem",
          }}
          value={presetId}
          onChange={(e) => onSelectPreset(e.target.value)}
        >
          {presets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              Contoh: {preset.name}
            </option>
          ))}
        </select>

        {activeMode === "electronic" ? (
          <>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              id="btn-flow-dir"
              title="Ubah arah animasi arus (+ ke − atau elektron − ke +)"
              onClick={onToggleFlowDir}
            >
              {electronFlow ? "− → +" : "+ → −"}
            </button>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              id="btn-node-voltages"
              aria-pressed={showNodeVoltages}
              title="Tampilkan label tegangan simpul di papan"
              onClick={onToggleNodeVoltages}
            >
              Node V
            </button>
          </>
        ) : null}

        <div className="speed-control" title="Atur kecepatan animasi arus dan simulasi">
          <label htmlFor="flow-speed-slider">Laju</label>
          <input
            id="flow-speed-slider"
            type="range"
            min={0.25}
            max={3}
            step={0.25}
            value={flowSpeed}
            aria-label="Kecepatan animasi arus"
            onChange={(e) => onFlowSpeedChange(Number(e.target.value))}
          />
          <button
            type="button"
            className="speed-badge"
            title="Klik untuk reset laju ke 1×"
            onClick={() => onFlowSpeedChange(1)}
          >
            {flowSpeed}×
          </button>
        </div>

        <div className="history-group" role="group" aria-label="Riwayat edit">
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            id="btn-undo"
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            onClick={onUndo}
          >
            ↶
          </button>
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            id="btn-redo"
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            onClick={onRedo}
          >
            ↷
          </button>
        </div>

        <button
          className="btn btn-secondary btn-sm"
          type="button"
          id="btn-scope-toggle"
          aria-pressed={scopeOpen}
          title="Tampilkan osiloskop / logic analyzer"
          onClick={onToggleScope}
        >
          Osiloskop
        </button>

        {activeMode === "logic" ? (
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            id="btn-truth-table"
            title="Buat tabel kebenaran otomatis"
            onClick={onOpenTruthTable}
          >
            Tabel
          </button>
        ) : null}

        <div className="export-menu-wrap">
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            id="btn-export-menu"
            aria-expanded={exportOpen}
            onClick={() => setExportOpen((v) => !v)}
          >
            Ekspor ▾
          </button>
          {exportOpen ? (
            <div className="export-dropdown" role="menu">
              <button
                type="button"
                role="menuitem"
                id="btn-share-link"
                onClick={() => {
                  setExportOpen(false);
                  onShareLink();
                }}
              >
                Bagikan Tautan
              </button>
              <button
                type="button"
                role="menuitem"
                id="btn-auto-align"
                onClick={() => {
                  setExportOpen(false);
                  onAutoAlign();
                }}
              >
                Rapikan Grid
              </button>
              <button
                type="button"
                role="menuitem"
                id="btn-export-png"
                onClick={() => {
                  setExportOpen(false);
                  onExport("png");
                }}
              >
                Unduh PNG (2×)
              </button>
              <button
                type="button"
                role="menuitem"
                id="btn-export-svg"
                onClick={() => {
                  setExportOpen(false);
                  onExport("svg");
                }}
              >
                Unduh SVG
              </button>
              <button
                type="button"
                role="menuitem"
                id="btn-lab-report"
                onClick={() => {
                  setExportOpen(false);
                  onOpenLabReport();
                }}
              >
                Laporan Praktikum (PDF)
              </button>
              <button
                type="button"
                role="menuitem"
                id="btn-export-json"
                onClick={() => {
                  setExportOpen(false);
                  onExportJson();
                }}
              >
                Ekspor JSON
              </button>
              <button
                type="button"
                role="menuitem"
                id="btn-import-json"
                onClick={() => {
                  setExportOpen(false);
                  fileInputRef.current?.click();
                }}
              >
                Impor JSON
              </button>
            </div>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              void file.text().then((txt) => onImportJson(txt));
            }}
          />
        </div>

        <button
          className="btn btn-secondary btn-sm"
          type="button"
          id="btn-projects"
          title={isDirty ? "Simpan perubahan (Ctrl+S)" : "Simpan atau muat rangkaian (Ctrl+S)"}
          onClick={onOpenProjects}
        >
          {isDirty ? <span className="btn-dirty-dot" aria-hidden="true" /> : null}
          <span>Simpan</span>
        </button>
        <button
          className="btn btn-ghost btn-sm"
          type="button"
          id="btn-clear"
          title="Kosongkan papan saat ini"
          onClick={onClearBoard}
        >
          Kosongkan
        </button>
      </div>

      <div className="topbar-group">
        <div className="zoom-group" role="group" aria-label="Kontrol zoom papan">
          <button type="button" id="btn-zoom-out" aria-label="Perkecil" onClick={onZoomOut}>
            −
          </button>
          <button
            type="button"
            id="btn-zoom-reset"
            title="Reset zoom ke 100%"
            onClick={onZoomReset}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" id="btn-zoom-in" aria-label="Perbesar" onClick={onZoomIn}>
            +
          </button>
          <button type="button" id="btn-zoom-fit" title="Tengahkan rangkaian" onClick={onZoomFit}>
            Fit
          </button>
        </div>

        <button
          className="btn btn-secondary btn-sm"
          type="button"
          id="btn-shortcuts"
          title="Panduan pintasan papan (?)"
          aria-label="Panduan pintasan papan"
          onClick={onOpenShortcuts}
        >
          ?
        </button>

        <button
          className="btn btn-secondary btn-sm"
          type="button"
          data-theme-toggle
          aria-pressed={isLight}
          aria-label={isLight ? "Aktifkan tema gelap" : "Aktifkan tema terang"}
          onClick={toggleTheme}
        >
          {isLight ? "Mode Gelap" : "Terang"}
        </button>

        <button
          className="btn btn-secondary btn-sm"
          type="button"
          data-auth-trigger
          aria-label={user ? `Akun ${displayName}` : "Mode Tamu — Masuk atau daftar akun"}
          onClick={onOpenAuthModal}
        >
          {isAuthenticated && user ? (
            <>
              <span className="user-dot" aria-hidden="true" />
              <span>{displayName}</span>
            </>
          ) : (
            "Tamu · Masuk"
          )}
        </button>

        <button
          className="btn btn-secondary btn-sm mobile-drawer-btn"
          type="button"
          id="btn-toggle-inspector"
          onClick={onToggleInspector}
        >
          Nilai &amp; I/O
        </button>
      </div>
    </header>
  );
}
