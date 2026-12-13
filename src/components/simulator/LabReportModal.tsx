import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { formatSI } from "../../engine/electronicSolver";
import { analyzeBooleanOutputs, generateTruthTable } from "../../engine/logicSolver";
import { getDef } from "../../engine/symbols";
import { buildStandaloneSvg } from "../../lib/exportSchematic";
import type {
  CircuitComponent,
  CircuitMode,
  ElectronicSolution,
  LogicSolution,
  Wire,
} from "../../types/circuit";

interface LabReportModalProps {
  open: boolean;
  activeMode: CircuitMode;
  projectName: string;
  svgRef: MutableRefObject<SVGSVGElement | null>;
  components: CircuitComponent[];
  wires: Wire[];
  elecEval: ElectronicSolution | null;
  logicEval: LogicSolution | null;
  defaultAuthor: string;
  onClose: () => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function summarizeCompParam(activeMode: CircuitMode, comp: CircuitComponent): string {
  const p = comp.props || {};
  if (activeMode === "logic") {
    if (comp.type === "switch") return `Input = ${p.value ?? 0}`;
    if (comp.type === "clock") return `${p.freq ?? 1} Hz`;
    return "—";
  }
  if (comp.type === "dc-source") return formatSI(p.voltage ?? 9, "V");
  if (comp.type === "ac-source") return `${formatSI(p.amplitude ?? 9, "V")} · ${p.freq ?? 1} Hz`;
  if (comp.type === "current-source") return formatSI(p.current ?? 0.02, "A");
  if (comp.type === "resistor" || comp.type === "lamp") return formatSI(p.resistance ?? 330, "Ω");
  if (comp.type === "capacitor") return formatSI(p.capacitance ?? 100e-6, "F");
  if (comp.type === "inductor") return formatSI(p.inductance ?? 0.1, "H");
  if (comp.type === "potentiometer") return `${formatSI(p.resistance ?? 1000, "Ω")} (${p.wiper ?? 50}%)`;
  if (comp.type === "zener") return `Vz = ${formatSI(p.zenerVoltage ?? 5.1, "V")}`;
  if (comp.type === "npn") return `β = ${p.beta ?? 100}`;
  if (comp.type === "nmos") return `Vth = ${p.vth ?? 2} V`;
  if (comp.type === "opamp") return `Av = ${p.gain ?? 1000}`;
  if (comp.type === "regulator-7805") return `Vout = ${formatSI(p.vOut ?? 5, "V")}`;
  return "—";
}

export function LabReportModal({
  open,
  activeMode,
  projectName,
  svgRef,
  components,
  wires,
  elecEval,
  logicEval,
  defaultAuthor,
  onClose,
}: LabReportModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [title, setTitle] = useState("Laporan Praktikum Rangkaian");
  const [author, setAuthor] = useState(defaultAuthor || "");
  const [nim, setNim] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setTitle(projectName ? `Laporan: ${projectName}` : "Laporan Praktikum Rangkaian");
      if (!author && defaultAuthor) setAuthor(defaultAuthor);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, projectName, defaultAuthor, author]);

  const svgPreview = useMemo(() => {
    if (!open || !svgRef.current) return null;
    return buildStandaloneSvg(svgRef.current, components, true);
  }, [open, svgRef, components]);

  const [svgBlobUrl, setSvgBlobUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!svgPreview?.svgMarkup) {
      setSvgBlobUrl(null);
      return;
    }
    const blob = new Blob([svgPreview.svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    setSvgBlobUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [svgPreview]);

  const bomRows = useMemo(() => {
    return components
      .filter((c) => c.type !== "note")
      .map((c, idx) => {
        const def = getDef(activeMode, c.type);
        const st = activeMode === "electronic" ? elecEval?.compStates.get(c.id) : undefined;
        const lv = activeMode === "logic" ? logicEval?.compValues.get(c.id) : undefined;
        return {
          no: idx + 1,
          label: c.label || def?.name || c.type,
          kind: def?.name || c.type,
          param: summarizeCompParam(activeMode, c),
          vText: st ? formatSI(st.voltageDrop, "V") : "—",
          iText: st ? formatSI(st.current, "A") : "—",
          pText: st ? formatSI(st.power, "W") : "—",
          logicText: lv === 1 ? "1 (HIGH)" : lv === 0 ? "0 (LOW)" : "—",
        };
      });
  }, [activeMode, components, elecEval, logicEval]);

  const truthTable = useMemo(() => {
    if (!open || activeMode !== "logic") return null;
    return generateTruthTable(components, wires);
  }, [open, activeMode, components, wires]);

  const booleanInfo = useMemo(() => {
    if (!open || activeMode !== "logic") return null;
    return analyzeBooleanOutputs(components, wires);
  }, [open, activeMode, components, wires]);

  function handlePrintPdf() {
    const dateStr = new Date().toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });

    const bomHtml = bomRows
      .map((r) =>
        activeMode === "electronic"
          ? `<tr><td>${r.no}</td><td>${escapeHtml(r.label)}</td><td>${escapeHtml(r.kind)}</td><td>${escapeHtml(r.param)}</td><td>${escapeHtml(r.vText)}</td><td>${escapeHtml(r.iText)}</td><td>${escapeHtml(r.pText)}</td></tr>`
          : `<tr><td>${r.no}</td><td>${escapeHtml(r.label)}</td><td>${escapeHtml(r.kind)}</td><td>${escapeHtml(r.param)}</td><td>${escapeHtml(r.logicText)}</td></tr>`
      )
      .join("");

    const logicSection =
      activeMode === "logic" && truthTable && truthTable.inputCols.length > 0 && truthTable.outputCols.length > 0
        ? `
          <h2>Tabel Kebenaran (${truthTable.rows.length} Kombinasi)</h2>
          <table>
            <thead><tr>${truthTable.inputCols.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("")}${truthTable.outputCols.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("")}</tr></thead>
            <tbody>${truthTable.rows.slice(0, 32).map((row) => `<tr>${row.inputs.map((b) => `<td>${b}</td>`).join("")}${row.outputs.map((o) => `<td>${escapeHtml(o)}</td>`).join("")}</tr>`).join("")}</tbody>
          </table>
          ${
            booleanInfo && booleanInfo.outputs.length > 0
              ? `<h3>Persamaan Boolean (SOP)</h3><ul>${booleanInfo.outputs.map((o) => `<li><code>${escapeHtml(o.outputLabel)} = ${escapeHtml(o.expression)}</code></li>`).join("")}</ul>`
              : ""
          }
        `
        : "";

    const elecSummary =
      activeMode === "electronic" && elecEval
        ? `
          <p><strong>Neraca Daya:</strong> Suplai Sumber = ${escapeHtml(formatSI(elecEval.suppliedPower, "W"))} · Diserap Beban = ${escapeHtml(formatSI(elecEval.absorbedPower, "W"))} · Arus Maks = ${escapeHtml(formatSI(elecEval.maxCurrent, "A"))}</p>
          ${elecEval.warnings.length > 0 ? `<p class="warn"><strong>Peringatan:</strong> ${escapeHtml(elecEval.warnings.join(" | "))}</p>` : ""}
        `
        : "";

    const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #111827; margin: 20mm 16mm; font-size: 11pt; line-height: 1.45; }
  h1 { font-size: 16pt; margin: 0 0 4px; }
  h2 { font-size: 12.5pt; margin: 16px 0 6px; border-bottom: 1px solid #d1d5db; padding-bottom: 3px; }
  h3 { font-size: 11pt; margin: 12px 0 4px; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; font-size: 9.5pt; color: #374151; margin-bottom: 12px; padding: 8px 10px; border: 1px solid #e5e7eb; border-radius: 6px; }
  .svg-wrap { border: 1px solid #d1d5db; border-radius: 6px; padding: 8px; text-align: center; background: #fafafa; margin: 8px 0 12px; }
  .svg-wrap svg { max-width: 100%; height: auto; max-height: 290px; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; margin-top: 6px; }
  th, td { border: 1px solid #d1d5db; padding: 4px 6px; text-align: left; }
  th { background: #f3f4f6; font-weight: 600; }
  code { font-family: Consolas, monospace; background: #f3f4f6; padding: 1px 4px; border-radius: 3px; }
  .warn { color: #b91c1c; }
  .notes { white-space: pre-wrap; background: #f9fafb; border: 1px solid #e5e7eb; padding: 8px 10px; border-radius: 6px; font-size: 10pt; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">
    <div><strong>Nama:</strong> ${escapeHtml(author || "—")}</div>
    <div><strong>Tanggal:</strong> ${escapeHtml(dateStr)}</div>
    <div><strong>NIM / Kelas:</strong> ${escapeHtml(nim || "—")}</div>
    <div><strong>Mode:</strong> ${activeMode === "electronic" ? "Electronic Circuit" : "Logic Circuit"} (${components.length} komponen, ${wires.length} kabel)</div>
  </div>
  <h2>Skematik Rangkaian</h2>
  <div class="svg-wrap">${
    svgPreview?.svgMarkup
      ? `<img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgPreview.svgMarkup)}" alt="Skematik rangkaian" style="max-width:100%;height:auto;" />`
      : "<p>Skematik kosong</p>"
  }</div>
  ${elecSummary}
  <h2>Daftar Komponen (BOM) &amp; Pengukuran</h2>
  <table>
    <thead><tr>${
      activeMode === "electronic"
        ? "<th>#</th><th>Label</th><th>Komponen</th><th>Parameter</th><th>V</th><th>I</th><th>P</th>"
        : "<th>#</th><th>Label</th><th>Komponen</th><th>Parameter</th><th>Status</th>"
    }</tr></thead>
    <tbody>${bomHtml}</tbody>
  </table>
  ${logicSection}
  ${notes.trim() ? `<h2>Catatan Analisis</h2><div class="notes">${escapeHtml(notes.trim())}</div>` : ""}
</body>
</html>`;

    const iframe = document.createElement("iframe");
    iframe.setAttribute("sandbox", "allow-modals allow-same-origin");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    window.setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(() => iframe.remove(), 1200);
    }, 150);
  }

  return (
    <dialog
      ref={dialogRef}
      id="lab-report-modal"
      className="modal report-modal"
      aria-labelledby="lab-report-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="modal-header">
        <h2 id="lab-report-title">Laporan Praktikum (Siap Cetak / PDF)</h2>
        <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>
          Tutup
        </button>
      </div>
      <div className="modal-body">
        <div className="report-form-grid">
          <div className="field">
            <label htmlFor="report-title-input">Judul Praktikum</label>
            <input
              id="report-title-input"
              className="input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="report-author-input">Nama Mahasiswa</label>
            <input
              id="report-author-input"
              className="input"
              type="text"
              placeholder="Nama lengkap"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="report-nim-input">NIM / Kelas</label>
            <input
              id="report-nim-input"
              className="input"
              type="text"
              placeholder="Contoh: D400240012 · Elektro A"
              value={nim}
              onChange={(e) => setNim(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="report-notes-input">Kesimpulan / Catatan Singkat</label>
            <input
              id="report-notes-input"
              className="input"
              type="text"
              placeholder="Contoh: Arus terukur sesuai Hukum Ohm"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="report-preview-box">
          <div className="report-preview-meta">
            <span>
              {activeMode === "electronic" ? "Electronic Circuit" : "Logic Circuit"} ·{" "}
              {bomRows.length} komponen · {wires.length} kabel
            </span>
            {activeMode === "electronic" && elecEval ? (
              <span className="mono">
                P_suplai {formatSI(elecEval.suppliedPower, "W")} · I_maks{" "}
                {formatSI(elecEval.maxCurrent, "A")}
              </span>
            ) : null}
          </div>
          {svgBlobUrl ? (
            <div className="report-svg-stage">
              <img
                src={svgBlobUrl}
                alt="Skematik rangkaian"
                style={{ maxWidth: "100%", height: "auto", display: "block", margin: "0 auto" }}
              />
            </div>
          ) : null}
        </div>

        <div className="modal-actions">
          <button className="btn btn-secondary" type="button" onClick={onClose}>
            Batal
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={components.length === 0}
            onClick={handlePrintPdf}
          >
            Cetak / Simpan PDF
          </button>
        </div>
      </div>
    </dialog>
  );
}
