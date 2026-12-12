import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { FLOW_DASH_PERIOD, computeFlowMetrics } from "../../engine/electronicSolver";

interface HeroBenchProps {
  onProtectedNav: (path: string) => void;
}

const numFmt = new Intl.NumberFormat("id-ID", { maximumSignificantDigits: 3 });

export function HeroBench({ onProtectedNav }: HeroBenchProps) {
  const [mode, setMode] = useState<"electronic" | "logic">("electronic");
  const [voltage, setVoltage] = useState<number>(9);
  const [closed, setClosed] = useState<boolean>(true);
  const [flowSpeed, setFlowSpeed] = useState<0.5 | 1 | 2>(1);
  const [inputA, setInputA] = useState<0 | 1>(1);
  const [inputB, setInputB] = useState<0 | 1>(0);

  const flowPathRef = useRef<SVGPathElement | null>(null);
  const tabElecRef = useRef<HTMLButtonElement | null>(null);
  const tabLogicRef = useRef<HTMLButtonElement | null>(null);

  const amps = closed && voltage > 2 ? (voltage - 2) / 330 : 0;
  const isOn = amps > 0;
  const mAText = isOn ? numFmt.format(amps * 1000) + " mA" : "0 mA";
  const flowMetrics = computeFlowMetrics(amps, flowSpeed);

  const sum = (inputA ^ inputB) as 0 | 1;
  const carry = (inputA & inputB) as 0 | 1;

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion || mode !== "electronic" || amps <= 0) return;

    let phase = 0;
    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      phase = (phase - flowMetrics.speed * dt) % FLOW_DASH_PERIOD;
      if (flowPathRef.current) {
        flowPathRef.current.style.strokeDashoffset = phase.toFixed(2);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [mode, amps, flowMetrics.speed]);

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const next = mode === "electronic" ? "logic" : "electronic";
      setMode(next);
      if (next === "logic") tabLogicRef.current?.focus();
      else tabElecRef.current?.focus();
    }
  }

  const badgeIdle = mode === "electronic" && !isOn;
  const badgeLabel =
    mode === "electronic"
      ? isOn
        ? "ARUS MENGALIR"
        : "JALUR TERPUTUS"
      : "HALF ADDER AKTIF";

  return (
    <figure className="ld-bench-stage" aria-label="Pratinjau interaktif dua mode simulasi">
      <div className="ld-bench-bar">
        <div className="ld-tabs" role="tablist" aria-label="Pilih mode pratinjau rangkaian">
          <button
            ref={tabElecRef}
            className="ld-tab"
            id="tab-elec"
            type="button"
            role="tab"
            aria-selected={mode === "electronic"}
            aria-controls="panel-elec"
            onClick={() => setMode("electronic")}
            onKeyDown={handleTabKeyDown}
          >
            Electronic Circuit
          </button>
          <button
            ref={tabLogicRef}
            className="ld-tab"
            id="tab-logic"
            type="button"
            role="tab"
            aria-selected={mode === "logic"}
            aria-controls="panel-logic"
            onClick={() => setMode("logic")}
            onKeyDown={handleTabKeyDown}
          >
            Logic Circuit
          </button>
        </div>
        <span className={`ld-live-dot${badgeIdle ? " is-idle" : ""}`} id="hero-sim-badge">
          <span className="ld-status-dot" aria-hidden="true" />
          <span id="hero-sim-badge-text">{badgeLabel}</span>
        </span>
      </div>

      {/* Panel Electronic Circuit */}
      <div id="panel-elec" role="tabpanel" aria-labelledby="tab-elec" hidden={mode !== "electronic"}>
        <div className="ld-svg-stage">
          <svg
            id="hero-preview-svg"
            className={`hero-svg${isOn ? " led-on" : ""}${!closed ? " is-open" : ""}`}
            viewBox="0 0 640 280"
            role="img"
            aria-label="Rangkaian sumber DC, saklar, resistor 330 ohm, dan LED"
          >
            <defs>
              <pattern id="elec-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path className="grid-line" d="M 20 0 L 0 0 0 20" />
              </pattern>
            </defs>
            <rect width="640" height="280" fill="url(#elec-grid)" />

            <path
              className="wire-base"
              d="M120 104V64H210 M290 64H360 M440 64H500V104 M500 184V220H120V184 M120 220V238"
            />
            <path
              ref={flowPathRef}
              id="hero-flow-path"
              className="wire-flow"
              d="M120 104V64H210 M290 64H360 M440 64H500V104 M500 184V220H120V184"
              style={{
                strokeWidth: flowMetrics.strokeWidth,
                opacity: flowMetrics.opacity,
                strokeDasharray: flowMetrics.dashArray,
              }}
            />

            <g transform="translate(120 144) rotate(90)">
              <path className="sym-stroke" d="M-40 0H-6M6 0H40M-6 -15V15M6 -9V9" />
            </g>
            <text className="svg-label svg-label-v" x="88" y="132" textAnchor="end" id="hero-v-svg">
              {voltage} V
            </text>
            <text className="svg-label" x="98" y="116" textAnchor="end">
              +
            </text>
            <text className="svg-label" x="98" y="180" textAnchor="end">
              −
            </text>

            <g
              className="switch-group"
              transform="translate(250 64)"
              id="hero-switch-trigger"
              role="button"
              tabIndex={0}
              aria-label="Klik untuk membuka atau menutup saklar"
              onClick={() => setClosed((c) => !c)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setClosed((c) => !c);
                }
              }}
            >
              <path className="sym-stroke" d="M-40 0H-18M18 0H40" />
              <circle className="sym-fill" cx="-18" cy="0" r="3" />
              <circle className="sym-fill" cx="18" cy="0" r="3" />
              <path
                id="hero-switch-blade"
                className="sym-stroke switch-blade"
                d={closed ? "M-18 0H18" : "M-18 0L14 -16"}
              />
              <rect className="switch-hit" x="-28" y="-24" width="56" height="40" />
            </g>
            <text className="svg-label" x="250" y="38" textAnchor="middle" id="hero-s-svg">
              {closed ? "Saklar (Tutup)" : "Saklar (Buka)"}
            </text>

            <g transform="translate(400 64)">
              <path
                className="sym-stroke"
                d="M-40 0H-24L-19 -10L-11 10L-3 -10L5 10L13 -10L21 10L25 0H40"
              />
            </g>
            <text className="svg-label" x="400" y="38" textAnchor="middle">
              R1 = 330 Ω
            </text>

            <g transform="translate(500 144) rotate(90)">
              <circle className="led-glow" cx="0" cy="0" r="22" />
              <path className="sym-stroke" d="M-40 0H-10M10 0H40M10 -12V12" />
              <path className="sym-stroke led-diode" d="M-10 -12V12L10 0Z" />
              <path
                className="sym-stroke"
                d="M1 -15L10 -24M5 -24H10V-19 M10 -11L19 -20M14 -20H19V-15"
              />
            </g>
            <text className="svg-label" x="528" y="148" textAnchor="start">
              LED (2 V)
            </text>

            <g transform="translate(120 256)">
              <path className="sym-stroke" d="M0 -18V-4M-14 -4H14M-9 3H9M-4 10H4" />
            </g>
            <text className="svg-label svg-label-i" x="315" y="246" textAnchor="middle" id="hero-i-svg">
              I = {isOn ? `${mAText} →` : "0 mA (Terputus)"}
            </text>
          </svg>
        </div>

        <figcaption className="ld-bench-foot">
          <div className="ld-readout" aria-live="polite">
            <span className="val-v" id="hero-read-v">
              Vs: {voltage} V
            </span>
            <span className="val-i" id="hero-read-i">
              Arus: {mAText}
            </span>
            <span id="hero-read-led">{isOn ? "LED: Menyala" : "LED: Padam"}</span>
          </div>
          <div className="ld-ctrl-group">
            <button
              className="ld-mini-btn"
              type="button"
              id="hero-toggle-switch"
              aria-pressed={closed}
              onClick={() => setClosed((c) => !c)}
            >
              {closed ? "Saklar: Tutup" : "Saklar: Buka"}
            </button>
            {[5, 9, 12, 24].map((v) => (
              <button
                key={v}
                className="ld-mini-btn"
                type="button"
                aria-pressed={voltage === v}
                onClick={() => setVoltage(v)}
              >
                {v} V
              </button>
            ))}
            <button
              className="ld-mini-btn"
              type="button"
              id="hero-speed-toggle"
              title="Ubah kecepatan animasi arus"
              onClick={() =>
                setFlowSpeed((s) => (s === 0.5 ? 1 : s === 1 ? 2 : 0.5))
              }
            >
              Laju: {flowSpeed}×
            </button>
            <a
              className="ld-mini-link"
              href="/simulator?mode=electronic&preset=led-basic"
              onClick={(e) => {
                e.preventDefault();
                onProtectedNav("/simulator?mode=electronic&preset=led-basic");
              }}
            >
              Buka di Papan →
            </a>
          </div>
        </figcaption>
      </div>

      {/* Panel Logic Circuit (Half Adder) */}
      <div id="panel-logic" role="tabpanel" aria-labelledby="tab-logic" hidden={mode !== "logic"}>
        <div className="ld-svg-stage">
          <svg
            id="logic-preview-svg"
            className="hero-svg"
            viewBox="0 0 640 280"
            role="img"
            aria-label="Simulasi interaktif Half Adder dengan gerbang XOR dan AND"
          >
            <defs>
              <pattern id="logic-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path className="grid-line" d="M 20 0 L 0 0 0 20" />
              </pattern>
            </defs>
            <rect width="640" height="280" fill="url(#logic-grid)" />

            <path
              id="wire-a"
              className={`logic-wire${inputA ? " is-high" : ""}`}
              d="M138 80H285 M198 80V180H285"
            />
            <path
              id="wire-b"
              className={`logic-wire${inputB ? " is-high" : ""}`}
              d="M138 204H224V104H285 M224 204H285"
            />
            <circle
              id="node-a"
              className={`logic-node${inputA ? " is-high" : ""}`}
              cx="198"
              cy="80"
              r="3.5"
            />
            <circle
              id="node-b"
              className={`logic-node${inputB ? " is-high" : ""}`}
              cx="224"
              cy="204"
              r="3.5"
            />

            <path
              id="wire-sum"
              className={`logic-wire${sum ? " is-high" : ""}`}
              d="M372 92H474"
            />
            <path
              id="wire-carry"
              className={`logic-wire${carry ? " is-high" : ""}`}
              d="M372 192H474"
            />

            <g
              id="logic-sw-a"
              className={`logic-switch${inputA ? " is-high" : ""}`}
              transform="translate(106 80)"
              role="button"
              tabIndex={0}
              aria-label="Ubah Input A"
              onClick={() => setInputA((v) => (v ? 0 : 1))}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setInputA((v) => (v ? 0 : 1));
                }
              }}
            >
              <rect className="logic-box" x="-30" y="-18" width="60" height="36" rx="8" />
              <text className="svg-label" x="-14" y="4" textAnchor="middle">
                A
              </text>
              <text id="logic-a-val" className="svg-label logic-val" x="14" y="4" textAnchor="middle">
                {inputA}
              </text>
            </g>

            <g
              id="logic-sw-b"
              className={`logic-switch${inputB ? " is-high" : ""}`}
              transform="translate(106 204)"
              role="button"
              tabIndex={0}
              aria-label="Ubah Input B"
              onClick={() => setInputB((v) => (v ? 0 : 1))}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setInputB((v) => (v ? 0 : 1));
                }
              }}
            >
              <rect className="logic-box" x="-30" y="-18" width="60" height="36" rx="8" />
              <text className="svg-label" x="-14" y="4" textAnchor="middle">
                B
              </text>
              <text id="logic-b-val" className="svg-label logic-val" x="14" y="4" textAnchor="middle">
                {inputB}
              </text>
            </g>

            <g transform="translate(285 62)">
              <path className="sym-stroke" d="M2 6Q14 30 2 54" />
              <path className="sym-stroke gate-fill" d="M12 6Q46 6 70 30Q46 54 12 54Q24 30 12 6Z" />
              <path className="sym-stroke" d="M70 30H87" />
              <text className="svg-label" x="40" y="34" textAnchor="middle">
                XOR
              </text>
            </g>

            <g transform="translate(285 162)">
              <path className="sym-stroke gate-fill" d="M10 6H44A24 24 0 0 1 44 54H10Z" />
              <path className="sym-stroke" d="M68 30H87" />
              <text className="svg-label" x="38" y="34" textAnchor="middle">
                AND
              </text>
            </g>

            <g
              id="lamp-sum"
              className={`logic-lamp${sum ? " is-lit" : ""}`}
              transform="translate(498 92)"
            >
              <circle className="lamp-halo" cx="0" cy="0" r="22" />
              <circle className="lamp-core" cx="0" cy="0" r="14" />
              <text id="logic-sum-val" className="svg-label lamp-bit" x="0" y="4" textAnchor="middle">
                {sum}
              </text>
              <text className="svg-label" x="24" y="4" textAnchor="start">
                SUM
              </text>
            </g>

            <g
              id="lamp-carry"
              className={`logic-lamp${carry ? " is-lit" : ""}`}
              transform="translate(498 192)"
            >
              <circle className="lamp-halo" cx="0" cy="0" r="22" />
              <circle className="lamp-core" cx="0" cy="0" r="14" />
              <text id="logic-carry-val" className="svg-label lamp-bit" x="0" y="4" textAnchor="middle">
                {carry}
              </text>
              <text className="svg-label" x="24" y="4" textAnchor="start">
                CARRY
              </text>
            </g>
          </svg>
        </div>

        <figcaption className="ld-bench-foot">
          <div className="ld-readout" aria-live="polite">
            <span id="logic-read-a" className={inputA ? "val-hi" : ""}>
              A = {inputA}
            </span>
            <span id="logic-read-b" className={inputB ? "val-hi" : ""}>
              B = {inputB}
            </span>
            <span id="logic-read-sum" className={sum ? "val-hi" : ""}>
              SUM = {sum}
            </span>
            <span id="logic-read-carry" className={carry ? "val-hi" : ""}>
              CARRY = {carry}
            </span>
          </div>
          <div className="ld-ctrl-group">
            <button
              className="ld-mini-btn"
              type="button"
              id="logic-btn-a"
              aria-pressed={Boolean(inputA)}
              onClick={() => setInputA((v) => (v ? 0 : 1))}
            >
              Input A: {inputA}
            </button>
            <button
              className="ld-mini-btn"
              type="button"
              id="logic-btn-b"
              aria-pressed={Boolean(inputB)}
              onClick={() => setInputB((v) => (v ? 0 : 1))}
            >
              Input B: {inputB}
            </button>
            <a
              className="ld-mini-link"
              href="/simulator?mode=logic&preset=half-adder"
              onClick={(e) => {
                e.preventDefault();
                onProtectedNav("/simulator?mode=logic&preset=half-adder");
              }}
            >
              Buka di Papan →
            </a>
          </div>
        </figcaption>
      </div>
    </figure>
  );
}
