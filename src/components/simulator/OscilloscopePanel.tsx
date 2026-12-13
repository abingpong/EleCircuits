import { useEffect, useMemo, useRef, useState, type MouseEvent, type MutableRefObject } from "react";
import { computeBodeAnalysis, computeDcSweep, formatSI } from "../../engine/electronicSolver";
import type {
  CircuitComponent,
  CircuitMode,
  ElectronicScopeSample,
  LogicScopeSample,
  Wire,
} from "../../types/circuit";

interface OscilloscopePanelProps {
  open: boolean;
  activeMode: CircuitMode;
  targetLabel: string;
  frozen: boolean;
  components: CircuitComponent[];
  wires: Wire[];
  selectedCompId: string | null;
  ch2CompId: string;
  onChangeCh2CompId: (id: string) => void;
  elecSamplesRef: MutableRefObject<ElectronicScopeSample[]>;
  logicSamplesRef: MutableRefObject<LogicScopeSample[]>;
  onToggleFreeze: () => void;
  onClear: () => void;
  onClose: () => void;
}

export function OscilloscopePanel({
  open,
  activeMode,
  targetLabel,
  frozen,
  components,
  wires,
  selectedCompId,
  ch2CompId,
  onChangeCh2CompId,
  elecSamplesRef,
  logicSamplesRef,
  onToggleFreeze,
  onClear,
  onClose,
}: OscilloscopePanelProps) {
  const [scopeTab, setScopeTab] = useState<"wave" | "bode" | "sweep">("wave");
  const [sweepSourceId, setSweepSourceId] = useState<string>("");
  const [sweepMin, setSweepMin] = useState<string>("");
  const [sweepMax, setSweepMax] = useState<string>("");
  const [showCurrentTrace, setShowCurrentTrace] = useState<boolean>(true);
  const [cursorMode, setCursorMode] = useState<boolean>(false);
  const [cursors, setCursors] = useState<{ a: number | null; b: number | null }>({
    a: null,
    b: null,
  });
  const cursorStepRef = useRef<"a" | "b">("a");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statsRef = useRef<HTMLSpanElement | null>(null);
  const cursorReadoutRef = useRef<HTMLDivElement | null>(null);

  const ch2Candidates = useMemo(
    () =>
      components.filter(
        (c) => c.type !== "ground" && c.type !== "note" && c.type !== "net-label"
      ),
    [components]
  );

  const ch2Comp = useMemo(
    () => (ch2CompId ? components.find((c) => c.id === ch2CompId) ?? null : null),
    [ch2CompId, components]
  );

  const sweepableSources = useMemo(
    () =>
      components.filter(
        (c) => c.type === "dc-source" || c.type === "ac-source" || c.type === "potentiometer"
      ),
    [components]
  );

  const bodeData = useMemo(() => {
    if (!open || activeMode !== "electronic" || scopeTab !== "bode") return null;
    return computeBodeAnalysis(components, wires, selectedCompId);
  }, [open, activeMode, scopeTab, components, wires, selectedCompId]);

  const sweepData = useMemo(() => {
    if (!open || activeMode !== "electronic" || scopeTab !== "sweep") return null;
    const minNum = sweepMin.trim() !== "" ? Number(sweepMin) : undefined;
    const maxNum = sweepMax.trim() !== "" ? Number(sweepMax) : undefined;
    return computeDcSweep(components, wires, {
      sourceId: sweepSourceId || undefined,
      targetId: selectedCompId,
      minVal: minNum,
      maxVal: maxNum,
    });
  }, [open, activeMode, scopeTab, components, wires, selectedCompId, sweepSourceId, sweepMin, sweepMax]);

  useEffect(() => {
    if (!open) return;

    if (activeMode === "electronic" && scopeTab === "bode") {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth || 560;
      const cssH = canvas.clientHeight || 152;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const padL = 42;
      const padR = 16;
      const padT = 14;
      const padB = 22;
      const plotW = Math.max(80, cssW - padL - padR);
      const plotH = Math.max(60, cssH - padT - padB);

      // Log decade vertical grid lines (1, 10, 100, 1k, 10k, 100k Hz)
      const fMinLog = Math.log10(0.5);
      const fMaxLog = Math.log10(100000);
      const xForFreq = (f: number) =>
        padL + ((Math.log10(Math.max(0.5, f)) - fMinLog) / (fMaxLog - fMinLog)) * plotW;

      ctx.font = '500 10px "JetBrains Mono", monospace';
      for (const [fVal, lbl] of [
        [1, "1Hz"],
        [10, "10"],
        [100, "100"],
        [1000, "1k"],
        [10000, "10k"],
        [100000, "100k"],
      ] as const) {
        const x = xForFreq(fVal);
        ctx.strokeStyle = "rgba(161, 161, 170, 0.14)";
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + plotH);
        ctx.stroke();
        ctx.fillStyle = "rgba(161, 161, 170, 0.72)";
        ctx.fillText(lbl, x - 10, cssH - 6);
      }

      if (!bodeData || bodeData.points.length < 2) {
        ctx.fillStyle = "rgba(161, 161, 170, 0.75)";
        ctx.fillText(
          "Tambahkan Sumber AC/DC dan komponen beban (RC / RL / Op-Amp) untuk melihat Bode Plot.",
          padL + 10,
          padT + plotH / 2
        );
        if (statsRef.current) statsRef.current.textContent = "Bode tidak tersedia";
        return;
      }

      const maxDb = Math.max(6, Math.ceil(bodeData.maxGainDb / 6) * 6 + 6);
      const minDb = Math.min(-40, Math.floor((bodeData.maxGainDb - 40) / 10) * 10);
      const yForDb = (db: number) =>
        padT + ((maxDb - Math.max(minDb, Math.min(maxDb, db))) / (maxDb - minDb)) * plotH;

      // 0 dB & -3 dB guide lines
      const y0 = yForDb(0);
      ctx.strokeStyle = "rgba(161, 161, 170, 0.25)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, y0);
      ctx.lineTo(padL + plotW, y0);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(161, 161, 170, 0.72)";
      ctx.fillText("0dB", 6, y0 + 3);
      ctx.fillText(`${minDb}`, 6, padT + plotH);

      // Phase trace (-180..+180 deg) dashed cyan
      ctx.strokeStyle = "rgba(56, 189, 248, 0.75)";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      bodeData.points.forEach((pt, idx) => {
        const x = xForFreq(pt.freq);
        const y = padT + ((180 - pt.phaseDeg) / 360) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Gain (dB) trace solid amber
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      bodeData.points.forEach((pt, idx) => {
        const x = xForFreq(pt.freq);
        const y = yForDb(pt.gainDb);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Cutoff marker (-3 dB)
      if (bodeData.cutoffHz) {
        const cx = xForFreq(bodeData.cutoffHz);
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, padT);
        ctx.lineTo(cx, padT + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#34d399";
        ctx.fillText(`fc=${formatSI(bodeData.cutoffHz, "Hz")}`, Math.min(cx + 4, cssW - 95), padT + 12);
      }

      if (statsRef.current) {
        statsRef.current.textContent = bodeData.cutoffHz
          ? `${bodeData.targetLabel} · fc(-3dB) = ${formatSI(bodeData.cutoffHz, "Hz")}`
          : `${bodeData.targetLabel} · Maks ${bodeData.maxGainDb.toFixed(1)} dB`;
      }
      return;
    }

    if (activeMode === "electronic" && scopeTab === "sweep") {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth || 560;
      const cssH = canvas.clientHeight || 152;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const padL = 44;
      const padR = 16;
      const padT = 14;
      const padB = 22;
      const plotW = Math.max(80, cssW - padL - padR);
      const plotH = Math.max(60, cssH - padT - padB);

      if (!sweepData || sweepData.points.length < 2) {
        ctx.fillStyle = "rgba(161, 161, 170, 0.75)";
        ctx.font = '500 11px "JetBrains Mono", monospace';
        ctx.fillText(
          "Tambahkan Sumber DC / Potensiometer dan beban untuk kurva DC Sweep (I-V).",
          padL,
          padT + plotH / 2
        );
        if (statsRef.current) statsRef.current.textContent = "DC Sweep tidak tersedia";
        return;
      }

      const xMin = sweepData.points[0].x;
      const xMax = sweepData.points[sweepData.points.length - 1].x;
      const xSpan = Math.max(1e-6, Math.abs(xMax - xMin));
      const xFor = (val: number) => padL + ((val - xMin) / xSpan) * plotW;

      let vMin = 0;
      let vMax = 1;
      let iAbsMax = 0.001;
      for (const pt of sweepData.points) {
        if (pt.vOut < vMin) vMin = pt.vOut;
        if (pt.vOut > vMax) vMax = pt.vOut;
        if (Math.abs(pt.iOut) > iAbsMax) iAbsMax = Math.abs(pt.iOut);
      }
      const vPad = Math.max(0.5, (vMax - vMin) * 0.12);
      vMin -= vPad;
      vMax += vPad;
      const yForV = (v: number) => padT + ((vMax - v) / Math.max(1e-6, vMax - vMin)) * plotH;
      const yForI = (i: number) => padT + plotH / 2 - (i / (iAbsMax * 1.15)) * (plotH * 0.44);

      ctx.font = '500 10px "JetBrains Mono", monospace';
      for (let k = 0; k <= 4; k++) {
        const xv = xMin + (xSpan * k) / 4;
        const px = padL + (plotW * k) / 4;
        ctx.strokeStyle = "rgba(161, 161, 170, 0.14)";
        ctx.beginPath();
        ctx.moveTo(px, padT);
        ctx.lineTo(px, padT + plotH);
        ctx.stroke();
        ctx.fillStyle = "rgba(161, 161, 170, 0.72)";
        ctx.fillText(`${xv.toFixed(1)}${sweepData.xUnit}`, px - 12, cssH - 6);
      }

      if (vMin < 0 && vMax > 0) {
        const y0 = yForV(0);
        ctx.strokeStyle = "rgba(161, 161, 170, 0.28)";
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(padL, y0);
        ctx.lineTo(padL + plotW, y0);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Trace I_out dashed cyan
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      sweepData.points.forEach((pt, idx) => {
        const x = xFor(pt.x);
        const y = yForI(pt.iOut);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Trace V_out solid amber
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      sweepData.points.forEach((pt, idx) => {
        const x = xFor(pt.x);
        const y = yForV(pt.vOut);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      const lastPt = sweepData.points[sweepData.points.length - 1];
      ctx.fillStyle = "#f59e0b";
      ctx.fillText(formatSI(vMax - vPad, "V"), 4, padT + 10);
      ctx.fillStyle = "#38bdf8";
      ctx.fillText(formatSI(iAbsMax, "A"), 4, padT + plotH - 4);

      if (statsRef.current) {
        statsRef.current.textContent = `${sweepData.sourceLabel} → ${sweepData.targetLabel} · Akhir ${formatSI(lastPt.vOut, "V")} / ${formatSI(lastPt.iOut, "A")}`;
      }
      return;
    }

    let rafId = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssW = canvas.clientWidth || 560;
        const cssH = canvas.clientHeight || 152;
        if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
          canvas.width = Math.round(cssW * dpr);
          canvas.height = Math.round(cssH * dpr);
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, cssW, cssH);

          // Graticule grid
          ctx.strokeStyle = "rgba(161, 161, 170, 0.14)";
          ctx.lineWidth = 1;
          const cols = 8;
          const rows = 4;
          for (let c = 1; c < cols; c++) {
            const x = (c / cols) * cssW;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, cssH);
            ctx.stroke();
          }
          for (let r = 1; r < rows; r++) {
            const y = (r / rows) * cssH;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(cssW, y);
            ctx.stroke();
          }

          if (activeMode === "electronic") {
            const samples = elecSamplesRef.current;
            const hasCh2 = Boolean(ch2CompId);
            if (samples.length > 1) {
              let maxV = 1;
              let maxI = 0.01;
              let vMinS = Infinity;
              let vMaxS = -Infinity;
              let vSqSum = 0;
              let vSum = 0;

              for (const s of samples) {
                if (Math.abs(s.v) > maxV) maxV = Math.abs(s.v);
                if (hasCh2 && s.v2 !== undefined && Math.abs(s.v2) > maxV) {
                  maxV = Math.abs(s.v2);
                }
                if (Math.abs(s.i) > maxI) maxI = Math.abs(s.i);
                if (s.v < vMinS) vMinS = s.v;
                if (s.v > vMaxS) vMaxS = s.v;
                vSqSum += s.v * s.v;
                vSum += s.v;
              }
              maxV = Math.ceil(maxV * 1.15);
              maxI = maxI * 1.2;

              // Zero line
              const midY = cssH / 2;
              ctx.strokeStyle = "rgba(161, 161, 170, 0.28)";
              ctx.setLineDash([4, 4]);
              ctx.beginPath();
              ctx.moveTo(0, midY);
              ctx.lineTo(cssW, midY);
              ctx.stroke();
              ctx.setLineDash([]);

              // CH1 Voltage trace (amber)
              ctx.strokeStyle = "#f59e0b";
              ctx.lineWidth = 2;
              ctx.beginPath();
              samples.forEach((s, idx) => {
                const x = (idx / Math.max(1, samples.length - 1)) * cssW;
                const y = midY - (s.v / maxV) * (cssH * 0.42);
                if (idx === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              });
              ctx.stroke();

              // CH2 Voltage trace (emerald)
              if (hasCh2) {
                ctx.strokeStyle = "#34d399";
                ctx.lineWidth = 1.9;
                ctx.beginPath();
                let started = false;
                samples.forEach((s, idx) => {
                  if (s.v2 === undefined) return;
                  const x = (idx / Math.max(1, samples.length - 1)) * cssW;
                  const y = midY - (s.v2 / maxV) * (cssH * 0.42);
                  if (!started) {
                    ctx.moveTo(x, y);
                    started = true;
                  } else {
                    ctx.lineTo(x, y);
                  }
                });
                ctx.stroke();
              }

              // Current trace (cyan)
              if (showCurrentTrace) {
                ctx.strokeStyle = "#38bdf8";
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                samples.forEach((s, idx) => {
                  const x = (idx / Math.max(1, samples.length - 1)) * cssW;
                  const y = midY - (s.i / maxI) * (cssH * 0.4);
                  if (idx === 0) ctx.moveTo(x, y);
                  else ctx.lineTo(x, y);
                });
                ctx.stroke();
              }

              // Cursors A / B
              if (cursorMode && (cursors.a !== null || cursors.b !== null)) {
                ctx.font = '700 10px "JetBrains Mono", monospace';
                for (const [tag, normX, color] of [
                  ["A", cursors.a, "#f4f4f5"],
                  ["B", cursors.b, "#38bdf8"],
                ] as const) {
                  if (normX === null) continue;
                  const cx = normX * cssW;
                  ctx.strokeStyle = color;
                  ctx.lineWidth = 1.2;
                  ctx.setLineDash([4, 3]);
                  ctx.beginPath();
                  ctx.moveTo(cx, 0);
                  ctx.lineTo(cx, cssH);
                  ctx.stroke();
                  ctx.setLineDash([]);
                  ctx.fillStyle = color;
                  ctx.fillText(tag, Math.min(cssW - 12, cx + 4), 12);
                }
              }

              const latest = samples[samples.length - 1];
              const vpp = vMaxS - vMinS;
              const vrms = Math.sqrt(vSqSum / samples.length);
              const vavg = vSum / samples.length;
              if (statsRef.current) {
                const ch2Part =
                  hasCh2 && latest.v2 !== undefined ? ` · CH2 ${formatSI(latest.v2, "V")}` : "";
                statsRef.current.textContent = `V ${formatSI(latest.v, "V")} (Vpp ${formatSI(vpp, "V")} · Vrms ${formatSI(vrms, "V")} · Avg ${formatSI(vavg, "V")}) · I ${formatSI(latest.i, "A")}${ch2Part}`;
              }

              if (cursorReadoutRef.current) {
                if (cursorMode && cursors.a !== null && cursors.b !== null) {
                  const idxA = Math.min(samples.length - 1, Math.max(0, Math.round(cursors.a * (samples.length - 1))));
                  const idxB = Math.min(samples.length - 1, Math.max(0, Math.round(cursors.b * (samples.length - 1))));
                  const sA = samples[idxA];
                  const sB = samples[idxB];
                  const dtC = Math.abs(sB.t - sA.t);
                  const dv1 = sB.v - sA.v;
                  const freqC = dtC > 1e-4 ? ` (f=${formatSI(1 / dtC, "Hz")})` : "";
                  const dv2 =
                    hasCh2 && sA.v2 !== undefined && sB.v2 !== undefined
                      ? ` · ΔV2=${formatSI(sB.v2 - sA.v2, "V")}`
                      : "";
                  cursorReadoutRef.current.textContent = `Cursor A→B: Δt=${dtC.toFixed(3)} s${freqC} · ΔV1=${formatSI(dv1, "V")}${dv2}`;
                } else if (cursorMode) {
                  cursorReadoutRef.current.textContent = "Klik pada grafik untuk menaruh Cursor A lalu Cursor B.";
                }
              }
            } else if (statsRef.current) {
              statsRef.current.textContent = "Menunggu sampel...";
            }
          } else {
            const samples = logicSamplesRef.current;
            if (samples.length > 1) {
              const latest = samples[samples.length - 1];
              const chCount = Math.min(4, latest.channels.length);
              const labelW = 68;
              const plotW = Math.max(60, cssW - labelW);
              const rowH = cssH / Math.max(1, chCount);

              ctx.font = '600 11px "JetBrains Mono", monospace';
              for (let ch = 0; ch < chCount; ch++) {
                const chMeta = latest.channels[ch];
                const topY = ch * rowH;
                const hiY = topY + rowH * 0.25;
                const loY = topY + rowH * 0.78;

                ctx.fillStyle = chMeta.value === 1 ? "#34d399" : "#a1a1aa";
                ctx.fillText(chMeta.label.slice(0, 8), 8, topY + rowH * 0.56);

                ctx.strokeStyle = "#34d399";
                ctx.lineWidth = 2;
                ctx.beginPath();
                let prevY = loY;
                samples.forEach((s, idx) => {
                  const val = s.channels[ch]?.value;
                  const y = val === 1 ? hiY : loY;
                  const x = labelW + (idx / Math.max(1, samples.length - 1)) * plotW;
                  if (idx === 0) {
                    ctx.moveTo(x, y);
                  } else {
                    ctx.lineTo(x, prevY);
                    ctx.lineTo(x, y);
                  }
                  prevY = y;
                });
                ctx.stroke();
              }
              if (statsRef.current) {
                statsRef.current.textContent = `${chCount} Kanal Logika`;
              }
            } else if (statsRef.current) {
              statsRef.current.textContent = "Menunggu sampel logika...";
            }
          }
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    open,
    activeMode,
    scopeTab,
    bodeData,
    sweepData,
    ch2CompId,
    showCurrentTrace,
    cursorMode,
    cursors,
    elecSamplesRef,
    logicSamplesRef,
  ]);

  function handleCanvasClick(event: MouseEvent<HTMLCanvasElement>) {
    if (activeMode !== "electronic" || scopeTab !== "wave" || !cursorMode) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const normX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    if (cursorStepRef.current === "a") {
      setCursors((prev) => ({ ...prev, a: normX }));
      cursorStepRef.current = "b";
    } else {
      setCursors((prev) => ({ ...prev, b: normX }));
      cursorStepRef.current = "a";
    }
  }

  if (!open) return null;

  const isBode = activeMode === "electronic" && scopeTab === "bode";
  const isSweep = activeMode === "electronic" && scopeTab === "sweep";
  const isWaveElec = activeMode === "electronic" && scopeTab === "wave";

  return (
    <section className="scope-dock" id="oscilloscope-dock" aria-label="Panel Osiloskop">
      <div className="scope-head">
        <div className="scope-title-group">
          {activeMode === "electronic" ? (
            <div className="scope-tabs" role="tablist" aria-label="Mode tampilan grafik">
              <button
                type="button"
                role="tab"
                className="scope-tab"
                aria-selected={scopeTab === "wave"}
                onClick={() => setScopeTab("wave")}
              >
                Osiloskop V(t) &amp; I(t)
              </button>
              <button
                type="button"
                role="tab"
                id="tab-scope-bode"
                className="scope-tab"
                aria-selected={scopeTab === "bode"}
                onClick={() => setScopeTab("bode")}
              >
                Bode Plot AC
              </button>
              <button
                type="button"
                role="tab"
                id="tab-scope-sweep"
                className="scope-tab"
                aria-selected={scopeTab === "sweep"}
                onClick={() => setScopeTab("sweep")}
              >
                DC Sweep
              </button>
            </div>
          ) : (
            <strong>Logic Analyzer</strong>
          )}
          <span className="scope-target mono">{targetLabel}</span>
          {activeMode === "electronic" ? (
            <span className="scope-legend">
              <span className="scope-ch1">
                {isBode ? "Gain (dB)" : isSweep ? "V beban (V)" : "CH1 V"}
              </span>
              {isWaveElec && ch2Comp ? (
                <span className="scope-ch2-v">CH2 {ch2Comp.label || ch2Comp.type}</span>
              ) : null}
              {!isWaveElec || showCurrentTrace ? (
                <span className="scope-ch2">
                  {isBode ? "Fase (°)" : isSweep ? "Arus I (A)" : "Arus I"}
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
        <div className="scope-actions">
          <span ref={statsRef} className="scope-stats mono">
            —
          </span>
          {!isBode && !isSweep ? (
            <>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                id="btn-scope-freeze"
                aria-pressed={frozen}
                onClick={onToggleFreeze}
              >
                {frozen ? "Lanjut" : "Tahan"}
              </button>
              <button className="btn btn-ghost btn-sm" type="button" onClick={onClear}>
                Bersihkan
              </button>
            </>
          ) : null}
          <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>
            Tutup
          </button>
        </div>
      </div>
      {isWaveElec ? (
        <div className="scope-sweep-controls">
          <label>
            CH2:{" "}
            <select
              className="select scope-ch2-select"
              value={ch2CompId}
              aria-label="Pilih komponen untuk kanal 2 osiloskop"
              onChange={(e) => onChangeCh2CompId(e.target.value)}
            >
              <option value="">Mati (1 Kanal)</option>
              {ch2Candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label || c.type}
                </option>
              ))}
            </select>
          </label>
          <label className="scope-check-pill">
            <input
              type="checkbox"
              checked={showCurrentTrace}
              onChange={(e) => setShowCurrentTrace(e.target.checked)}
            />
            <span>Arus I</span>
          </label>
          <button
            type="button"
            className={`btn btn-sm ${cursorMode ? "btn-primary" : "btn-secondary"}`}
            aria-pressed={cursorMode}
            onClick={() => {
              setCursorMode((v) => !v);
              setCursors({ a: null, b: null });
              cursorStepRef.current = "a";
            }}
          >
            {cursorMode ? "Cursor A/B Aktif" : "Cursor Δt"}
          </button>
          {cursorMode ? (
            <div ref={cursorReadoutRef} className="scope-cursor-bar mono">
              Klik pada grafik untuk menaruh Cursor A lalu Cursor B.
            </div>
          ) : null}
        </div>
      ) : null}
      {isSweep ? (
        <div className="scope-sweep-controls">
          <label>
            Sapuan:{" "}
            <select
              className="select"
              value={sweepSourceId || sweepData?.sourceId || ""}
              onChange={(e) => setSweepSourceId(e.target.value)}
            >
              {sweepableSources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label || s.type}
                </option>
              ))}
            </select>
          </label>
          <label>
            Dari{" "}
            <input
              className="input mono"
              style={{ width: "4.6rem" }}
              type="number"
              placeholder="Auto"
              value={sweepMin}
              onChange={(e) => setSweepMin(e.target.value)}
            />
          </label>
          <label>
            Sampai{" "}
            <input
              className="input mono"
              style={{ width: "4.6rem" }}
              type="number"
              placeholder="Auto"
              value={sweepMax}
              onChange={(e) => setSweepMax(e.target.value)}
            />
          </label>
          <span className="palette-hint">Klik komponen target di papan untuk melihat kurva I-V/transfer-nya.</span>
        </div>
      ) : null}
      <div className="scope-canvas-wrap">
        <canvas
          ref={canvasRef}
          className={`scope-canvas${cursorMode && isWaveElec ? " is-cursor" : ""}`}
          onClick={handleCanvasClick}
        />
      </div>
    </section>
  );
}
