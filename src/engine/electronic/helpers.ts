import type { ComponentProps } from "../../types/circuit";

export function computeLdrResistance(lightLevel = 50): number {
  const pct = Math.max(0, Math.min(100, Number.isFinite(Number(lightLevel)) ? Number(lightLevel) : 50));
  return 100000 * Math.pow(0.002, pct / 100);
}

export function computeThermistorResistance(tempC = 25, r25 = 10000): number {
  const t = Math.max(-20, Math.min(150, Number.isFinite(Number(tempC)) ? Number(tempC) : 25));
  const rBase = Math.max(100, Number(r25) > 0 ? Number(r25) : 10000);
  return rBase * Math.exp(3950 * (1 / (t + 273.15) - 1 / 298.15));
}

export function computeAcVoltage(props: ComponentProps, simTime: number): number {
  const amp = Number.isFinite(Number(props.amplitude)) ? Number(props.amplitude) : 9;
  const freq = Math.max(0.1, Number(props.freq) || 1);
  const offset = Number.isFinite(Number(props.dcOffset)) ? Number(props.dcOffset) : 0;
  const phase = 2 * Math.PI * freq * simTime;
  const waveform = props.waveform || "sine";
  if (waveform === "square") {
    return offset + (Math.sin(phase) >= 0 ? amp : -amp);
  }
  if (waveform === "triangle") {
    return offset + amp * (2 / Math.PI) * Math.asin(Math.sin(phase));
  }
  return offset + amp * Math.sin(phase);
}

export const R_WIRE = 1e-3;
export const G_WIRE = 1 / R_WIRE;
export const G_MIN = 1e-9;

const numFmt = new Intl.NumberFormat("id-ID", { maximumSignificantDigits: 4 });
const sciFmt = new Intl.NumberFormat("id-ID", {
  notation: "scientific",
  maximumSignificantDigits: 3,
});
const SI_PREFIXES: ReadonlyArray<readonly [number, string]> = [
  [1e6, "M"],
  [1e3, "k"],
  [1, ""],
  [1e-3, "m"],
  [1e-6, "µ"],
  [1e-9, "n"],
];

export function formatSI(value: number, unit = ""): string {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) < 1e-12) return "0" + (unit ? " " + unit : "");
  const mag = Math.abs(value);
  if (mag >= 1e9 || mag < 1e-12) {
    return sciFmt.format(value) + (unit ? " " + unit : "");
  }
  const [scale, prefix] = SI_PREFIXES.find(([s]) => mag >= s) ?? [1e-9, "n"];
  const scaled = Number((value / scale).toPrecision(4));
  return numFmt.format(scaled) + (unit ? " " + prefix + unit : prefix);
}

export const FLOW_DASH_PERIOD = 24;

export interface FlowMetrics {
  speed: number;
  strokeWidth: number;
  opacity: number;
  dashArray: string;
  tier: "low" | "medium" | "high";
}

export function computeFlowMetrics(absCurrent: number, speedScale = 1): FlowMetrics {
  if (!Number.isFinite(absCurrent) || absCurrent < 1e-6) {
    return {
      speed: 0,
      strokeWidth: 2.2,
      opacity: 0,
      dashArray: "3 21",
      tier: "low",
    };
  }
  const mA = absCurrent * 1000;
  const clampedScale = Math.max(0.25, Math.min(3, Number.isFinite(speedScale) ? speedScale : 1));
  const baseSpeed = Math.min(340, 4 + 14 * Math.pow(mA, 0.56));
  const speed = Math.min(520, baseSpeed * clampedScale);
  const intensity = Math.max(0, Math.min(1, Math.log10(1 + mA * 2) / 2.8));
  const strokeWidth = Number((2.2 + intensity * 3.4).toFixed(2));
  const opacity = Number((0.55 + intensity * 0.45).toFixed(2));
  const dashLen = Number((2.5 + intensity * 5.5).toFixed(2));
  const gapLen = Number((FLOW_DASH_PERIOD - dashLen).toFixed(2));
  const tier = mA < 10 ? "low" : mA < 80 ? "medium" : "high";
  return {
    speed,
    strokeWidth,
    opacity,
    dashArray: `${dashLen} ${gapLen}`,
    tier,
  };
}

export function solveLinear(A: Float64Array[], b: Float64Array): Float64Array | null {
  const n = b.length;
  const M = A.map((row, i) => {
    const copy = new Float64Array(n + 1);
    copy.set(row);
    copy[n] = b[i];
    return copy;
  });

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const pivot = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / pivot;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r][n];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r][c] * x[c];
    }
    x[r] = sum / M[r][r];
  }
  return x;
}

export function pinKey(compId: string, pinName: string): string {
  return compId + ":" + pinName;
}
