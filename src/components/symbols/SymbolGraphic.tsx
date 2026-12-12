import { LED_COLORS } from "../../engine/symbols";
import type { CircuitMode, ComponentProps, LogicBit } from "../../types/circuit";

export interface SymbolStateView {
  brightness?: number;
  capVoltage?: number;
  value?: LogicBit;
  blown?: boolean;
  hexValue?: number | null;
  energized?: boolean;
  rpm?: number;
  spinDir?: -1 | 0 | 1;
  barBits?: LogicBit[];
  motorRotorRef?: (el: SVGGElement | null) => void;
}

// Bitmask 7-segmen: bit 0=a, 1=b, 2=c, 3=d, 4=e, 5=f, 6=g
const HEX_SEGMENTS = [
  0x3f, // 0
  0x06, // 1
  0x5b, // 2
  0x4f, // 3
  0x66, // 4
  0x6d, // 5
  0x7d, // 6
  0x07, // 7
  0x7f, // 8
  0x6f, // 9
  0x77, // A
  0x7c, // b
  0x39, // C
  0x5e, // d
  0x79, // E
  0x71, // F
];

interface SymbolGraphicProps {
  mode: CircuitMode;
  type: string;
  props?: ComponentProps;
  state?: SymbolStateView;
}

export function SymbolGraphic({
  mode,
  type,
  props = {},
  state = {},
}: SymbolGraphicProps) {
  if (type === "net-label") {
    const netText = (props.netName || "NET1").trim().toUpperCase().slice(0, 8) || "NET1";
    const isHigh = mode === "logic" && state.value === 1;
    return (
      <>
        <path d="M-20 0H-10" />
        <path
          className={`net-flag${isHigh ? " is-high" : ""}`}
          d="M-10 -11H36V11H-10L-16 0Z"
        />
        <text className="net-flag-text" x="12" y="4" textAnchor="middle">
          {netText}
        </text>
      </>
    );
  }

  if (type === "note") {
    const text = props.text || (mode === "logic" ? "Blok Logika" : "Catatan");
    const col = props.noteColor || (mode === "logic" ? "#34d399" : "#38bdf8");
    if (props.noteStyle === "box") {
      const w = Math.max(120, Math.min(640, props.noteWidth || 220));
      const h = Math.max(80, Math.min(480, props.noteHeight || 140));
      return (
        <>
          <rect
            className="note-box-frame"
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            rx="10"
            style={{ stroke: col, pointerEvents: "none" }}
          />
          <rect
            className="note-box-header"
            x={-w / 2}
            y={-h / 2}
            width={w}
            height="22"
            rx="10"
            style={{ stroke: col }}
          />
          <text className="note-box-title" x={-w / 2 + 10} y={-h / 2 + 15} style={{ fill: col }}>
            {text.slice(0, 32)}
          </text>
        </>
      );
    }
    const pillW = Math.max(96, Math.min(280, text.length * 6.8 + 22));
    return (
      <>
        <rect
          className="note-label-bg"
          x={-pillW / 2}
          y="-14"
          width={pillW}
          height="28"
          rx="7"
          style={{ stroke: col }}
        />
        <text className="note-text" x="0" y="4" textAnchor="middle">
          {text.slice(0, 36)}
        </text>
      </>
    );
  }

  if (type === "subcircuit" && props.subcircuit) {
    const def = props.subcircuit;
    const ys = def.pins.map((p) => p.y);
    const minY = ys.length ? Math.min(...ys) : -20;
    const maxY = ys.length ? Math.max(...ys) : 20;
    const topY = minY - 18;
    const botY = maxY + 18;
    const h = Math.max(48, botY - topY);
    const midY = (topY + botY) / 2;
    return (
      <>
        {def.pins.map((pin) => {
          const onLeft = pin.x < 0;
          const xEdge = onLeft ? -42 : 42;
          return (
            <g key={pin.name}>
              <path d={`M${pin.x} ${pin.y}H${xEdge}`} />
              <text
                className="mux-pin-label"
                x={onLeft ? -36 : 36}
                y={pin.y + 3}
                textAnchor={onLeft ? "start" : "end"}
              >
                {pin.label}
              </text>
            </g>
          );
        })}
        <rect className="subcircuit-body" x="-42" y={topY} width="84" height={h} rx="6" />
        <path className="subcircuit-notch" d={`M-8 ${topY}A8 8 0 0 0 8 ${topY}`} />
        <text className="logic-state-text" x="0" y={midY + 3} textAnchor="middle" style={{ fontSize: "10px" }}>
          {def.name.slice(0, 10)}
        </text>
      </>
    );
  }

  if (mode === "logic") {
    switch (type) {
      case "and":
        return (
          <>
            <path d="M-40 -20H-22M-40 20H-22" />
            <path className="logic-fill" d="M-22 -24H-2A24 24 0 0 1 -2 24H-22Z" />
            <path d="M22 0H40" />
          </>
        );
      case "and3":
        return (
          <>
            <path d="M-40 -20H-22M-40 0H-22M-40 20H-22" />
            <path className="logic-fill" d="M-22 -24H-2A24 24 0 0 1 -2 24H-22Z" />
            <path d="M22 0H40" />
          </>
        );
      case "nand":
        return (
          <>
            <path d="M-40 -20H-22M-40 20H-22" />
            <path className="logic-fill" d="M-22 -24H-4A24 24 0 0 1 -4 24H-22Z" />
            <circle cx="24" cy="0" r="4.5" />
            <path d="M28.5 0H40" />
          </>
        );
      case "or":
        return (
          <>
            <path d="M-40 -20H-22M-40 20H-22" />
            <path className="logic-fill" d="M-24 -24Q2 -24 22 0Q2 24 -24 24Q-13 0 -24 -24Z" />
            <path d="M22 0H40" />
          </>
        );
      case "or3":
        return (
          <>
            <path d="M-40 -20H-22M-40 0H-20M-40 20H-22" />
            <path className="logic-fill" d="M-24 -24Q2 -24 22 0Q2 24 -24 24Q-13 0 -24 -24Z" />
            <path d="M22 0H40" />
          </>
        );
      case "nor":
        return (
          <>
            <path d="M-40 -20H-22M-40 20H-22" />
            <path className="logic-fill" d="M-24 -24Q0 -24 20 0Q0 24 -24 24Q-13 0 -24 -24Z" />
            <circle cx="24.5" cy="0" r="4.5" />
            <path d="M29 0H40" />
          </>
        );
      case "xor":
        return (
          <>
            <path d="M-40 -20H-26M-40 20H-26" />
            <path d="M-30 -24Q-19 0 -30 24" />
            <path className="logic-fill" d="M-22 -24Q2 -24 22 0Q2 24 -22 24Q-11 0 -22 -24Z" />
            <path d="M22 0H40" />
          </>
        );
      case "xnor":
        return (
          <>
            <path d="M-40 -20H-26M-40 20H-26" />
            <path d="M-30 -24Q-19 0 -30 24" />
            <path className="logic-fill" d="M-22 -24Q0 -24 20 0Q0 24 -22 24Q-11 0 -22 -24Z" />
            <circle cx="24.5" cy="0" r="4.5" />
            <path d="M29 0H40" />
          </>
        );
      case "not":
        return (
          <>
            <path d="M-40 0H-22" />
            <path className="logic-fill" d="M-22 -18L16 0L-22 18Z" />
            <circle cx="20.5" cy="0" r="4.5" />
            <path d="M25 0H40" />
          </>
        );
      case "buffer":
        return (
          <>
            <path d="M-40 0H-22" />
            <path className="logic-fill" d="M-22 -18L20 0L-22 18Z" />
            <path d="M20 0H40" />
          </>
        );
      case "mux2":
        return (
          <>
            <path d="M-40 -20H-22M-40 20H-22M0 40V22M22 0H40" />
            <path className="logic-fill" d="M-22 -28L22 -16V16L-22 28Z" />
            <text className="mux-pin-label" x="-15" y="-17">
              0
            </text>
            <text className="mux-pin-label" x="-15" y="22">
              1
            </text>
            <text className="mux-pin-label" x="0" y="16" textAnchor="middle">
              S
            </text>
            <text className="logic-state-text" x="2" y="4" textAnchor="middle" style={{ fontSize: "10px" }}>
              MUX
            </text>
          </>
        );
      case "half-adder-ic":
        return (
          <>
            <path d="M-40 -20H-22M-40 20H-22M22 -20H40M22 20H40" />
            <rect className="logic-fill" x="-22" y="-28" width="44" height="56" rx="5" />
            <text className="mux-pin-label" x="-16" y="-16">
              A
            </text>
            <text className="mux-pin-label" x="-16" y="23">
              B
            </text>
            <text className="mux-pin-label" x="15" y="-16" textAnchor="end">
              S
            </text>
            <text className="mux-pin-label" x="15" y="23" textAnchor="end">
              C
            </text>
            <text className="logic-state-text" x="0" y="4" textAnchor="middle" style={{ fontSize: "11px" }}>
              HA
            </text>
          </>
        );
      case "switch": {
        const val = props.value ? 1 : 0;
        return (
          <>
            <rect className="logic-fill" x="-22" y="-18" width="44" height="36" rx="6" />
            <path d="M22 0H40" />
            <text className="logic-state-text" x="0" y="5" textAnchor="middle">
              {val}
            </text>
            <rect className="bp-switch-hit" x="-24" y="-20" width="48" height="40" />
          </>
        );
      }
      case "clock":
        return (
          <>
            <rect className="logic-fill" x="-22" y="-18" width="44" height="36" rx="6" />
            <path d="M-13 6V-6H-3V6H7V-6H13M22 0H40" />
          </>
        );
      case "high":
        return (
          <>
            <rect className="logic-fill" x="-20" y="-18" width="40" height="36" rx="6" />
            <path d="M20 0H40" />
            <text className="logic-state-text" x="0" y="5" textAnchor="middle">
              1
            </text>
          </>
        );
      case "low":
        return (
          <>
            <rect className="logic-fill" x="-20" y="-18" width="40" height="36" rx="6" />
            <path d="M20 0H40" />
            <text className="logic-state-text" x="0" y="5" textAnchor="middle">
              0
            </text>
          </>
        );
      case "lamp":
        return (
          <>
            <path d="M-40 0H-16" />
            <circle className="logic-lamp-glow" cx="6" cy="0" r="24" />
            <circle className="logic-lamp-core" cx="6" cy="0" r="16" />
            <path d="M-4 -10L16 10M16 -10L-4 10" />
          </>
        );
      case "probe": {
        const display =
          state.value === null || state.value === undefined ? "—" : String(state.value);
        return (
          <>
            <path d="M-40 0H-20" />
            <rect className="logic-fill" x="-20" y="-18" width="40" height="36" rx="6" />
            <text className="logic-state-text" x="0" y="5" textAnchor="middle">
              {display}
            </text>
          </>
        );
      }
      case "hex-display": {
        const hv = state.hexValue;
        const mask = hv !== null && hv !== undefined ? HEX_SEGMENTS[hv & 0xf] : 0;
        const segClass = (bit: number) => `hex-seg${(mask & (1 << bit)) !== 0 ? " seg-on" : ""}`;
        return (
          <>
            <path d="M-40 -40H-20M-40 -20H-20M-40 0H-20M-40 20H-20" />
            <rect className="hex-housing" x="-20" y="-44" width="48" height="72" rx="6" />
            {/* 7-segment display paths */}
            <path className={segClass(0)} d="M-6 -32H14" />
            <path className={segClass(1)} d="M16 -29V-11" />
            <path className={segClass(2)} d="M16 -5V13" />
            <path className={segClass(3)} d="M-6 16H14" />
            <path className={segClass(4)} d="M-8 -5V13" />
            <path className={segClass(5)} d="M-8 -29V-11" />
            <path className={segClass(6)} d="M-6 -8H14" />
          </>
        );
      }
      case "sr-latch":
        return (
          <>
            <path d="M-40 -20H-22M-40 20H-22M22 -20H40M22 20H40" />
            <rect className="logic-fill" x="-22" y="-28" width="44" height="56" rx="5" />
            <text className="mux-pin-label" x="-16" y="-16">S</text>
            <text className="mux-pin-label" x="-16" y="23">R</text>
            <text className="mux-pin-label" x="15" y="-16" textAnchor="end">Q</text>
            <text className="mux-pin-label" x="15" y="23" textAnchor="end">Q̅</text>
            <text className="logic-state-text" x="0" y="4" textAnchor="middle" style={{ fontSize: "10px" }}>
              SR
            </text>
          </>
        );
      case "dff":
        return (
          <>
            <path d="M-40 -20H-22M-40 20H-22M22 -20H40M22 20H40" />
            <rect className="logic-fill" x="-22" y="-28" width="44" height="56" rx="5" />
            <path d="M-22 15L-15 20L-22 25" />
            <text className="mux-pin-label" x="-16" y="-16">D</text>
            <text className="mux-pin-label" x="15" y="-16" textAnchor="end">Q</text>
            <text className="mux-pin-label" x="15" y="23" textAnchor="end">Q̅</text>
            <text className="logic-state-text" x="0" y="4" textAnchor="middle" style={{ fontSize: "10px" }}>
              DFF
            </text>
          </>
        );
      case "jkff":
        return (
          <>
            <path d="M-40 -20H-22M-40 0H-22M-40 20H-22M22 -20H40M22 20H40" />
            <rect className="logic-fill" x="-22" y="-28" width="44" height="56" rx="5" />
            <path d="M-22 -4L-15 0L-22 4" />
            <text className="mux-pin-label" x="-16" y="-16">J</text>
            <text className="mux-pin-label" x="-16" y="23">K</text>
            <text className="mux-pin-label" x="15" y="-16" textAnchor="end">Q</text>
            <text className="mux-pin-label" x="15" y="23" textAnchor="end">Q̅</text>
            <text className="logic-state-text" x="2" y="4" textAnchor="middle" style={{ fontSize: "10px" }}>
              JK
            </text>
          </>
        );
      case "counter4": {
        const cnt = (props.count ?? 0) & 0xf;
        return (
          <>
            <path d="M-40 -20H-22M-40 20H-22M22 -40H40M22 -20H40M22 0H40M22 20H40" />
            <rect className="logic-fill" x="-22" y="-44" width="44" height="72" rx="5" />
            <path d="M-22 -25L-15 -20L-22 -15" />
            <text className="mux-pin-label" x="-16" y="23">RST</text>
            <text className="mux-pin-label" x="17" y="-37" textAnchor="end">8</text>
            <text className="mux-pin-label" x="17" y="-17" textAnchor="end">4</text>
            <text className="mux-pin-label" x="17" y="3" textAnchor="end">2</text>
            <text className="mux-pin-label" x="17" y="23" textAnchor="end">1</text>
            <text className="logic-state-text" x="0" y="-4" textAnchor="middle" style={{ fontSize: "13px" }}>
              {cnt.toString(16).toUpperCase()}
            </text>
          </>
        );
      }
      case "shift-reg4": {
        const cnt = (props.count ?? 0) & 0xf;
        return (
          <>
            <path d="M-40 -20H-22M-40 0H-22M-40 20H-22M22 -40H40M22 -20H40M22 0H40M22 20H40" />
            <rect className="logic-fill" x="-22" y="-44" width="44" height="72" rx="5" />
            <path d="M-22 -4L-15 0L-22 4" />
            <text className="mux-pin-label" x="-16" y="-16">IN</text>
            <text className="mux-pin-label" x="-16" y="23">R</text>
            <text className="mux-pin-label" x="17" y="-37" textAnchor="end">3</text>
            <text className="mux-pin-label" x="17" y="-17" textAnchor="end">2</text>
            <text className="mux-pin-label" x="17" y="3" textAnchor="end">1</text>
            <text className="mux-pin-label" x="17" y="23" textAnchor="end">0</text>
            <text className="logic-state-text" x="0" y="-4" textAnchor="middle" style={{ fontSize: "12px" }}>
              {cnt.toString(2).padStart(4, "0")}
            </text>
          </>
        );
      }
      case "full-adder-ic":
        return (
          <>
            <path d="M-40 -20H-22M-40 0H-22M-40 20H-22M22 -20H40M22 20H40" />
            <rect className="logic-fill" x="-22" y="-28" width="44" height="56" rx="5" />
            <text className="mux-pin-label" x="-16" y="-16">A</text>
            <text className="mux-pin-label" x="-16" y="3">B</text>
            <text className="mux-pin-label" x="-16" y="23">Ci</text>
            <text className="mux-pin-label" x="16" y="-16" textAnchor="end">S</text>
            <text className="mux-pin-label" x="16" y="23" textAnchor="end">Co</text>
            <text className="logic-state-text" x="0" y="4" textAnchor="middle" style={{ fontSize: "11px" }}>
              FA
            </text>
          </>
        );
      case "mux4":
        return (
          <>
            <path d="M-40 -40H-22M-40 -20H-22M-40 0H-22M-40 20H-22M-20 60V30M20 60V24M22 0H40" />
            <path className="logic-fill" d="M-22 -46L22 -22V22L-22 36Z" />
            <text className="mux-pin-label" x="-15" y="-36">0</text>
            <text className="mux-pin-label" x="-15" y="-16">1</text>
            <text className="mux-pin-label" x="-15" y="4">2</text>
            <text className="mux-pin-label" x="-15" y="24">3</text>
            <text className="logic-state-text" x="2" y="-2" textAnchor="middle" style={{ fontSize: "10px" }}>
              MUX4
            </text>
          </>
        );
      case "bcd-decoder":
        return (
          <>
            <path d="M-40 -40H-22M-40 -20H-22M-40 0H-22M-40 20H-22M22 -60H40M22 -40H40M22 -20H40M22 0H40M22 20H40M22 40H40M22 60H40" />
            <rect className="logic-fill" x="-22" y="-66" width="44" height="132" rx="5" />
            <text className="logic-state-text" x="0" y="4" textAnchor="middle" style={{ fontSize: "10px" }}>
              BCD
            </text>
            <text className="mux-pin-label" x="17" y="-56" textAnchor="end">a</text>
            <text className="mux-pin-label" x="17" y="-36" textAnchor="end">b</text>
            <text className="mux-pin-label" x="17" y="-16" textAnchor="end">c</text>
            <text className="mux-pin-label" x="17" y="4" textAnchor="end">d</text>
            <text className="mux-pin-label" x="17" y="24" textAnchor="end">e</text>
            <text className="mux-pin-label" x="17" y="44" textAnchor="end">f</text>
            <text className="mux-pin-label" x="17" y="64" textAnchor="end">g</text>
          </>
        );
      case "decoder3to8":
        return (
          <>
            <path d="M-40 -60H-24M-40 -20H-24M-40 20H-24M-40 60H-24M24 -80H40M24 -60H40M24 -40H40M24 -20H40M24 0H40M24 20H40M24 40H40M24 60H40" />
            <rect className="logic-fill" x="-24" y="-88" width="48" height="156" rx="5" />
            <text className="mux-pin-label" x="-18" y="-57">A2</text>
            <text className="mux-pin-label" x="-18" y="-17">A1</text>
            <text className="mux-pin-label" x="-18" y="23">A0</text>
            <text className="mux-pin-label" x="-18" y="63">EN</text>
            {["0", "1", "2", "3", "4", "5", "6", "7"].map((n, i) => (
              <text key={n} className="mux-pin-label" x="18" y={-77 + i * 20} textAnchor="end">
                Y{n}
              </text>
            ))}
            <text className="logic-state-text" x="0" y="3" textAnchor="middle" style={{ fontSize: "9.5px" }}>
              3:8
            </text>
          </>
        );
      case "comparator4":
        return (
          <>
            <path d="M-40 -80H-24M-40 -60H-24M-40 -40H-24M-40 -20H-24M-40 0H-24M-40 20H-24M-40 40H-24M-40 60H-24M24 -40H40M24 0H40M24 40H40" />
            <rect className="logic-fill" x="-24" y="-88" width="48" height="156" rx="5" />
            <text className="mux-pin-label" x="-18" y="-50">A</text>
            <text className="mux-pin-label" x="-18" y="30">B</text>
            <text className="mux-pin-label" x="18" y="-37" textAnchor="end">&gt;</text>
            <text className="mux-pin-label" x="18" y="3" textAnchor="end">=</text>
            <text className="mux-pin-label" x="18" y="43" textAnchor="end">&lt;</text>
            <text className="logic-state-text" x="0" y="3" textAnchor="middle" style={{ fontSize: "10px" }}>
              CMP
            </text>
          </>
        );
      case "alu4":
        return (
          <>
            <path d="M-40 -100H-26M-40 -80H-26M-40 -60H-26M-40 -40H-26M-40 -20H-26M-40 0H-26M-40 20H-26M-40 40H-26M-40 60H-26M-40 80H-26M26 -60H40M26 -40H40M26 -20H40M26 0H40M26 40H40M26 60H40" />
            <rect className="logic-fill" x="-26" y="-108" width="52" height="196" rx="5" />
            <text className="mux-pin-label" x="-20" y="-66">A[3:0]</text>
            <text className="mux-pin-label" x="-20" y="14">B[3:0]</text>
            <text className="mux-pin-label" x="-20" y="72">OP</text>
            <text className="mux-pin-label" x="20" y="-26" textAnchor="end">R</text>
            <text className="mux-pin-label" x="20" y="43" textAnchor="end">C</text>
            <text className="mux-pin-label" x="20" y="63" textAnchor="end">Z</text>
            <text className="logic-state-text" x="0" y="-4" textAnchor="middle" style={{ fontSize: "11px" }}>
              ALU4
            </text>
          </>
        );
      case "led-bar": {
        const bits = state.barBits || [];
        return (
          <>
            <path d="M-40 -80H-24M-40 -60H-24M-40 -40H-24M-40 -20H-24M-40 0H-24M-40 20H-24M-40 40H-24M-40 60H-24" />
            <rect className="hex-housing" x="-24" y="-90" width="52" height="160" rx="6" />
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
              const on = bits[i] === 1;
              return (
                <rect
                  key={i}
                  className={`led-bar-seg${on ? " is-on" : ""}`}
                  x="-14"
                  y={-85 + i * 20}
                  width="32"
                  height="10"
                  rx="3"
                />
              );
            })}
          </>
        );
      }
      default:
        return null;
    }
  }

  switch (type) {
    case "dc-source":
      return (
        <>
          <path d="M-40 0H-6M6 0H40M-6 -16V16M6 -9V9" />
          <text className="sym-plus" x="-16" y="-10" textAnchor="middle">
            +
          </text>
          <text className="sym-minus" x="16" y="-10" textAnchor="middle">
            −
          </text>
        </>
      );
    case "ac-source": {
      const wf = props.waveform || "sine";
      const glyph =
        wf === "square"
          ? "M-8 3V-5H0V5H8V-3"
          : wf === "triangle"
            ? "M-9 3L-3 -5L3 5L9 -3"
            : "M-9 0Q-4.5 -8 0 0Q4.5 8 9 0";
      return (
        <>
          <path d="M-40 0H-15M15 0H40" />
          <circle className="logic-fill" cx="0" cy="0" r="15" />
          <path d={glyph} />
          <text className="sym-plus" x="-22" y="-10" textAnchor="middle">
            +
          </text>
          <text className="sym-minus" x="22" y="-10" textAnchor="middle">
            −
          </text>
        </>
      );
    }
    case "current-source":
      return (
        <>
          <path d="M-40 0H-15M15 0H40" />
          <circle cx="0" cy="0" r="15" />
          <path d="M-9 0H9M4 -5L9 0L4 5" />
        </>
      );
    case "resistor":
      return (
        <path d="M-40 0H-24L-19 -10L-11 10L-3 -10L5 10L13 -10L21 10L25 0H40" />
      );
    case "capacitor": {
      const capV = Math.abs(state.capVoltage || 0);
      const ratio = Math.min(1, capV / 12);
      const barW = Number((ratio * 24).toFixed(1));
      return (
        <>
          <path d="M-40 0H-5M5 0H40M-5 -15V15M5 -15V15" />
          <rect className="cap-meter" x="-12" y="19" width={barW} height="3" rx="1.5" />
        </>
      );
    }
    case "inductor":
      return (
        <>
          <path d="M-40 0H-24M24 0H40" />
          <path d="M-24 0A6 6 0 0 1 -12 0A6 6 0 0 1 0 0A6 6 0 0 1 12 0A6 6 0 0 1 24 0" />
        </>
      );
    case "potentiometer": {
      const wiperPct = Math.max(0, Math.min(100, props.wiper ?? 50));
      const dotX = Number((-18 + (wiperPct / 100) * 36).toFixed(1));
      return (
        <>
          <path d="M-40 0H-24L-19 -10L-11 10L-3 -10L5 10L13 -10L21 10L25 0H40" />
          <path d="M0 -40V-12M-5 -18L0 -11L5 -18" />
          <circle className="cap-meter" cx={dotX} cy="15" r="2.6" />
        </>
      );
    }
    case "led": {
      const bright = Math.max(0, Math.min(1, state.brightness || 0));
      const col = LED_COLORS[props.color || "amber"] || LED_COLORS.amber;
      const glowStyle =
        bright > 0.02 ? { fill: col, opacity: Number((bright * 0.42).toFixed(2)) } : { opacity: 0 };
      const bodyStyle = bright > 0.02 ? { fill: col, stroke: col } : undefined;
      const rayStyle =
        bright > 0.02
          ? { stroke: col, opacity: Number((0.35 + bright * 0.65).toFixed(2)) }
          : undefined;
      return (
        <>
          <circle className="led-glow" cx="0" cy="0" r="22" style={glowStyle} />
          <path d="M-40 0H-10M10 0H40M10 -12V12" />
          <path className="led-body" d="M-10 -12V12L10 0Z" style={bodyStyle} />
          <g className="led-emit" style={rayStyle}>
            <path d="M1 -15L10 -24M5 -24H10V-19" />
            <path d="M10 -11L19 -20M14 -20H19V-15" />
          </g>
        </>
      );
    }
    case "diode":
      return <path d="M-40 0H-10M10 0H40M-10 -12V12L10 0Z M10 -12V12" />;
    case "zener":
      return <path d="M-40 0H-10M10 0H40M-10 -12V12L10 0Z M5 -14L10 -12V12L15 14" />;
    case "npn":
      return (
        <>
          <circle className="logic-fill" cx="4" cy="0" r="19" />
          <path d="M-40 0H-6M-6 -13V13M-6 -6L20 -26V-40M-6 6L20 26V40" />
          <path className="sym-fill" d="M12 20L17 24L11 27Z" />
        </>
      );
    case "nmos":
      return (
        <>
          <circle className="logic-fill" cx="4" cy="0" r="19" />
          <path d="M-40 0H-12M-12 -12V12M-7 -13V-7M-7 -3V3M-7 7V13M-7 -10H20V-40M-7 0H20V40M-7 10H20" />
          <path className="sym-fill" d="M-4 0L3 -4V4Z" />
        </>
      );
    case "opamp":
      return (
        <>
          <path d="M-40 -20H-24M-40 20H-24M24 0H40" />
          <path className="logic-fill" d="M-24 -28L24 0L-24 28Z" />
          <text className="sym-plus" x="-15" y="-10" textAnchor="middle">+</text>
          <text className="sym-minus" x="-15" y="18" textAnchor="middle">−</text>
        </>
      );
    case "lamp": {
      const bright = Math.max(0, Math.min(1, state.brightness || 0));
      const glow =
        bright > 0.02 ? { opacity: Number((bright * 0.55).toFixed(2)) } : { opacity: 0 };
      return (
        <>
          <circle className="bulb-glow" cx="0" cy="0" r="22" style={glow} />
          <path d="M-40 0H-15M15 0H40M-10 -10L10 10M10 -10L-10 10" />
          <circle cx="0" cy="0" r="15" />
        </>
      );
    }
    case "switch": {
      const closed = props.closed !== false;
      const blade = closed ? "M-18 0H18" : "M-18 0L14 -16";
      return (
        <>
          <path d="M-40 0H-18M18 0H40" />
          <circle className="sym-fill" cx="-18" cy="0" r="3" />
          <circle className="sym-fill" cx="18" cy="0" r="3" />
          <path d={blade} />
          <rect className="bp-switch-hit" x="-22" y="-20" width="44" height="32" />
        </>
      );
    }
    case "push-button": {
      const pressed = Boolean(props.closed);
      const yBar = pressed ? -4 : -13;
      return (
        <>
          <path d="M-40 0H-18M18 0H40" />
          <circle className="sym-fill" cx="-18" cy="0" r="3" />
          <circle className="sym-fill" cx="18" cy="0" r="3" />
          <path d={`M-18 ${yBar}H18M0 ${yBar}V${yBar - 9}M-6 ${yBar - 9}H6`} />
          <rect className="bp-momentary-hit" x="-24" y="-24" width="48" height="38" />
        </>
      );
    }
    case "buzzer": {
      const buzz = Boolean(state.energized);
      return (
        <>
          <path d="M-40 0H-16M16 0H40" />
          <path className="logic-fill" d="M-16 -12V12H-4L12 18V-18L-4 -12Z" />
          {buzz ? (
            <path className="buzzer-wave" d="M19 -8A10 10 0 0 1 19 8M24 -13A16 16 0 0 1 24 13" />
          ) : null}
        </>
      );
    }
    case "relay": {
      const on = Boolean(state.energized);
      return (
        <>
          <rect className="relay-housing" x="-26" y="-32" width="52" height="64" rx="5" />
          {/* Coil side */}
          <path d="M-40 -20H-18M-40 20H-18" />
          <path d="M-18 -20V-12A6 6 0 0 1 -18 0A6 6 0 0 1 -18 12V20" />
          {/* Dashed magnetic link */}
          <path className="relay-coil-sep" d="M-4 -20V20" />
          {/* Contact side */}
          <path d="M14 -20H40M14 20H40" />
          <circle className="sym-fill" cx="14" cy="-20" r="2.5" />
          <circle className="sym-fill" cx="14" cy="20" r="2.5" />
          <path d={on ? "M14 -20V20" : "M14 -20L4 14"} />
        </>
      );
    }
    case "fuse": {
      const isBlown = Boolean(props.blown || state.blown);
      return (
        <>
          <path d="M-40 0H-18M18 0H40" />
          <rect x="-18" y="-9" width="36" height="18" rx="2" />
          {isBlown ? (
            <path className="fuse-blown" d="M-18 0H-5M5 0H18M-4 -4L4 4M4 -4L-4 4" />
          ) : (
            <path d="M-18 0H18" />
          )}
        </>
      );
    }
    case "voltmeter":
      return (
        <>
          <path d="M-40 0H-16M16 0H40" />
          <circle className="logic-fill" cx="0" cy="0" r="16" />
          <text className="sym-plus" x="-24" y="-8" textAnchor="middle">
            +
          </text>
          <text className="sym-minus" x="24" y="-8" textAnchor="middle">
            −
          </text>
          <text className="meter-letter meter-v" x="0" y="5" textAnchor="middle">
            V
          </text>
        </>
      );
    case "ammeter":
      return (
        <>
          <path d="M-40 0H-16M16 0H40" />
          <circle className="logic-fill" cx="0" cy="0" r="16" />
          <text className="sym-plus" x="-24" y="-8" textAnchor="middle">
            +
          </text>
          <text className="sym-minus" x="24" y="-8" textAnchor="middle">
            −
          </text>
          <text className="meter-letter meter-a" x="0" y="5" textAnchor="middle">
            A
          </text>
        </>
      );
    case "ground":
      return <path d="M0 -20V-4M-14 -4H14M-9 3H9M-4 10H4" />;
    case "dc-motor":
      return (
        <>
          <path d="M-40 0H-18M18 0H40" />
          <rect className="sym-fill" x="-21" y="-5" width="4" height="10" rx="1" />
          <rect className="sym-fill" x="17" y="-5" width="4" height="10" rx="1" />
          <circle className="logic-fill" cx="0" cy="0" r="18" />
          <g ref={state.motorRotorRef} className="motor-rotor">
            <path d="M0 -13V13M-13 0H13" />
          </g>
          <circle className="logic-fill" cx="0" cy="0" r="7.5" />
          <text className="meter-letter" x="0" y="3.5" textAnchor="middle" style={{ fontSize: "10px", fill: "currentColor" }}>
            M
          </text>
        </>
      );
    case "ldr": {
      const lux = Math.max(0, Math.min(100, props.lightLevel ?? 50));
      const glowOp = Number(((lux / 100) * 0.35).toFixed(2));
      return (
        <>
          <circle className="ldr-glow" cx="0" cy="0" r="17" style={{ opacity: glowOp }} />
          <path d="M-40 0H-18L-13 -7L-6 7L1 -7L8 7L14 -7L18 0H40" />
          <circle cx="0" cy="0" r="17" />
          <path className="led-emit" d="M-19 -23L-10 -14M-15 -14H-10V-19M-9 -26L0 -17M-5 -17H0V-22" />
        </>
      );
    }
    case "thermistor":
      return (
        <>
          <path d="M-40 0H-20M20 0H40" />
          <rect className="logic-fill" x="-20" y="-9" width="40" height="18" rx="2" />
          <path d="M-15 15L14 -14H20" />
          <text className="mux-pin-label" x="15" y="-16">t°</text>
        </>
      );
    case "regulator-7805":
      return (
        <>
          <path d="M-40 0H-24M24 0H40M0 18V40" />
          <rect className="logic-fill" x="-24" y="-18" width="48" height="36" rx="4" />
          <text className="logic-state-text" x="0" y="2" textAnchor="middle" style={{ fontSize: "10.5px" }}>
            {props.vOut && props.vOut !== 5 ? `${props.vOut}V` : "7805"}
          </text>
          <text className="mux-pin-label" x="-20" y="3">IN</text>
          <text className="mux-pin-label" x="20" y="3" textAnchor="end">OUT</text>
          <text className="mux-pin-label" x="0" y="14" textAnchor="middle">GND</text>
        </>
      );
    case "bridge-rectifier":
      return (
        <>
          <path d="M-40 -20H-18M-40 20H-18M18 -20H40M18 20H40" />
          <path className="logic-fill" d="M0 -28L28 0L0 28L-28 0Z" />
          <text className="mux-pin-label" x="-16" y="-2">~</text>
          <text className="mux-pin-label" x="16" y="-2" textAnchor="end">+</text>
          <text className="mux-pin-label" x="16" y="10" textAnchor="end">−</text>
          <path d="M-8 -4L0 -12L8 -4M-8 4L0 12L8 4" />
        </>
      );
    case "transformer":
      return (
        <>
          <path d="M-40 -20H-18M-40 20H-18M18 -20H40M18 20H40" />
          <path d="M-18 -20V-14A5 5 0 0 1 -18 -4A5 5 0 0 1 -18 6A5 5 0 0 1 -18 16V20" />
          <path d="M-3 -20V20M3 -20V20" />
          <path d="M18 -20V-14A5 5 0 0 0 18 -4A5 5 0 0 0 18 6A5 5 0 0 0 18 16V20" />
        </>
      );
    case "timer-555":
      return (
        <>
          <path d="M-40 -20H-24M-40 20H-24M24 -20H40M24 20H40" />
          <rect className="logic-fill" x="-24" y="-30" width="48" height="60" rx="5" />
          <path className="subcircuit-notch" d="M-6 -30A6 6 0 0 0 6 -30" />
          <text className="logic-state-text" x="0" y="4" textAnchor="middle" style={{ fontSize: "11px" }}>
            555
          </text>
          <text className="mux-pin-label" x="-20" y="-17">VCC</text>
          <text className="mux-pin-label" x="-20" y="23">TRG</text>
          <text className="mux-pin-label" x="20" y="-17" textAnchor="end">OUT</text>
          <text className="mux-pin-label" x="20" y="23" textAnchor="end">GND</text>
        </>
      );
    default:
      return null;
  }
}
