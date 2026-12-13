import { useState } from "react";
import {
  computeFlowMetrics,
  computeLdrResistance,
  computeThermistorResistance,
  formatSI,
} from "../../engine/electronicSolver";
import { WIRE_COLORS } from "../../engine/subcircuit";
import { getDef } from "../../engine/symbols";
import { FormulaCard, TheveninFormulaNote } from "./FormulaCard";
import type {
  CircuitComponent,
  CircuitMode,
  ComponentProps,
  ElectronicSolution,
  LedColorKey,
  LogicSolution,
  PendingPin,
  SelectionState,
  TheveninNortonResult,
  Wire,
} from "../../types/circuit";

interface UnitOption {
  label: string;
  scale: number;
}

interface ScaledUnitInputProps {
  labelText: string;
  rawVal: number;
  units: UnitOption[];
  onCommit: (nextValue: number) => void;
}

function ScaledUnitInput({ labelText, rawVal, units, onCommit }: ScaledUnitInputProps) {
  const initialUnit = units.find((u) => Math.abs(rawVal) >= u.scale) || units[units.length - 1];
  const [unitScale, setUnitScale] = useState<number>(initialUnit.scale);
  const [displayNum, setDisplayNum] = useState<string>(() =>
    String(Number((rawVal / initialUnit.scale).toPrecision(4)))
  );

  return (
    <div className="field">
      <label>{labelText}</label>
      <div className="unit-row">
        <input
          className="input mono"
          type="number"
          step="any"
          min="0.001"
          value={displayNum}
          onChange={(e) => {
            const valStr = e.target.value;
            setDisplayNum(valStr);
            const n = Number(valStr);
            if (Number.isFinite(n) && n > 0) {
              onCommit(n * unitScale);
            }
          }}
        />
        <select
          className="select"
          value={String(unitScale)}
          onChange={(e) => {
            const nextScale = Number(e.target.value);
            const currentRaw = (Number(displayNum) || 0) * unitScale;
            setUnitScale(nextScale);
            setDisplayNum(String(Number((currentRaw / nextScale).toPrecision(4))));
          }}
        >
          {units.map((u) => (
            <option key={u.label} value={String(u.scale)}>
              {u.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

interface InspectorPanelProps {
  activeMode: CircuitMode;
  isOpen: boolean;
  components: CircuitComponent[];
  wires: Wire[];
  selection: SelectionState;
  multiSelection: string[];
  elecEval: ElectronicSolution | null;
  logicEval: LogicSolution | null;
  probeMode: boolean;
  probePins: PendingPin[];
  theveninResult: TheveninNortonResult | null;
  onToggleProbeMode: () => void;
  onClearProbe: () => void;
  onUpdateWireColor: (id: string, color: string) => void;
  onCreateSubcircuit: (name: string) => void;
  onUnpackSubcircuit: (id: string) => void;
  onOpenTruthTable: () => void;
  onDuplicateSelection: () => void;
  onAutoAlign: () => void;
  onUpdateCompLabel: (id: string, label: string) => void;
  onUpdateCompProps: (id: string, patch: Partial<ComponentProps>, reEval?: boolean) => void;
  onRotateSelection: () => void;
  onDeleteSelection: () => void;
  onClose: () => void;
}

export function InspectorPanel({
  activeMode,
  isOpen,
  components,
  wires,
  selection,
  multiSelection,
  elecEval,
  logicEval,
  probeMode,
  probePins,
  theveninResult,
  onToggleProbeMode,
  onClearProbe,
  onUpdateWireColor,
  onCreateSubcircuit,
  onUnpackSubcircuit,
  onOpenTruthTable,
  onDuplicateSelection,
  onAutoAlign,
  onUpdateCompLabel,
  onUpdateCompProps,
  onRotateSelection,
  onDeleteSelection,
  onClose,
}: InspectorPanelProps) {
  const [subName, setSubName] = useState("Blok IC 1");
  const selectedWire =
    selection?.kind === "wire" ? wires.find((w) => w.id === selection.id) ?? null : null;
  const selectedComp =
    selection?.kind === "comp" ? components.find((c) => c.id === selection.id) ?? null : null;

  return (
    <aside
      id="inspector-panel"
      className={`inspector-panel${isOpen ? " is-open" : ""}`}
      aria-label="Inspector komponen dan nilai"
    >
      <div className="panel-head">
        <h2>Nilai &amp; Properti</h2>
        <button
          className="btn btn-ghost btn-sm mobile-drawer-btn"
          type="button"
          id="btn-close-inspector"
          onClick={onClose}
        >
          Tutup
        </button>
      </div>
      <div id="inspector-body" className="panel-body">
        {multiSelection.length > 1 ? (
          <>
            <h3>Multi-Seleksi ({multiSelection.length} Komponen)</h3>
            <p className="palette-hint">
              Seret salah satu komponen terpilih untuk menggeser seluruh blok rangkaian bersamaan.
            </p>
            <div className="inspector-actions">
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={onDuplicateSelection}
              >
                Duplikat Blok (Ctrl+D)
              </button>
              <button className="btn btn-secondary btn-sm" type="button" onClick={onAutoAlign}>
                Rapikan Grid
              </button>
              <button
                className="btn btn-danger btn-sm"
                type="button"
                onClick={onDeleteSelection}
              >
                Hapus Terpilih (Del)
              </button>
            </div>
            <div className="thevenin-card">
              <h4>Bungkus Jadi Custom IC</h4>
              <div className="field">
                <label htmlFor="subcircuit-name-input">Nama Blok IC</label>
                <input
                  id="subcircuit-name-input"
                  className="input mono"
                  type="text"
                  maxLength={28}
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                />
              </div>
              <button
                id="btn-create-subcircuit"
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={() => onCreateSubcircuit(subName)}
              >
                Bungkus Jadi Custom IC
              </button>
            </div>
          </>
        ) : selectedWire ? (
          <>
            <h3>Kabel Sambungan</h3>
            <p className="palette-hint">
              {components.find((c) => c.id === selectedWire.fromComp)?.label || "?"} (
              {selectedWire.fromPin}) →{" "}
              {components.find((c) => c.id === selectedWire.toComp)?.label || "?"} (
              {selectedWire.toPin})
            </p>
            <dl className="readout-grid" id="live-readout-grid">
              {activeMode === "electronic" ? (
                <>
                  <div className="readout-card">
                    <dt>Arus Kabel</dt>
                    <dd className="dd-current">
                      {formatSI(elecEval?.wireCurrents.get(selectedWire.id)?.absCurrent || 0, "A")}
                    </dd>
                  </div>
                  <div className="readout-card">
                    <dt>Intensitas</dt>
                    <dd>
                      {(() => {
                        const absI = elecEval?.wireCurrents.get(selectedWire.id)?.absCurrent || 0;
                        if (absI < 1e-6) return "Nol";
                        const tier = computeFlowMetrics(absI).tier;
                        return tier === "low" ? "Arus Kecil" : tier === "medium" ? "Arus Sedang" : "Arus Besar";
                      })()}
                    </dd>
                  </div>
                  <div className="readout-card">
                    <dt>Arah</dt>
                    <dd>
                      {(elecEval?.wireCurrents.get(selectedWire.id)?.direction || 1) > 0
                        ? "Pin 1 → Pin 2"
                        : "Pin 2 → Pin 1"}
                    </dd>
                  </div>
                </>
              ) : (
                <div className="readout-card">
                  <dt>Sinyal Logika</dt>
                  <dd className={logicEval?.wireValues.get(selectedWire.id) === 1 ? "dd-high" : ""}>
                    {logicEval?.wireValues.get(selectedWire.id) === 1
                      ? "1 (HIGH)"
                      : logicEval?.wireValues.get(selectedWire.id) === 0
                        ? "0 (LOW)"
                        : "—"}
                  </dd>
                </div>
              )}
            </dl>
            <div className="field">
              <label>Warna Kabel</label>
              <div className="wire-color-swatches">
                {WIRE_COLORS.map((wc) => {
                  const active = (selectedWire.color || "") === wc.hex;
                  return (
                    <button
                      key={wc.id}
                      type="button"
                      className={`wire-swatch${active ? " is-active" : ""}`}
                      title={wc.label}
                      aria-label={wc.label}
                      style={{ background: wc.hex || "var(--wire-idle)" }}
                      onClick={() => onUpdateWireColor(selectedWire.id, wc.hex)}
                    />
                  );
                })}
              </div>
            </div>
            <button
              className="btn btn-danger btn-sm"
              type="button"
              onClick={onDeleteSelection}
            >
              Hapus Kabel (Del)
            </button>
          </>
        ) : selectedComp ? (
          (() => {
            const def = getDef(activeMode, selectedComp.type);
            const props = selectedComp.props || {};
            const st = activeMode === "electronic" ? elecEval?.compStates.get(selectedComp.id) : null;
            const logicVal = activeMode === "logic" ? logicEval?.compValues.get(selectedComp.id) : null;

            return (
              <>
                <h3>{def?.name || selectedComp.type}</h3>

                {st?.overpower || st?.overcurrent ? (
                  <div className="overrating-banner" role="alert">
                    {st.overcurrent
                      ? `⚠ Arus berlebih (${formatSI(Math.abs(st.current), "A")} > batas)!`
                      : `⚠ Over-power / panas (${formatSI(st.power, "W")} > batas ${formatSI(st.ratedPower || 0.25, "W")})!`}
                  </div>
                ) : null}

                <div className="field">
                  <label>Label Komponen</label>
                  <input
                    className="input mono"
                    type="text"
                    value={selectedComp.label || ""}
                    onChange={(e) => onUpdateCompLabel(selectedComp.id, e.target.value)}
                  />
                </div>

                {activeMode === "electronic" ? (
                  <>
                    {selectedComp.type === "dc-source" ? (
                      <div className="field">
                        <label>Tegangan Sumber (V)</label>
                        <input
                          className="input mono"
                          type="number"
                          min={0}
                          max={60}
                          step={0.5}
                          value={props.voltage ?? 9}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(60, Number(e.target.value) || 0));
                            onUpdateCompProps(selectedComp.id, { voltage: val });
                          }}
                        />
                        <input
                          type="range"
                          min={0}
                          max={36}
                          step={0.5}
                          value={Math.min(36, props.voltage ?? 9)}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(60, Number(e.target.value)));
                            onUpdateCompProps(selectedComp.id, { voltage: val });
                          }}
                        />
                      </div>
                    ) : null}

                    {selectedComp.type === "ac-source" ? (
                      <>
                        <div className="field">
                          <label>Amplitudo Puncak (Vp)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={0.5}
                            max={60}
                            step={0.5}
                            value={props.amplitude ?? 9}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                amplitude: Math.max(0.5, Math.min(60, Number(e.target.value) || 9)),
                              })
                            }
                          />
                        </div>
                        <div className="field">
                          <label>Frekuensi AC (Hz)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={0.1}
                            max={20}
                            step={0.1}
                            value={props.freq ?? 1}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                freq: Math.max(0.1, Math.min(20, Number(e.target.value) || 1)),
                              })
                            }
                          />
                        </div>
                        <div className="field">
                          <label>Bentuk Gelombang</label>
                          <select
                            className="select"
                            value={props.waveform || "sine"}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                waveform: e.target.value as "sine" | "square" | "triangle",
                              })
                            }
                          >
                            <option value="sine">Sinus</option>
                            <option value="square">Kotak</option>
                            <option value="triangle">Segitiga</option>
                          </select>
                        </div>
                        <div className="field">
                          <label>Offset DC (V)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={-24}
                            max={24}
                            step={0.5}
                            value={props.dcOffset ?? 0}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                dcOffset: Math.max(-24, Math.min(24, Number(e.target.value) || 0)),
                              })
                            }
                          />
                        </div>
                      </>
                    ) : null}

                    {selectedComp.type === "current-source" ? (
                      <ScaledUnitInput
                        key={`${selectedComp.id}-isrc`}
                        labelText="Arus Sumber (I)"
                        rawVal={props.current ?? 0.02}
                        units={[
                          { label: "A", scale: 1 },
                          { label: "mA", scale: 1e-3 },
                        ]}
                        onCommit={(nextI) =>
                          onUpdateCompProps(selectedComp.id, { current: Math.min(5, nextI) })
                        }
                      />
                    ) : null}

                    {selectedComp.type === "resistor" || selectedComp.type === "lamp" ? (
                      <>
                        <ScaledUnitInput
                          key={`${selectedComp.id}-r`}
                          labelText={
                            selectedComp.type === "lamp" ? "Hambatan Filamen" : "Nilai Hambatan"
                          }
                          rawVal={props.resistance ?? (selectedComp.type === "lamp" ? 120 : 330)}
                          units={[
                            { label: "MΩ", scale: 1e6 },
                            { label: "kΩ", scale: 1e3 },
                            { label: "Ω", scale: 1 },
                          ]}
                          onCommit={(nextR) =>
                            onUpdateCompProps(selectedComp.id, { resistance: nextR })
                          }
                        />
                        {selectedComp.type === "resistor" ? (
                          <div className="field">
                            <label>Batas Daya (Rating)</label>
                            <div className="inspector-actions">
                              {[0.25, 0.5, 1, 5].map((w) => (
                                <button
                                  key={w}
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  aria-pressed={(props.maxPower ?? 0.25) === w}
                                  onClick={() =>
                                    onUpdateCompProps(selectedComp.id, { maxPower: w })
                                  }
                                >
                                  {w}W
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </>
                    ) : null}

                    {selectedComp.type === "capacitor" ? (
                      <ScaledUnitInput
                        key={`${selectedComp.id}-c`}
                        labelText="Kapasitansi"
                        rawVal={props.capacitance ?? 100e-6}
                        units={[
                          { label: "mF", scale: 1e-3 },
                          { label: "µF", scale: 1e-6 },
                        ]}
                        onCommit={(nextC) =>
                          onUpdateCompProps(selectedComp.id, { capacitance: nextC })
                        }
                      />
                    ) : null}

                    {selectedComp.type === "inductor" ? (
                      <ScaledUnitInput
                        key={`${selectedComp.id}-l`}
                        labelText="Induktansi"
                        rawVal={props.inductance ?? 0.1}
                        units={[
                          { label: "H", scale: 1 },
                          { label: "mH", scale: 1e-3 },
                          { label: "µH", scale: 1e-6 },
                        ]}
                        onCommit={(nextL) =>
                          onUpdateCompProps(selectedComp.id, { inductance: nextL })
                        }
                      />
                    ) : null}

                    {selectedComp.type === "potentiometer" ? (
                      <>
                        <ScaledUnitInput
                          key={`${selectedComp.id}-pot`}
                          labelText="Hambatan Total"
                          rawVal={props.resistance ?? 1000}
                          units={[
                            { label: "MΩ", scale: 1e6 },
                            { label: "kΩ", scale: 1e3 },
                            { label: "Ω", scale: 1 },
                          ]}
                          onCommit={(nextR) =>
                            onUpdateCompProps(selectedComp.id, { resistance: nextR })
                          }
                        />
                        <div className="field">
                          <label>Posisi Wiper ({props.wiper ?? 50}%)</label>
                          <input
                            type="range"
                            min={1}
                            max={99}
                            step={1}
                            value={props.wiper ?? 50}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, { wiper: Number(e.target.value) })
                            }
                          />
                        </div>
                      </>
                    ) : null}

                    {selectedComp.type === "fuse" ? (
                      <>
                        <ScaledUnitInput
                          key={`${selectedComp.id}-fuse`}
                          labelText="Batas Arus Sekering"
                          rawVal={props.maxCurrent ?? 0.5}
                          units={[
                            { label: "A", scale: 1 },
                            { label: "mA", scale: 1e-3 },
                          ]}
                          onCommit={(nextMax) =>
                            onUpdateCompProps(selectedComp.id, { maxCurrent: nextMax })
                          }
                        />
                        {props.blown ? (
                          <button
                            className="btn btn-secondary btn-sm"
                            type="button"
                            onClick={() =>
                              onUpdateCompProps(selectedComp.id, { blown: false })
                            }
                          >
                            Ganti Sekering (Reset)
                          </button>
                        ) : null}
                      </>
                    ) : null}

                    {selectedComp.type === "led" ? (
                      <>
                        <div className="field">
                          <label>Tegangan Maju Vf (V)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={0.5}
                            max={5}
                            step={0.1}
                            value={props.forwardVoltage ?? 2.0}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                forwardVoltage: Math.max(0.5, Number(e.target.value) || 2),
                              })
                            }
                          />
                        </div>
                        <div className="field">
                          <label>Warna LED</label>
                          <select
                            className="select"
                            value={props.color || "amber"}
                            onChange={(e) =>
                              onUpdateCompProps(
                                selectedComp.id,
                                { color: e.target.value as LedColorKey },
                                false
                              )
                            }
                          >
                            <option value="amber">Kuning / Amber</option>
                            <option value="red">Merah</option>
                            <option value="green">Hijau</option>
                            <option value="blue">Biru</option>
                          </select>
                        </div>
                      </>
                    ) : null}

                    {selectedComp.type === "diode" ? (
                      <div className="field">
                        <label>Tegangan Maju Vf (V)</label>
                        <input
                          className="input mono"
                          type="number"
                          min={0.1}
                          max={3}
                          step={0.1}
                          value={props.forwardVoltage ?? 0.7}
                          onChange={(e) =>
                            onUpdateCompProps(selectedComp.id, {
                              forwardVoltage: Math.max(0.1, Number(e.target.value) || 0.7),
                            })
                          }
                        />
                      </div>
                    ) : null}

                    {selectedComp.type === "zener" ? (
                      <>
                        <div className="field">
                          <label>Tegangan Zener Vz (V)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={1.8}
                            max={30}
                            step={0.1}
                            value={props.zenerVoltage ?? 5.1}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                zenerVoltage: Math.max(1.8, Math.min(30, Number(e.target.value) || 5.1)),
                              })
                            }
                          />
                        </div>
                        <div className="field">
                          <label>Tegangan Maju Vf (V)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={0.2}
                            max={2}
                            step={0.1}
                            value={props.forwardVoltage ?? 0.7}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                forwardVoltage: Math.max(0.2, Number(e.target.value) || 0.7),
                              })
                            }
                          />
                        </div>
                      </>
                    ) : null}

                    {selectedComp.type === "npn" ? (
                      <div className="field">
                        <label>Penguatan Arus (β / hFE)</label>
                        <input
                          className="input mono"
                          type="number"
                          min={10}
                          max={400}
                          step={10}
                          value={props.beta ?? 100}
                          onChange={(e) =>
                            onUpdateCompProps(selectedComp.id, {
                              beta: Math.max(10, Math.min(400, Number(e.target.value) || 100)),
                            })
                          }
                        />
                      </div>
                    ) : null}

                    {selectedComp.type === "nmos" ? (
                      <>
                        <div className="field">
                          <label>Tegangan Ambang Vth (V)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={0.5}
                            max={10}
                            step={0.1}
                            value={props.vth ?? 2.0}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                vth: Math.max(0.5, Math.min(10, Number(e.target.value) || 2.0)),
                              })
                            }
                          />
                        </div>
                        <div className="field">
                          <label>Rds(on) (Ω)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={0.05}
                            max={50}
                            step={0.1}
                            value={props.rdsOn ?? 1.0}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                rdsOn: Math.max(0.05, Math.min(50, Number(e.target.value) || 1.0)),
                              })
                            }
                          />
                        </div>
                      </>
                    ) : null}

                    {selectedComp.type === "opamp" ? (
                      <>
                        <div className="field">
                          <label>Open-Loop Gain (Av)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={10}
                            max={100000}
                            step={100}
                            value={props.gain ?? 1000}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                gain: Math.max(10, Math.min(100000, Number(e.target.value) || 1000)),
                              })
                            }
                          />
                        </div>
                        <div className="field">
                          <label>Tegangan Saturasi ±Vsat (V)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={1}
                            max={36}
                            step={0.5}
                            value={props.vSat ?? 12}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                vSat: Math.max(1, Math.min(36, Number(e.target.value) || 12)),
                              })
                            }
                          />
                        </div>
                      </>
                    ) : null}

                    {selectedComp.type === "switch" ? (
                      <button
                        className="btn btn-secondary"
                        type="button"
                        onClick={() =>
                          onUpdateCompProps(selectedComp.id, {
                            closed: !(props.closed !== false),
                          })
                        }
                      >
                        {props.closed !== false
                          ? "Status: Tertutup (ON)"
                          : "Status: Terbuka (OFF)"}
                      </button>
                    ) : null}

                    {selectedComp.type === "push-button" ? (
                      <p className="palette-hint">
                        Tahan klik ikon tombol di kanvas untuk menekan sesaat (Momentary).
                      </p>
                    ) : null}

                    {selectedComp.type === "buzzer" ? (
                      <>
                        <div className="field">
                          <label>Frekuensi Nada (Hz)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={150}
                            max={2400}
                            step={20}
                            value={props.freq ?? 880}
                            onChange={(e) =>
                              onUpdateCompProps(
                                selectedComp.id,
                                { freq: Math.max(150, Math.min(2400, Number(e.target.value) || 880)) },
                                false
                              )
                            }
                          />
                        </div>
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          onClick={() =>
                            onUpdateCompProps(selectedComp.id, { muted: !props.muted }, false)
                          }
                        >
                          {props.muted ? "Audio: Dibisukan" : "Audio: Aktif"}
                        </button>
                      </>
                    ) : null}

                    {selectedComp.type === "relay" ? (
                      <>
                        <ScaledUnitInput
                          key={`${selectedComp.id}-rcoil`}
                          labelText="Hambatan Koil"
                          rawVal={props.coilResistance ?? 200}
                          units={[
                            { label: "kΩ", scale: 1e3 },
                            { label: "Ω", scale: 1 },
                          ]}
                          onCommit={(nextR) =>
                            onUpdateCompProps(selectedComp.id, { coilResistance: nextR })
                          }
                        />
                        <div className="field">
                          <label>Tegangan Aktif Koil (V)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={0.5}
                            max={24}
                            step={0.5}
                            value={props.pullInVoltage ?? 4.0}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                pullInVoltage: Math.max(0.5, Number(e.target.value) || 4.0),
                              })
                            }
                          />
                        </div>
                      </>
                    ) : null}

                    {selectedComp.type === "dc-motor" ? (
                      <>
                        <ScaledUnitInput
                          key={`${selectedComp.id}-rmotor`}
                          labelText="Hambatan Jangkar"
                          rawVal={props.resistance ?? 12}
                          units={[{ label: "Ω", scale: 1 }]}
                          onCommit={(nextR) =>
                            onUpdateCompProps(selectedComp.id, { resistance: Math.max(0.5, nextR) })
                          }
                        />
                        <div className="field">
                          <label>Tegangan Nominal (V)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={1}
                            max={36}
                            step={1}
                            value={props.nominalVoltage ?? 9}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                nominalVoltage: Math.max(1, Number(e.target.value) || 9),
                              })
                            }
                          />
                        </div>
                      </>
                    ) : null}

                    {selectedComp.type === "ldr" ? (
                      <div className="field">
                        <label>
                          Intensitas Cahaya ({props.lightLevel ?? 50}% →{" "}
                          {formatSI(computeLdrResistance(props.lightLevel), "Ω")})
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={props.lightLevel ?? 50}
                          onChange={(e) =>
                            onUpdateCompProps(selectedComp.id, {
                              lightLevel: Number(e.target.value),
                            })
                          }
                        />
                      </div>
                    ) : null}

                    {selectedComp.type === "thermistor" ? (
                      <div className="field">
                        <label>
                          Suhu NTC ({props.temperature ?? 25}°C →{" "}
                          {formatSI(computeThermistorResistance(props.temperature, props.resistance), "Ω")})
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={120}
                          step={5}
                          value={props.temperature ?? 25}
                          onChange={(e) =>
                            onUpdateCompProps(selectedComp.id, {
                              temperature: Number(e.target.value),
                            })
                          }
                        />
                      </div>
                    ) : null}

                    {selectedComp.type === "regulator-7805" ? (
                      <>
                        <div className="field">
                          <label>Tegangan Keluaran (Vout)</label>
                          <div className="inspector-actions">
                            {[3.3, 5, 9, 12].map((v) => (
                              <button
                                key={v}
                                type="button"
                                className="btn btn-secondary btn-sm"
                                aria-pressed={(props.vOut ?? 5) === v}
                                onClick={() => onUpdateCompProps(selectedComp.id, { vOut: v })}
                              >
                                {v}V
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="field">
                          <label>Tegangan Dropout (V)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={0.2}
                            max={5}
                            step={0.1}
                            value={props.dropout ?? 2}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                dropout: Math.max(0.2, Math.min(5, Number(e.target.value) || 2)),
                              })
                            }
                          />
                        </div>
                      </>
                    ) : null}

                    {selectedComp.type === "transformer" ? (
                      <div className="field">
                        <label>Rasio Lilitan (Ns / Np)</label>
                        <input
                          className="input mono"
                          type="number"
                          min={0.05}
                          max={10}
                          step={0.05}
                          value={props.turnsRatio ?? 0.5}
                          onChange={(e) =>
                            onUpdateCompProps(selectedComp.id, {
                              turnsRatio: Math.max(0.05, Math.min(10, Number(e.target.value) || 0.5)),
                            })
                          }
                        />
                      </div>
                    ) : null}

                    {selectedComp.type === "timer-555" ? (
                      <>
                        <div className="field">
                          <label>Mode Kerja 555</label>
                          <select
                            className="select"
                            value={props.timerMode || "astable"}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                timerMode: e.target.value as "astable" | "monostable",
                              })
                            }
                          >
                            <option value="astable">Astable (Osilator)</option>
                            <option value="monostable">Monostable (Pemicu TRG)</option>
                          </select>
                        </div>
                        <div className="field">
                          <label>Frekuensi Pulsa (Hz)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={0.2}
                            max={20}
                            step={0.2}
                            value={props.freq ?? 2}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, {
                                freq: Math.max(0.2, Math.min(20, Number(e.target.value) || 2)),
                              })
                            }
                          />
                        </div>
                        <div className="field">
                          <label>Duty Cycle ({props.duty ?? 50}%)</label>
                          <input
                            type="range"
                            min={10}
                            max={90}
                            step={5}
                            value={props.duty ?? 50}
                            onChange={(e) =>
                              onUpdateCompProps(selectedComp.id, { duty: Number(e.target.value) })
                            }
                          />
                        </div>
                      </>
                    ) : null}
                  </>
                ) : (
                  <>
                    {selectedComp.type === "switch" ? (
                      <button
                        className="btn btn-secondary"
                        type="button"
                        onClick={() =>
                          onUpdateCompProps(selectedComp.id, { value: props.value ? 0 : 1 })
                        }
                      >
                        {props.value ? "Nilai Input: 1 (HIGH)" : "Nilai Input: 0 (LOW)"}
                      </button>
                    ) : null}

                    {selectedComp.type === "clock" ? (
                      <div className="field">
                        <label>Frekuensi Clock (Hz)</label>
                        <input
                          className="input mono"
                          type="number"
                          min={0.2}
                          max={5}
                          step={0.2}
                          value={props.freq || 1}
                          onChange={(e) =>
                            onUpdateCompProps(
                              selectedComp.id,
                              { freq: Math.max(0.2, Math.min(5, Number(e.target.value) || 1)) },
                              false
                            )
                          }
                        />
                      </div>
                    ) : null}
                  </>
                )}

                {selectedComp.type === "net-label" ? (
                  <>
                    <div className="field">
                      <label>Nama Net (Kabel Virtual)</label>
                      <input
                        className="input mono"
                        type="text"
                        maxLength={12}
                        value={props.netName || "VCC"}
                        onChange={(e) =>
                          onUpdateCompProps(selectedComp.id, {
                            netName: e.target.value.toUpperCase(),
                          })
                        }
                      />
                    </div>
                    <div className="inspector-actions">
                      {["VCC", "GND", "CLK", "SIG"].map((nm) => (
                        <button
                          key={nm}
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onUpdateCompProps(selectedComp.id, { netName: nm })}
                        >
                          {nm}
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}

                {selectedComp.type === "note" ? (
                  <>
                    <div className="field">
                      <label>Teks Anotasi / Judul Blok</label>
                      <input
                        className="input"
                        type="text"
                        maxLength={48}
                        value={props.text || ""}
                        onChange={(e) =>
                          onUpdateCompProps(selectedComp.id, { text: e.target.value }, false)
                        }
                      />
                    </div>
                    <div className="field">
                      <label>Gaya Anotasi</label>
                      <select
                        className="select"
                        value={props.noteStyle || "label"}
                        onChange={(e) =>
                          onUpdateCompProps(
                            selectedComp.id,
                            { noteStyle: e.target.value as "label" | "box" },
                            false
                          )
                        }
                      >
                        <option value="label">Label Teks</option>
                        <option value="box">Kotak Blok Area</option>
                      </select>
                    </div>
                    {props.noteStyle === "box" ? (
                      <div className="readout-grid">
                        <div className="field">
                          <label>Lebar</label>
                          <input
                            className="input mono"
                            type="number"
                            min={120}
                            max={640}
                            step={20}
                            value={props.noteWidth ?? 220}
                            onChange={(e) =>
                              onUpdateCompProps(
                                selectedComp.id,
                                { noteWidth: Number(e.target.value) || 220 },
                                false
                              )
                            }
                          />
                        </div>
                        <div className="field">
                          <label>Tinggi</label>
                          <input
                            className="input mono"
                            type="number"
                            min={80}
                            max={480}
                            step={20}
                            value={props.noteHeight ?? 140}
                            onChange={(e) =>
                              onUpdateCompProps(
                                selectedComp.id,
                                { noteHeight: Number(e.target.value) || 140 },
                                false
                              )
                            }
                          />
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : null}

                {selectedComp.type === "subcircuit" && props.subcircuit ? (
                  <div className="thevenin-card">
                    <h4>Custom IC ({props.subcircuit.name})</h4>
                    <p className="palette-hint">
                      {props.subcircuit.components.length} komponen · {props.subcircuit.pins.length} pin I/O
                    </p>
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      onClick={() => onUnpackSubcircuit(selectedComp.id)}
                    >
                      Bongkar IC ke Kanvas
                    </button>
                  </div>
                ) : null}

                <dl className="readout-grid" id="live-readout-grid">
                  {activeMode === "electronic" ? (
                    <>
                      <div className="readout-card">
                        <dt>Tegangan ΔV</dt>
                        <dd className="dd-voltage">
                          {formatSI(Math.abs(st?.voltageDrop || 0), "V")}
                        </dd>
                      </div>
                      <div className="readout-card">
                        <dt>Arus I</dt>
                        <dd className="dd-current">
                          {formatSI(Math.abs(st?.current || 0), "A")}
                        </dd>
                      </div>
                      <div className="readout-card">
                        <dt>Daya P</dt>
                        <dd>{formatSI(st?.power || 0, "W")}</dd>
                      </div>
                      {selectedComp.type === "capacitor" ? (
                        <div className="readout-card">
                          <dt>Muatan Vc</dt>
                          <dd className="dd-voltage">{formatSI(st?.capVoltage || 0, "V")}</dd>
                        </div>
                      ) : null}
                      {selectedComp.type === "inductor" ? (
                        <div className="readout-card">
                          <dt>Arus IL</dt>
                          <dd className="dd-current">{formatSI(st?.indCurrent || 0, "A")}</dd>
                        </div>
                      ) : null}
                      {selectedComp.type === "potentiometer" ? (
                        <div className="readout-card">
                          <dt>Tegangan Wiper</dt>
                          <dd className="dd-voltage">{formatSI(st?.wiperVoltage || 0, "V")}</dd>
                        </div>
                      ) : null}
                      {selectedComp.type === "fuse" ? (
                        <div className="readout-card">
                          <dt>Kondisi</dt>
                          <dd>{props.blown || st?.blown ? "Putus!" : "Utuh"}</dd>
                        </div>
                      ) : null}
                      {selectedComp.type === "led" ? (
                        <div className="readout-card">
                          <dt>Kondisi</dt>
                          <dd>
                            {st?.overcurrent ? "Berlebih!" : st?.conducting ? "Menyala" : "Padam"}
                          </dd>
                        </div>
                      ) : null}
                      {st?.region ? (
                        <div className="readout-card">
                          <dt>Mode Kerja</dt>
                          <dd>{st.region}</dd>
                        </div>
                      ) : null}
                      {st?.extraVoltage !== undefined ? (
                        <div className="readout-card">
                          <dt>
                            {selectedComp.type === "npn"
                              ? "Vbe"
                              : selectedComp.type === "nmos"
                                ? "Vgs"
                                : "ΔVin"}
                          </dt>
                          <dd className="dd-voltage">{formatSI(st.extraVoltage, "V")}</dd>
                        </div>
                      ) : null}
                    </>
                  ) : selectedComp.type === "half-adder-ic" || selectedComp.type === "full-adder-ic" ? (
                    <>
                      <div className="readout-card">
                        <dt>SUM (S)</dt>
                        <dd
                          className={
                            logicEval?.pinValues.get(selectedComp.id + ":sum") === 1 ? "dd-high" : ""
                          }
                        >
                          {logicEval?.pinValues.get(selectedComp.id + ":sum") ?? "—"}
                        </dd>
                      </div>
                      <div className="readout-card">
                        <dt>CARRY (C)</dt>
                        <dd
                          className={
                            logicEval?.pinValues.get(selectedComp.id + ":cout") === 1 ? "dd-high" : ""
                          }
                        >
                          {logicEval?.pinValues.get(selectedComp.id + ":cout") ?? "—"}
                        </dd>
                      </div>
                    </>
                  ) : selectedComp.type === "sr-latch" ||
                    selectedComp.type === "dff" ||
                    selectedComp.type === "jkff" ? (
                    <>
                      <div className="readout-card">
                        <dt>Q</dt>
                        <dd
                          className={
                            logicEval?.pinValues.get(selectedComp.id + ":q") === 1 ? "dd-high" : ""
                          }
                        >
                          {logicEval?.pinValues.get(selectedComp.id + ":q") ?? "0"}
                        </dd>
                      </div>
                      <div className="readout-card">
                        <dt>Q̅</dt>
                        <dd
                          className={
                            logicEval?.pinValues.get(selectedComp.id + ":qn") === 1 ? "dd-high" : ""
                          }
                        >
                          {logicEval?.pinValues.get(selectedComp.id + ":qn") ?? "1"}
                        </dd>
                      </div>
                    </>
                  ) : selectedComp.type === "counter4" || selectedComp.type === "shift-reg4" ? (
                    <div className="readout-card">
                      <dt>{selectedComp.type === "shift-reg4" ? "Isi Register" : "Hitungan (4-Bit)"}</dt>
                      <dd className="dd-high">
                        {(() => {
                          const c = (selectedComp.props.count ?? 0) & 0xf;
                          return selectedComp.type === "shift-reg4"
                            ? `${c.toString(2).padStart(4, "0")} (0x${c.toString(16).toUpperCase()})`
                            : `0x${c.toString(16).toUpperCase()} (${c})`;
                        })()}
                      </dd>
                    </div>
                  ) : selectedComp.type === "hex-display" ? (
                    <div className="readout-card">
                      <dt>Nilai Hex</dt>
                      <dd className="dd-high">
                        {(() => {
                          const d3 = logicEval?.pinValues.get(selectedComp.id + ":d3") ?? null;
                          const d2 = logicEval?.pinValues.get(selectedComp.id + ":d2") ?? null;
                          const d1 = logicEval?.pinValues.get(selectedComp.id + ":d1") ?? null;
                          const d0 = logicEval?.pinValues.get(selectedComp.id + ":d0") ?? null;
                          if (d3 === null && d2 === null && d1 === null && d0 === null) return "—";
                          const num = (d3 ? 8 : 0) + (d2 ? 4 : 0) + (d1 ? 2 : 0) + (d0 ? 1 : 0);
                          return `0x${num.toString(16).toUpperCase()} (${num})`;
                        })()}
                      </dd>
                    </div>
                  ) : selectedComp.type === "comparator4" ? (
                    <div className="readout-card">
                      <dt>Perbandingan</dt>
                      <dd className="dd-high">
                        {logicEval?.pinValues.get(selectedComp.id + ":gt") === 1
                          ? "A > B"
                          : logicEval?.pinValues.get(selectedComp.id + ":eq") === 1
                            ? "A = B"
                            : logicEval?.pinValues.get(selectedComp.id + ":lt") === 1
                              ? "A < B"
                              : "—"}
                      </dd>
                    </div>
                  ) : selectedComp.type === "alu4" ? (
                    <>
                      <div className="readout-card">
                        <dt>Hasil R[3:0]</dt>
                        <dd className="dd-high">
                          {(() => {
                            const bits = [3, 2, 1, 0].map(
                              (i) => logicEval?.pinValues.get(selectedComp.id + ":r" + i) ?? null
                            );
                            if (bits.every((b) => b === null)) return "—";
                            const num =
                              (bits[0] ? 8 : 0) +
                              (bits[1] ? 4 : 0) +
                              (bits[2] ? 2 : 0) +
                              (bits[3] ? 1 : 0);
                            return `${bits.map((b) => (b ? "1" : "0")).join("")} (${num})`;
                          })()}
                        </dd>
                      </div>
                      <div className="readout-card">
                        <dt>Carry / Zero</dt>
                        <dd>
                          C={logicEval?.pinValues.get(selectedComp.id + ":cout") ?? "—"} · Z=
                          {logicEval?.pinValues.get(selectedComp.id + ":zero") ?? "—"}
                        </dd>
                      </div>
                    </>
                  ) : selectedComp.type === "led-bar" ? (
                    <div className="readout-card">
                      <dt>Pola Bar 8-Bit</dt>
                      <dd className="dd-high">
                        {[7, 6, 5, 4, 3, 2, 1, 0]
                          .map((i) => logicEval?.pinValues.get(selectedComp.id + ":d" + i) ?? "0")
                          .join("")}
                      </dd>
                    </div>
                  ) : (
                    <div className="readout-card">
                      <dt>Keluaran</dt>
                      <dd className={logicVal === 1 ? "dd-high" : ""}>
                        {logicVal === 1 ? "1 (HIGH)" : logicVal === 0 ? "0 (LOW)" : "—"}
                      </dd>
                    </div>
                  )}
                </dl>

                <FormulaCard
                  activeMode={activeMode}
                  comp={selectedComp}
                  elecState={st ?? undefined}
                  components={components}
                />

                <div className="inspector-actions">
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={onRotateSelection}
                  >
                    Putar 90° (R)
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    type="button"
                    onClick={onDeleteSelection}
                  >
                    Hapus (Del)
                  </button>
                </div>
              </>
            );
          })()
        ) : (
          <>
            <h3>
              {activeMode === "electronic"
                ? "Ringkasan Rangkaian Elektronika"
                : "Status Input & Output Logika"}
            </h3>

            {activeMode === "electronic" ? (
              <>
                <dl className="readout-grid" id="live-summary-grid">
                  <div className="readout-card">
                    <dt>Komponen</dt>
                    <dd>{components.length}</dd>
                  </div>
                  <div className="readout-card">
                    <dt>Kabel</dt>
                    <dd>{wires.length}</dd>
                  </div>
                  <div className="readout-card">
                    <dt>Daya Sumber</dt>
                    <dd className="dd-voltage">{formatSI(elecEval?.totalPower || 0, "W")}</dd>
                  </div>
                  <div className="readout-card">
                    <dt>Arus Maks</dt>
                    <dd className="dd-current">{formatSI(elecEval?.maxCurrent || 0, "A")}</dd>
                  </div>
                </dl>

                <div className="power-balance-card">
                  <h4>Neraca Daya</h4>
                  <div className="power-balance-row">
                    <span>Suplai Sumber</span>
                    <span className="dd-voltage">{formatSI(elecEval?.suppliedPower || 0, "W")}</span>
                  </div>
                  <div className="power-balance-row">
                    <span>Diserap Beban</span>
                    <span className="dd-current">{formatSI(elecEval?.absorbedPower || 0, "W")}</span>
                  </div>
                </div>

                <div className="thevenin-card">
                  <h4>Probe ΔV &amp; Thevenin / Norton</h4>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    aria-pressed={probeMode}
                    onClick={onToggleProbeMode}
                  >
                    {probeMode ? "Matikan Mode Probe" : "Aktifkan Probe 2-Titik (P)"}
                  </button>
                  {theveninResult ? (
                    <>
                      <p className="palette-hint">
                        {theveninResult.pinALabel} → {theveninResult.pinBLabel}
                      </p>
                      <dl className="readout-grid">
                        <div className="readout-card">
                          <dt>ΔV / Vth</dt>
                          <dd className="dd-voltage">{formatSI(theveninResult.vTh, "V")}</dd>
                        </div>
                        <div className="readout-card">
                          <dt>Rth</dt>
                          <dd>
                            {theveninResult.isOpenCircuit || theveninResult.rTh === null
                              ? "∞ Ω"
                              : formatSI(theveninResult.rTh, "Ω")}
                          </dd>
                        </div>
                        <div className="readout-card">
                          <dt>I Norton</dt>
                          <dd className="dd-current">
                            {theveninResult.iNorton !== null
                              ? formatSI(theveninResult.iNorton, "A")
                              : "—"}
                          </dd>
                        </div>
                      </dl>
                      <button
                        className="btn btn-ghost btn-sm"
                        type="button"
                        onClick={onClearProbe}
                      >
                        Reset Probe
                      </button>
                      <TheveninFormulaNote res={theveninResult} />
                    </>
                  ) : (
                    <p className="palette-hint">
                      {probePins.length === 1
                        ? "Pin A (+) dipilih. Klik 1 pin lain untuk B (−)."
                        : "Klik tombol Probe lalu klik 2 pin di papan untuk membaca ΔV, Vth, Rth & IN."}
                    </p>
                  )}
                </div>

                <p className="palette-hint">
                  Klik komponen atau kabel di papan blueprint untuk mengubah nilainya dan membaca
                  tegangan (V), arus (I), dan daya (P).
                </p>
              </>
            ) : (
              <>
                <table className="io-table">
                  <thead>
                    <tr>
                      <th>Pin / Nama</th>
                      <th>Jenis</th>
                      <th>Nilai</th>
                    </tr>
                  </thead>
                  <tbody id="live-io-tbody">
                    {!logicEval || (logicEval.inputs.length === 0 && logicEval.outputs.length === 0) ? (
                      <tr>
                        <td colSpan={3}>Belum ada Input / Output.</td>
                      </tr>
                    ) : (
                      [
                        ...logicEval.inputs.map((i) => ({ ...i, role: "Input" })),
                        ...logicEval.outputs.map((o) => ({ ...o, role: "Output" })),
                      ].map((item) => {
                        const vText =
                          item.displayText ??
                          (item.value === 1
                            ? "1 (HIGH)"
                            : item.value === 0
                              ? "0 (LOW)"
                              : "—");
                        const cls = item.value === 1 ? "io-badge-1" : "io-badge-0";
                        return (
                          <tr key={item.id}>
                            <td>{item.label}</td>
                            <td>{item.role}</td>
                            <td className={cls}>{vText}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
                <p className="palette-hint">
                  Klik Input Switch langsung di papan untuk mengubah 0 ↔ 1.
                </p>
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={onOpenTruthTable}
                >
                  Buka Tabel Kebenaran Otomatis
                </button>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
