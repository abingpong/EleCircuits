import { useMemo } from "react";
import { COMPONENTS } from "../../engine/symbols";
import type { CircuitMode, ComponentDef, SubcircuitDef } from "../../types/circuit";
import { SymbolGraphic } from "../symbols/SymbolGraphic";

interface PalettePanelProps {
  activeMode: CircuitMode;
  isOpen: boolean;
  customICs: SubcircuitDef[];
  onAddComponent: (type: string) => void;
  onAddCustomIC: (def: SubcircuitDef) => void;
  onDeleteCustomIC: (id: string) => void;
  onClose: () => void;
}

export function PalettePanel({
  activeMode,
  isOpen,
  customICs,
  onAddComponent,
  onAddCustomIC,
  onDeleteCustomIC,
  onClose,
}: PalettePanelProps) {
  const grouped = useMemo(() => {
    const defs = Object.values(COMPONENTS[activeMode]) as ComponentDef[];
    const map = new Map<string, ComponentDef[]>();
    for (const def of defs) {
      if (def.type === "subcircuit") continue;
      if (!map.has(def.category)) map.set(def.category, []);
      map.get(def.category)!.push(def);
    }
    return [...map.entries()];
  }, [activeMode]);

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
        <p className="palette-hint">Klik komponen untuk menaruh di atas papan blueprint.</p>
        <div id="palette-groups">
          {grouped.map(([category, items]) => (
            <section key={category} className="palette-group">
              <h3>{category}</h3>
              <div className="palette-grid">
                {items.map((def) => {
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
                      className="palette-item"
                      data-add-type={def.type}
                      onClick={() => onAddComponent(def.type)}
                    >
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
            <h3>Custom IC Saya ({customICs.length})</h3>
            {customICs.length === 0 ? (
              <p className="palette-hint">
                Seleksi ≥2 komponen (Shift+Seret), lalu klik &quot;Bungkus Jadi Custom IC&quot; di panel kanan.
              </p>
            ) : (
              <div className="palette-grid">
                {customICs.map((ic) => (
                  <div key={ic.id} className="custom-ic-item">
                    <button
                      type="button"
                      className="palette-item"
                      style={{ width: "100%" }}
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
