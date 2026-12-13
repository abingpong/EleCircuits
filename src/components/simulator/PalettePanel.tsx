import { useMemo, useState, type RefObject } from "react";
import { getAccessCounts, isComponentUnlocked } from "../../engine/accessTier";
import { COMPONENTS } from "../../engine/symbols";
import type { CircuitMode, ComponentDef, SubcircuitDef } from "../../types/circuit";
import { SymbolGraphic } from "../symbols/SymbolGraphic";

interface PalettePanelProps {
  activeMode: CircuitMode;
  isOpen: boolean;
  isAuthenticated: boolean;
  customICs: SubcircuitDef[];
  searchInputRef: RefObject<HTMLInputElement | null>;
  onAddComponent: (type: string) => void;
  onAddCustomIC: (def: SubcircuitDef) => void;
  onDeleteCustomIC: (id: string) => void;
  onRequestUnlock: (featureLabel: string) => void;
  onClose: () => void;
}

export function PalettePanel({
  activeMode,
  isOpen,
  isAuthenticated,
  customICs,
  searchInputRef,
  onAddComponent,
  onAddCustomIC,
  onDeleteCustomIC,
  onRequestUnlock,
  onClose,
}: PalettePanelProps) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();

  const accessCounts = useMemo(
    () => getAccessCounts(activeMode, isAuthenticated),
    [activeMode, isAuthenticated]
  );

  const grouped = useMemo(() => {
    const defs = Object.values(COMPONENTS[activeMode]) as ComponentDef[];
    const map = new Map<string, ComponentDef[]>();
    for (const def of defs) {
      if (def.type === "subcircuit") continue;
      if (normalizedQuery) {
        const hay = `${def.name} ${def.type} ${def.category} ${def.prefix}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) continue;
      }
      if (!map.has(def.category)) map.set(def.category, []);
      map.get(def.category)!.push(def);
    }
    return [...map.entries()];
  }, [activeMode, normalizedQuery]);

  const filteredCustomICs = useMemo(() => {
    if (!normalizedQuery) return customICs;
    return customICs.filter((ic) => ic.name.toLowerCase().includes(normalizedQuery));
  }, [customICs, normalizedQuery]);

  return (
    <aside
      id="palette-panel"
      className={`palette-panel${isOpen ? " is-open" : ""}`}
      aria-label="Palet komponen"
    >
      <div className="panel-head">
        <h2>Komponen</h2>
        <button
          className="btn btn-ghost btn-sm mobile-drawer-btn"
          type="button"
          id="btn-close-palette"
          onClick={onClose}
        >
          Tutup
        </button>
      </div>
      <div className="panel-body">
        {!isAuthenticated ? (
          <div className="palette-guest-banner">
            <div>
              <strong>Mode Tamu</strong>
              <span>
                {accessCounts.unlocked}/{accessCounts.total} komponen dasar
              </span>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onRequestUnlock("semua komponen lanjutan")}
            >
              Buka Semua
            </button>
          </div>
        ) : null}

        <div className="palette-search-wrap">
          <input
            ref={searchInputRef}
            id="palette-search"
            type="search"
            className="input palette-search-input"
            placeholder="Cari komponen… ( / )"
            aria-label="Cari komponen di palet"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query ? (
            <button
              type="button"
              className="palette-search-clear"
              aria-label="Bersihkan pencarian"
              onClick={() => setQuery("")}
            >
              ×
            </button>
          ) : null}
        </div>

        <p className="palette-hint">
          Klik atau seret komponen ke papan blueprint.
        </p>

        <div id="palette-groups">
          {grouped.length === 0 && filteredCustomICs.length === 0 ? (
            <p className="palette-hint">Tidak ada komponen yang cocok dengan &quot;{query}&quot;.</p>
          ) : null}

          {grouped.map(([category, items]) => (
            <section key={category} className="palette-group">
              <h3>{category}</h3>
              <div className="palette-grid">
                {items.map((def) => {
                  const unlocked = isComponentUnlocked(activeMode, def.type, isAuthenticated);
                  const vb =
                    def.type === "ground"
                      ? "-34 -26 68 44"
                      : def.type === "net-label"
                        ? "-24 -18 68 36"
                        : def.type === "note"
                          ? "-68 -20 136 40"
                          : def.type === "potentiometer" ||
                              def.type === "npn" ||
                              def.type === "nmos" ||
                              def.type === "regulator-7805"
                            ? "-48 -44 96 88"
                            : def.type === "mux2" ||
                                def.type === "relay" ||
                                def.type === "bridge-rectifier" ||
                                def.type === "timer-555" ||
                                def.type === "transformer"
                              ? "-48 -36 96 76"
                              : def.type === "mux4"
                                ? "-48 -52 96 122"
                                : def.type === "bcd-decoder"
                                  ? "-48 -72 96 144"
                                  : def.type === "decoder3to8" ||
                                      def.type === "comparator4" ||
                                      def.type === "led-bar"
                                    ? "-48 -94 96 170"
                                    : def.type === "alu4"
                                      ? "-48 -114 96 208"
                                      : def.type === "half-adder-ic" ||
                                          def.type === "full-adder-ic" ||
                                          def.type === "opamp" ||
                                          def.type === "sr-latch" ||
                                          def.type === "dff" ||
                                          def.type === "jkff"
                                        ? "-48 -34 96 68"
                                        : def.type === "hex-display" ||
                                            def.type === "counter4" ||
                                            def.type === "shift-reg4"
                                          ? "-48 -50 96 86"
                                          : "-48 -28 96 56";
                  return (
                    <button
                      key={def.type}
                      type="button"
                      className={`palette-item${unlocked ? "" : " is-locked"}`}
                      data-add-type={def.type}
                      draggable={unlocked}
                      title={
                        unlocked
                          ? `Tambah ${def.name}`
                          : `${def.name} — Masuk akun untuk membuka komponen ini`
                      }
                      onDragStart={(e) => {
                        if (!unlocked) {
                          e.preventDefault();
                          return;
                        }
                        e.dataTransfer.setData(
                          "application/x-elecircuits-comp",
                          JSON.stringify({ kind: "builtin", type: def.type })
                        );
                        e.dataTransfer.effectAllowed = "copy";
                      }}
                      onClick={() => {
                        if (unlocked) onAddComponent(def.type);
                        else onRequestUnlock(def.name);
                      }}
                    >
                      {!unlocked ? (
                        <span className="palette-lock-badge" aria-hidden="true">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="4" y="11" width="16" height="10" rx="2" />
                            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                          </svg>
                        </span>
                      ) : null}
                      <svg viewBox={vb} aria-hidden="true">
                        <SymbolGraphic mode={activeMode} type={def.type} props={def.defaults} />
                      </svg>
                      <span>{def.name}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}

          <section className="palette-group">
            <h3>
              Custom IC Saya ({filteredCustomICs.length})
            </h3>
            {!isAuthenticated ? (
              <p className="palette-hint">
                Masuk akun untuk membungkus &amp; menyinkronkan Custom IC di cloud.
              </p>
            ) : filteredCustomICs.length === 0 ? (
              <p className="palette-hint">
                Seleksi ≥2 komponen (Shift+Seret), lalu klik &quot;Bungkus Jadi Custom IC&quot; di panel kanan.
              </p>
            ) : (
              <div className="palette-grid">
                {filteredCustomICs.map((ic) => (
                  <div key={ic.id} className="custom-ic-item">
                    <button
                      type="button"
                      className="palette-item"
                      style={{ width: "100%" }}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          "application/x-elecircuits-comp",
                          JSON.stringify({ kind: "subcircuit", id: ic.id })
                        );
                        e.dataTransfer.effectAllowed = "copy";
                      }}
                      onClick={() => onAddCustomIC(ic)}
                    >
                      <svg viewBox="-64 -48 128 96" aria-hidden="true">
                        <SymbolGraphic
                          mode={activeMode}
                          type="subcircuit"
                          props={{ subcircuit: ic }}
                        />
                      </svg>
                      <span>{ic.name}</span>
                    </button>
                    <button
                      type="button"
                      className="custom-ic-del"
                      title={`Hapus ${ic.name}`}
                      onClick={() => onDeleteCustomIC(ic.id)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </aside>
  );
}
