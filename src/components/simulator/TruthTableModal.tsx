import { useEffect, useMemo, useRef, useState } from "react";
import { analyzeBooleanOutputs, generateTruthTable } from "../../engine/logicSolver";
import type { CircuitComponent, Wire } from "../../types/circuit";

interface TruthTableModalProps {
  open: boolean;
  components: CircuitComponent[];
  wires: Wire[];
  onApplyInputs: (inputStates: Array<{ id: string; value: 0 | 1 }>) => void;
  onClose: () => void;
}

export function TruthTableModal({
  open,
  components,
  wires,
  onApplyInputs,
  onClose,
}: TruthTableModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [tab, setTab] = useState<"table" | "kmap">("table");
  const [selectedOutIdx, setSelectedOutIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  const table = useMemo(
    () => (open ? generateTruthTable(components, wires) : null),
    [open, components, wires]
  );

  const booleanInfo = useMemo(
    () => (open && tab === "kmap" ? analyzeBooleanOutputs(components, wires) : null),
    [open, tab, components, wires]
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setCopied(false);
      setSelectedOutIdx(0);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleCopyCsv() {
    if (!table) return;
    const headers = [
      ...table.inputCols.map((c) => c.label),
      ...table.outputCols.map((c) => c.label),
    ].join(",");
    const lines = table.rows.map((r) => [...r.inputs, ...r.outputs].join(","));
    const csv = [headers, ...lines].join("\n");
    void navigator.clipboard?.writeText(csv);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const activeBool =
    booleanInfo && booleanInfo.outputs.length > 0
      ? booleanInfo.outputs[Math.min(selectedOutIdx, booleanInfo.outputs.length - 1)]
      : null;

  return (
    <dialog
      ref={dialogRef}
      id="truth-table-modal"
      className="modal truth-modal"
      aria-labelledby="truth-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="modal-header">
        <h2 id="truth-modal-title">Analisis Logika &amp; Peta Karnaugh</h2>
        <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>
          Tutup
        </button>
      </div>
      <div className="modal-body">
        <div className="auth-tabs" role="tablist" aria-label="Pilih tab analisis logika">
          <button
            type="button"
            role="tab"
            id="tab-truth-table"
            aria-selected={tab === "table"}
            onClick={() => setTab("table")}
          >
            Tabel Kebenaran
          </button>
          <button
            type="button"
            role="tab"
            id="tab-karnaugh-map"
            aria-selected={tab === "kmap"}
            onClick={() => setTab("kmap")}
          >
            Peta Karnaugh &amp; Boolean
          </button>
        </div>

        {tab === "table" ? (
          !table || table.inputCols.length === 0 || table.outputCols.length === 0 ? (
            <p className="palette-hint">
              Tambahkan minimal satu Input (Switch/Clock) dan satu Output (Lampu/Probe/Hex) untuk
              membuat tabel kebenaran.
            </p>
          ) : (
            <>
              {table.truncated ? (
                <p className="palette-hint">
                  Menampilkan 6 input pertama (maksimum 64 baris kombinasi).
                </p>
              ) : null}
              {table.hasSequential ? (
                <p className="palette-hint">
                  Rangkaian mengandung elemen sekuensial (Flip-Flop/Counter): nilai tabel
                  menunjukkan respons terhadap state memori saat ini.
                </p>
              ) : (
                <p className="palette-hint">
                  Klik baris mana saja untuk langsung menguji kombinasi input tersebut di kanvas.
                </p>
              )}

              <div className="truth-table-wrap">
                <table className="truth-table">
                  <thead>
                    <tr>
                      {table.inputCols.map((c) => (
                        <th key={c.id} className="is-input-col">
                          {c.label}
                        </th>
                      ))}
                      {table.outputCols.map((c) => (
                        <th key={c.id} className="is-output-col">
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row, idx) => (
                      <tr
                        key={idx}
                        className={row.matchesCurrent ? "truth-row-active" : undefined}
                        onClick={() =>
                          onApplyInputs(
                            table.inputCols.map((col, i) => ({
                              id: col.id,
                              value: row.inputs[i],
                            }))
                          )
                        }
                      >
                        {row.inputs.map((bit, i) => (
                          <td key={i} className={bit === 1 ? "io-badge-1" : "io-badge-0"}>
                            {bit}
                          </td>
                        ))}
                        {row.outputs.map((val, i) => (
                          <td
                            key={i}
                            className={val === "1" ? "io-badge-1" : val === "0" ? "io-badge-0" : ""}
                          >
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="modal-actions">
                <button className="btn btn-secondary btn-sm" type="button" onClick={handleCopyCsv}>
                  {copied ? "CSV Tersalin!" : "Salin CSV"}
                </button>
              </div>
            </>
          )
        ) : !booleanInfo || booleanInfo.tooManyVars ? (
          <p className="palette-hint">
            Peta Karnaugh dan penyederhanaan Boolean mendukung 1 hingga 4 variabel input.
          </p>
        ) : booleanInfo.outputs.length === 0 ? (
          <p className="palette-hint">
            Tambahkan minimal satu input (1–4 buah) dan output Lampu / Probe untuk melihat K-Map
            dan persamaan Boolean.
          </p>
        ) : (
          <>
            <div className="sop-list">
              {booleanInfo.outputs.map((out, idx) => (
                <button
                  key={out.outputId}
                  type="button"
                  className={`sop-card${idx === selectedOutIdx ? " is-active" : ""}`}
                  onClick={() => setSelectedOutIdx(idx)}
                >
                  <span className="sop-lbl">{out.outputLabel} =</span>
                  <code className="sop-eq mono">{out.expression}</code>
                </button>
              ))}
            </div>

            {activeBool?.kmap ? (
              <div className="kmap-wrap">
                <p className="palette-hint">
                  Peta Karnaugh untuk <strong>{activeBool.outputLabel}</strong> (klik sel untuk uji di
                  kanvas):
                </p>
                <table className="kmap-table">
                  <thead>
                    <tr>
                      <th className="kmap-corner mono">
                        {activeBool.kmap.rowVarLabel} \ {activeBool.kmap.colVarLabel}
                      </th>
                      {activeBool.kmap.colHeaders.map((ch) => (
                        <th key={ch} className="mono">
                          {ch}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activeBool.kmap.rowHeaders.map((rh, rIdx) => (
                      <tr key={rh}>
                        <th className="mono">{rh}</th>
                        {activeBool.kmap!.cells[rIdx].map((cell) => (
                          <td
                            key={cell.rowIndex}
                            className={`mono${cell.value === "1" ? " kmap-cell-1" : ""}${cell.matchesCurrent ? " kmap-cell-active" : ""}`}
                            onClick={() =>
                              onApplyInputs(
                                booleanInfo.inputCols.map((col, i) => ({
                                  id: col.id,
                                  value: cell.inputs[i],
                                }))
                              )
                            }
                          >
                            {cell.value}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="palette-hint">
                Persamaan 1-variabel ditampilkan di atas; gunakan 2–4 input untuk membentuk matriks
                K-Map.
              </p>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
