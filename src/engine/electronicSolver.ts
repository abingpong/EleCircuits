import { expandSubcircuits } from "./subcircuit";
import { getCompPins } from "./symbols";
import type {
  BodeAnalysisResult,
  BodePoint,
  CircuitComponent,
  ComponentProps,
  DcSweepPoint,
  DcSweepResult,
  ElectronicCompState,
  ElectronicSolution,
  PendingPin,
  TheveninNortonResult,
  Wire,
  WireCurrentInfo,
} from "../types/circuit";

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

const R_WIRE = 1e-3;
const G_WIRE = 1 / R_WIRE;
const G_MIN = 1e-9;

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

function solveLinear(A: Float64Array[], b: Float64Array): Float64Array | null {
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

function pinKey(compId: string, pinName: string): string {
  return compId + ":" + pinName;
}

export interface SolveElectronicOptions {
  dt?: number;
  simTime?: number;
  capVoltages?: Map<string, number>;
  indCurrents?: Map<string, number>;
}

export function solveElectronic(
  rawComponents: CircuitComponent[],
  rawWires: Wire[],
  options: SolveElectronicOptions = {}
): ElectronicSolution {
  const dt = options.dt || 0;
  const simTime = options.simTime || 0;
  const prevCapVoltages = options.capVoltages || new Map<string, number>();
  const prevIndCurrents = options.indCurrents || new Map<string, number>();

  const expanded = expandSubcircuits("electronic", rawComponents, rawWires);
  const components = expanded.components;
  const wires = expanded.wires;

  const pinIndex = new Map<string, number>();
  const indexToKey: string[] = [];
  const compPins = new Map<string, number[]>();

  for (const comp of components) {
    const pins = getCompPins(comp);
    if (pins.length === 0) continue;
    const indices: number[] = [];
    for (const pin of pins) {
      const key = pinKey(comp.id, pin.name);
      const idx = indexToKey.length;
      pinIndex.set(key, idx);
      indexToKey.push(key);
      indices.push(idx);
    }
    compPins.set(comp.id, indices);
  }

  // Kelompokkan net-label berdasarkan nama (case-insensitive) untuk sambungan virtual.
  const netGroups = new Map<string, number[]>();
  for (const comp of components) {
    if (comp.type !== "net-label") continue;
    const netName = (comp.props?.netName || "NET1").trim().toUpperCase();
    if (!netName) continue;
    const pIdx = pinIndex.get(pinKey(comp.id, "net"));
    if (pIdx === undefined) continue;
    if (!netGroups.has(netName)) netGroups.set(netName, []);
    netGroups.get(netName)!.push(pIdx);
  }

  const numPins = indexToKey.length;
  const nodeVoltages = new Map<string, number>();
  const wireCurrents = new Map<string, WireCurrentInfo>();
  const compStates = new Map<string, ElectronicCompState>();
  const nextCapVoltages = new Map<string, number>();
  const nextIndCurrents = new Map<string, number>();
  const warnings: string[] = [];

  if (numPins === 0) {
    return {
      nodeVoltages,
      wireCurrents,
      compStates,
      nextCapVoltages,
      nextIndCurrents,
      warnings,
      totalPower: 0,
      suppliedPower: 0,
      absorbedPower: 0,
      maxCurrent: 0,
      shortCircuit: false,
      autoGround: false,
    };
  }

  // Bangun graf konektivitas untuk menemukan pulau rangkaian dan titik referensi 0 V.
  const adj: number[][] = Array.from({ length: numPins }, () => []);
  for (const wire of wires) {
    const u = pinIndex.get(pinKey(wire.fromComp, wire.fromPin));
    const v = pinIndex.get(pinKey(wire.toComp, wire.toPin));
    if (u !== undefined && v !== undefined) {
      adj[u].push(v);
      adj[v].push(u);
    }
  }
  for (const indices of netGroups.values()) {
    for (let i = 1; i < indices.length; i++) {
      adj[indices[0]].push(indices[i]);
      adj[indices[i]].push(indices[0]);
    }
  }
  for (const indices of compPins.values()) {
    for (let i = 1; i < indices.length; i++) {
      adj[indices[0]].push(indices[i]);
      adj[indices[i]].push(indices[0]);
    }
  }

  const islandOf = new Int32Array(numPins).fill(-1);
  const islands: number[][] = [];
  for (let start = 0; start < numPins; start++) {
    if (islandOf[start] !== -1) continue;
    const islandId = islands.length;
    const members: number[] = [];
    const queue = [start];
    islandOf[start] = islandId;
    while (queue.length) {
      const u = queue.shift()!;
      members.push(u);
      for (const v of adj[u]) {
        if (islandOf[v] === -1) {
          islandOf[v] = islandId;
          queue.push(v);
        }
      }
    }
    islands.push(members);
  }

  const groundNodes = new Set<number>();
  let autoGround = false;

  for (const members of islands) {
    const memberSet = new Set(members);
    let refNode: number | null = null;
    for (const comp of components) {
      if (comp.type === "ground") {
        const gIdx = pinIndex.get(pinKey(comp.id, "gnd"));
        if (gIdx !== undefined && memberSet.has(gIdx)) {
          refNode = gIdx;
          groundNodes.add(gIdx);
        }
      }
    }
    if (refNode === null) {
      const gndNet = netGroups.get("GND");
      if (gndNet) {
        for (const gIdx of gndNet) {
          if (memberSet.has(gIdx)) {
            refNode = gIdx;
            groundNodes.add(gIdx);
          }
        }
      }
    }
    if (refNode === null) {
      for (const comp of components) {
        if (
          comp.type === "dc-source" ||
          comp.type === "ac-source" ||
          comp.type === "current-source"
        ) {
          const nIdx = pinIndex.get(pinKey(comp.id, "neg"));
          if (nIdx !== undefined && memberSet.has(nIdx)) {
            refNode = nIdx;
            autoGround = true;
            break;
          }
        }
      }
    }
    if (refNode === null) refNode = members[0];
    groundNodes.add(refNode);
  }

  const nodeVar = new Int32Array(numPins).fill(-1);
  let numVars = 0;
  for (let i = 0; i < numPins; i++) {
    if (!groundNodes.has(i)) nodeVar[i] = numVars++;
  }

  const auxBranchComps = components.filter(
    (c) =>
      c.type === "dc-source" ||
      c.type === "ac-source" ||
      c.type === "transformer" ||
      c.type === "regulator-7805"
  );
  const totalVars = numVars + auxBranchComps.length;

  const diodeComps = components.filter((c) => c.type === "diode" || c.type === "led");
  const bridgeComps = components.filter((c) => c.type === "bridge-rectifier");
  const zenerComps = components.filter((c) => c.type === "zener");
  const npnComps = components.filter((c) => c.type === "npn");
  const nmosComps = components.filter((c) => c.type === "nmos");
  const opampComps = components.filter((c) => c.type === "opamp");
  const relayComps = components.filter((c) => c.type === "relay");
  const regComps = components.filter((c) => c.type === "regulator-7805");
  const timerComps = components.filter((c) => c.type === "timer-555");

  const diodeStates = new Map(diodeComps.map((c) => [c.id, true]));
  const bridgeStates = new Map<string, [boolean, boolean, boolean, boolean]>(
    bridgeComps.map((c) => [c.id, [true, false, true, false]])
  );
  const zenerStates = new Map<string, "off" | "forward" | "breakdown">(
    zenerComps.map((c) => [c.id, "off"])
  );
  const npnStates = new Map<string, "cutoff" | "active" | "saturated">(
    npnComps.map((c) => [c.id, "cutoff"])
  );
  const nmosStates = new Map<string, boolean>(nmosComps.map((c) => [c.id, false]));
  const opampStates = new Map<string, "linear" | "sat-high" | "sat-low">(
    opampComps.map((c) => [c.id, "linear"])
  );
  const relayStates = new Map<string, boolean>(relayComps.map((c) => [c.id, false]));
  const regStates = new Map<string, "off" | "dropout" | "regulated">(
    regComps.map((c) => [c.id, "regulated"])
  );
  const timerStates = new Map<string, boolean>(timerComps.map((c) => [c.id, false]));

  const hasNonlinear =
    diodeComps.length +
      bridgeComps.length +
      zenerComps.length +
      npnComps.length +
      nmosComps.length +
      opampComps.length +
      relayComps.length +
      regComps.length +
      timerComps.length >
    0;

  let solution: Float64Array | null = null;
  let singular = false;

  function stampConductance(A: Float64Array[], u: number, v: number, g: number): void {
    const vu = nodeVar[u];
    const vv = nodeVar[v];
    if (vu >= 0) A[vu][vu] += g;
    if (vv >= 0) A[vv][vv] += g;
    if (vu >= 0 && vv >= 0) {
      A[vu][vv] -= g;
      A[vv][vu] -= g;
    }
  }

  function stampCurrent(b: Float64Array, from: number, to: number, current: number): void {
    // Arus masuk ke `to`, keluar dari `from`.
    const vf = nodeVar[from];
    const vt = nodeVar[to];
    if (vf >= 0) b[vf] -= current;
    if (vt >= 0) b[vt] += current;
  }

  const seenStates = new Set<string>();
  const maxIter = hasNonlinear ? 36 : 1;

  for (let iter = 0; iter < maxIter; iter++) {
    const A = Array.from({ length: totalVars }, () => new Float64Array(totalVars));
    const b = new Float64Array(totalVars);

    for (let i = 0; i < numVars; i++) {
      A[i][i] += G_MIN;
    }

    for (const wire of wires) {
      const u = pinIndex.get(pinKey(wire.fromComp, wire.fromPin));
      const v = pinIndex.get(pinKey(wire.toComp, wire.toPin));
      if (u !== undefined && v !== undefined) {
        stampConductance(A, u, v, G_WIRE);
      }
    }
    for (const indices of netGroups.values()) {
      for (let i = 1; i < indices.length; i++) {
        stampConductance(A, indices[0], indices[i], G_WIRE);
      }
    }

    let sIdx = 0;
    for (const comp of components) {
      const props = comp.props || {};
      if (
        comp.type === "resistor" ||
        comp.type === "lamp" ||
        comp.type === "buzzer" ||
        comp.type === "dc-motor" ||
        comp.type === "ldr" ||
        comp.type === "thermistor"
      ) {
        const isPos = comp.type === "buzzer" || comp.type === "dc-motor";
        const u = pinIndex.get(pinKey(comp.id, isPos ? "pos" : "a"))!;
        const v = pinIndex.get(pinKey(comp.id, isPos ? "neg" : "b"))!;
        let r = 330;
        if (comp.type === "ldr") {
          r = computeLdrResistance(props.lightLevel);
        } else if (comp.type === "thermistor") {
          r = computeThermistorResistance(props.temperature, props.resistance);
        } else {
          const rDefault =
            comp.type === "lamp"
              ? 120
              : comp.type === "buzzer"
                ? 100
                : comp.type === "dc-motor"
                  ? 12
                  : 330;
          r = Math.max(Number(props.resistance) > 0 ? Number(props.resistance) : rDefault, 1e-3);
        }
        stampConductance(A, u, v, 1 / r);
      } else if (comp.type === "switch" || comp.type === "push-button") {
        const u = pinIndex.get(pinKey(comp.id, "a"))!;
        const v = pinIndex.get(pinKey(comp.id, "b"))!;
        const closed = comp.type === "push-button" ? Boolean(props.closed) : props.closed !== false;
        stampConductance(A, u, v, closed ? 200 : G_MIN);
      } else if (comp.type === "relay") {
        const coilA = pinIndex.get(pinKey(comp.id, "coilA"))!;
        const coilB = pinIndex.get(pinKey(comp.id, "coilB"))!;
        const com = pinIndex.get(pinKey(comp.id, "com"))!;
        const no = pinIndex.get(pinKey(comp.id, "no"))!;
        const rCoil = Math.max(10, Number(props.coilResistance) || 200);
        stampConductance(A, coilA, coilB, 1 / rCoil);
        stampConductance(A, com, no, relayStates.get(comp.id) ? 200 : G_MIN);
      } else if (comp.type === "capacitor") {
        const u = pinIndex.get(pinKey(comp.id, "a"))!;
        const v = pinIndex.get(pinKey(comp.id, "b"))!;
        const cap = Math.max(Number(props.capacitance) || 100e-6, 1e-12);
        const vPrev = prevCapVoltages.get(comp.id) || 0;
        if (dt > 0) {
          const gc = cap / dt;
          stampConductance(A, u, v, gc);
          stampCurrent(b, v, u, gc * vPrev);
        } else {
          stampConductance(A, u, v, G_MIN);
        }
      } else if (comp.type === "inductor") {
        const u = pinIndex.get(pinKey(comp.id, "a"))!;
        const v = pinIndex.get(pinKey(comp.id, "b"))!;
        const ind = Math.max(Number(props.inductance) || 0.1, 1e-6);
        const rSeries = 0.05;
        const iPrev = prevIndCurrents.get(comp.id) || 0;
        if (dt > 0) {
          const gEq = dt / (ind + rSeries * dt);
          const alpha = ind / (ind + rSeries * dt);
          stampConductance(A, u, v, gEq);
          stampCurrent(b, u, v, alpha * iPrev);
        } else {
          stampConductance(A, u, v, 1 / rSeries);
        }
      } else if (comp.type === "potentiometer") {
        const a = pinIndex.get(pinKey(comp.id, "a"))!;
        const bPin = pinIndex.get(pinKey(comp.id, "b"))!;
        const w = pinIndex.get(pinKey(comp.id, "w"))!;
        const rTot = Math.max(Number(props.resistance) > 0 ? Number(props.resistance) : 1000, 1e-2);
        const ratio = Math.max(0.01, Math.min(0.99, (props.wiper ?? 50) / 100));
        stampConductance(A, a, w, 1 / (rTot * ratio));
        stampConductance(A, w, bPin, 1 / (rTot * (1 - ratio)));
      } else if (comp.type === "fuse") {
        const u = pinIndex.get(pinKey(comp.id, "a"))!;
        const v = pinIndex.get(pinKey(comp.id, "b"))!;
        stampConductance(A, u, v, props.blown ? G_MIN : 200);
      } else if (comp.type === "voltmeter") {
        const pos = pinIndex.get(pinKey(comp.id, "pos"))!;
        const neg = pinIndex.get(pinKey(comp.id, "neg"))!;
        stampConductance(A, pos, neg, 1e-7);
      } else if (comp.type === "ammeter") {
        const pos = pinIndex.get(pinKey(comp.id, "pos"))!;
        const neg = pinIndex.get(pinKey(comp.id, "neg"))!;
        stampConductance(A, pos, neg, 100);
      } else if (comp.type === "current-source") {
        const neg = pinIndex.get(pinKey(comp.id, "neg"))!;
        const pos = pinIndex.get(pinKey(comp.id, "pos"))!;
        const iVal = Number.isFinite(Number(props.current)) ? Number(props.current) : 0.02;
        stampConductance(A, neg, pos, G_MIN);
        stampCurrent(b, neg, pos, iVal);
      } else if (comp.type === "diode" || comp.type === "led") {
        const aNode = pinIndex.get(pinKey(comp.id, "anode"))!;
        const cNode = pinIndex.get(pinKey(comp.id, "cathode"))!;
        const vf = Math.max(Number(props.forwardVoltage) || (comp.type === "led" ? 2.0 : 0.7), 0.1);
        if (diodeStates.get(comp.id)) {
          const gOn = 1; // R_on = 1 ohm
          stampConductance(A, aNode, cNode, gOn);
          stampCurrent(b, cNode, aNode, gOn * vf);
        } else {
          stampConductance(A, aNode, cNode, G_MIN);
        }
      } else if (comp.type === "zener") {
        const aNode = pinIndex.get(pinKey(comp.id, "anode"))!;
        const cNode = pinIndex.get(pinKey(comp.id, "cathode"))!;
        const vf = Math.max(Number(props.forwardVoltage) || 0.7, 0.1);
        const vz = Math.max(Number(props.zenerVoltage) || 5.1, 0.5);
        const stZ = zenerStates.get(comp.id) || "off";
        if (stZ === "forward") {
          stampConductance(A, aNode, cNode, 1);
          stampCurrent(b, cNode, aNode, vf);
        } else if (stZ === "breakdown") {
          stampConductance(A, cNode, aNode, 2);
          stampCurrent(b, aNode, cNode, 2 * vz);
        } else {
          stampConductance(A, aNode, cNode, G_MIN);
        }
      } else if (comp.type === "npn") {
        const bNode = pinIndex.get(pinKey(comp.id, "base"))!;
        const cNode = pinIndex.get(pinKey(comp.id, "collector"))!;
        const eNode = pinIndex.get(pinKey(comp.id, "emitter"))!;
        const vbeOn = Math.max(0.3, Number(props.vbeOn) || 0.7);
        const beta = Math.max(5, Math.min(500, Number(props.beta) || 100));
        const stNpn = npnStates.get(comp.id) || "cutoff";
        const gBe = 0.01;
        if (stNpn === "cutoff") {
          stampConductance(A, bNode, eNode, 1e-6);
          stampConductance(A, cNode, eNode, G_MIN);
        } else if (stNpn === "active") {
          stampConductance(A, bNode, eNode, gBe);
          stampCurrent(b, eNode, bNode, gBe * vbeOn);
          stampConductance(A, cNode, eNode, 1e-5);
          const gm = beta * gBe;
          const vc = nodeVar[cNode];
          const vb = nodeVar[bNode];
          const ve = nodeVar[eNode];
          if (vc >= 0) {
            if (vb >= 0) A[vc][vb] += gm;
            if (ve >= 0) A[vc][ve] -= gm;
            b[vc] += gm * vbeOn;
          }
          if (ve >= 0) {
            if (vb >= 0) A[ve][vb] -= gm;
            if (ve >= 0) A[ve][ve] += gm;
            b[ve] -= gm * vbeOn;
          }
        } else {
          stampConductance(A, bNode, eNode, gBe);
          stampCurrent(b, eNode, bNode, gBe * vbeOn);
          stampConductance(A, cNode, eNode, 0.5);
          stampCurrent(b, eNode, cNode, 0.5 * 0.2);
        }
      } else if (comp.type === "nmos") {
        const gNode = pinIndex.get(pinKey(comp.id, "gate"))!;
        const dNode = pinIndex.get(pinKey(comp.id, "drain"))!;
        const sNode = pinIndex.get(pinKey(comp.id, "source"))!;
        const rdsOn = Math.max(0.05, Number(props.rdsOn) || 1.0);
        stampConductance(A, gNode, sNode, G_MIN);
        stampConductance(A, dNode, sNode, nmosStates.get(comp.id) ? 1 / rdsOn : G_MIN);
      } else if (comp.type === "opamp") {
        const inpNode = pinIndex.get(pinKey(comp.id, "inp"))!;
        const innNode = pinIndex.get(pinKey(comp.id, "inn"))!;
        const outNode = pinIndex.get(pinKey(comp.id, "out"))!;
        const gain = Math.max(10, Math.min(100000, Number(props.gain) || 1000));
        const vSat = Math.max(1, Number(props.vSat) || 12);
        const gOut = 0.1;
        stampConductance(A, inpNode, innNode, 1e-7);
        const vo = nodeVar[outNode];
        const vp = nodeVar[inpNode];
        const vn = nodeVar[innNode];
        const stOa = opampStates.get(comp.id) || "linear";
        if (vo >= 0) {
          A[vo][vo] += gOut;
          if (stOa === "linear") {
            if (vp >= 0) A[vo][vp] -= gOut * gain;
            if (vn >= 0) A[vo][vn] += gOut * gain;
          } else if (stOa === "sat-high") {
            b[vo] += gOut * vSat;
          } else {
            b[vo] -= gOut * vSat;
          }
        }
      } else if (comp.type === "dc-source" || comp.type === "ac-source") {
        const pNode = pinIndex.get(pinKey(comp.id, "pos"))!;
        const nNode = pinIndex.get(pinKey(comp.id, "neg"))!;
        const row = numVars + sIdx;
        const vp = nodeVar[pNode];
        const vn = nodeVar[nNode];
        if (vp >= 0) {
          A[vp][row] += 1;
          A[row][vp] += 1;
        }
        if (vn >= 0) {
          A[vn][row] -= 1;
          A[row][vn] -= 1;
        }
        b[row] =
          comp.type === "ac-source"
            ? computeAcVoltage(props, simTime)
            : Number.isFinite(Number(props.voltage))
              ? Number(props.voltage)
              : 9;
        sIdx++;
      } else if (comp.type === "bridge-rectifier") {
        const ac1 = pinIndex.get(pinKey(comp.id, "ac1"))!;
        const ac2 = pinIndex.get(pinKey(comp.id, "ac2"))!;
        const pos = pinIndex.get(pinKey(comp.id, "pos"))!;
        const neg = pinIndex.get(pinKey(comp.id, "neg"))!;
        const vf = Math.max(Number(props.forwardVoltage) || 0.7, 0.1);
        const stB = bridgeStates.get(comp.id) || [true, false, true, false];
        const pairs: Array<[number, number, boolean]> = [
          [ac1, pos, stB[0]],
          [ac2, pos, stB[1]],
          [neg, ac1, stB[2]],
          [neg, ac2, stB[3]],
        ];
        for (const [dA, dC, on] of pairs) {
          if (on) {
            const gOn = 1;
            stampConductance(A, dA, dC, gOn);
            stampCurrent(b, dC, dA, gOn * vf);
          } else {
            stampConductance(A, dA, dC, 1e-7);
          }
        }
      } else if (comp.type === "transformer") {
        const p1 = pinIndex.get(pinKey(comp.id, "p1"))!;
        const p2 = pinIndex.get(pinKey(comp.id, "p2"))!;
        const s1 = pinIndex.get(pinKey(comp.id, "s1"))!;
        const s2 = pinIndex.get(pinKey(comp.id, "s2"))!;
        const ratio = Math.max(0.05, Math.min(20, Number(props.turnsRatio) || 0.5));
        stampConductance(A, p1, p2, 1e-5);
        stampConductance(A, s1, s2, 1e-6);
        stampConductance(A, p2, s2, 1e-7);
        const row = numVars + sIdx;
        const vp1 = nodeVar[p1];
        const vp2 = nodeVar[p2];
        const vs1 = nodeVar[s1];
        const vs2 = nodeVar[s2];
        if (vs1 >= 0) {
          A[vs1][row] += 1;
          A[row][vs1] += 1;
        }
        if (vs2 >= 0) {
          A[vs2][row] -= 1;
          A[row][vs2] -= 1;
        }
        if (vp1 >= 0) {
          A[vp1][row] -= ratio;
          A[row][vp1] -= ratio;
        }
        if (vp2 >= 0) {
          A[vp2][row] += ratio;
          A[row][vp2] += ratio;
        }
        A[row][row] -= 0.05;
        sIdx++;
      } else if (comp.type === "regulator-7805") {
        const inN = pinIndex.get(pinKey(comp.id, "in"))!;
        const gndN = pinIndex.get(pinKey(comp.id, "gnd"))!;
        const outN = pinIndex.get(pinKey(comp.id, "out"))!;
        const vOutTarget = Math.max(1.2, Math.min(24, Number(props.vOut) || 5));
        const dropout = Math.max(0.2, Math.min(5, Number(props.dropout) || 2));
        stampConductance(A, inN, gndN, 5e-4);
        stampConductance(A, outN, gndN, 1e-5);
        stampConductance(A, inN, outN, G_MIN);
        const row = numVars + sIdx;
        const vin = nodeVar[inN];
        const vgnd = nodeVar[gndN];
        const vout = nodeVar[outN];
        const stReg = regStates.get(comp.id) || "regulated";
        if (stReg === "off") {
          A[row][row] = 1;
        } else {
          if (vout >= 0) A[vout][row] += 1;
          if (vin >= 0) A[vin][row] -= 1;
          if (stReg === "regulated") {
            if (vout >= 0) A[row][vout] += 1;
            if (vgnd >= 0) A[row][vgnd] -= 1;
            A[row][row] -= 0.05;
            b[row] = vOutTarget;
          } else {
            if (vout >= 0) A[row][vout] += 1;
            if (vin >= 0) A[row][vin] -= 1;
            A[row][row] -= 0.05;
            b[row] = -dropout;
          }
        }
        sIdx++;
      } else if (comp.type === "timer-555") {
        const vccN = pinIndex.get(pinKey(comp.id, "vcc"))!;
        const trigN = pinIndex.get(pinKey(comp.id, "trig"))!;
        const outN = pinIndex.get(pinKey(comp.id, "out"))!;
        const gndN = pinIndex.get(pinKey(comp.id, "gnd"))!;
        stampConductance(A, vccN, gndN, 1e-3);
        stampConductance(A, trigN, gndN, 1e-7);
        const gOut = 0.04;
        if (timerStates.get(comp.id)) {
          stampConductance(A, outN, vccN, gOut);
          stampCurrent(b, outN, vccN, gOut * 1.2);
        } else {
          stampConductance(A, outN, gndN, gOut);
        }
      }
    }

    solution = totalVars > 0 ? solveLinear(A, b) : new Float64Array(0);
    if (!solution) {
      singular = true;
      break;
    }

    if (!hasNonlinear) break;

    let changed = false;
    for (const comp of diodeComps) {
      const aNode = pinIndex.get(pinKey(comp.id, "anode"))!;
      const cNode = pinIndex.get(pinKey(comp.id, "cathode"))!;
      const va = nodeVar[aNode] >= 0 ? solution[nodeVar[aNode]] : 0;
      const vc = nodeVar[cNode] >= 0 ? solution[nodeVar[cNode]] : 0;
      const vf = Math.max(
        Number(comp.props?.forwardVoltage) || (comp.type === "led" ? 2.0 : 0.7),
        0.1
      );
      const wasOn = Boolean(diodeStates.get(comp.id));
      let nextOn = wasOn;
      if (wasOn) {
        const current = va - vc - vf; // R_on = 1
        if (current < -1e-6) nextOn = false;
      } else if (va - vc > vf + 1e-4) {
        nextOn = true;
      }
      if (nextOn !== wasOn) {
        diodeStates.set(comp.id, nextOn);
        changed = true;
      }
    }

    for (const comp of zenerComps) {
      const aNode = pinIndex.get(pinKey(comp.id, "anode"))!;
      const cNode = pinIndex.get(pinKey(comp.id, "cathode"))!;
      const va = nodeVar[aNode] >= 0 ? solution[nodeVar[aNode]] : 0;
      const vc = nodeVar[cNode] >= 0 ? solution[nodeVar[cNode]] : 0;
      const vf = Math.max(Number(comp.props?.forwardVoltage) || 0.7, 0.1);
      const vz = Math.max(Number(comp.props?.zenerVoltage) || 5.1, 0.5);
      const prevSt = zenerStates.get(comp.id) || "off";
      let nextSt = prevSt;
      if (prevSt === "forward") {
        if (va - vc - vf < -1e-6) nextSt = "off";
      } else if (prevSt === "breakdown") {
        if (vc - va - vz < -1e-6) nextSt = "off";
      } else {
        if (va - vc > vf + 1e-4) nextSt = "forward";
        else if (vc - va > vz + 1e-4) nextSt = "breakdown";
      }
      if (nextSt !== prevSt) {
        zenerStates.set(comp.id, nextSt);
        changed = true;
      }
    }

    for (const comp of npnComps) {
      const bNode = pinIndex.get(pinKey(comp.id, "base"))!;
      const cNode = pinIndex.get(pinKey(comp.id, "collector"))!;
      const eNode = pinIndex.get(pinKey(comp.id, "emitter"))!;
      const vb = nodeVar[bNode] >= 0 ? solution[nodeVar[bNode]] : 0;
      const vc = nodeVar[cNode] >= 0 ? solution[nodeVar[cNode]] : 0;
      const ve = nodeVar[eNode] >= 0 ? solution[nodeVar[eNode]] : 0;
      const vbeOn = Math.max(0.3, Number(comp.props?.vbeOn) || 0.7);
      const beta = Math.max(5, Math.min(500, Number(comp.props?.beta) || 100));
      const vbe = vb - ve;
      const vce = vc - ve;
      const ib = (vbe - vbeOn) * 0.01;
      const prevSt = npnStates.get(comp.id) || "cutoff";
      let nextSt = prevSt;
      if (prevSt === "cutoff") {
        if (vbe > vbeOn + 1e-3) nextSt = "active";
      } else if (prevSt === "active") {
        if (ib < 1e-7) nextSt = "cutoff";
        else if (vce < 0.2) nextSt = "saturated";
      } else {
        if (ib < 1e-7) nextSt = "cutoff";
        else if ((vce - 0.2) * 0.5 > beta * Math.max(ib, 0) + 1e-4) nextSt = "active";
      }
      if (nextSt !== prevSt) {
        npnStates.set(comp.id, nextSt);
        changed = true;
      }
    }

    for (const comp of nmosComps) {
      const gNode = pinIndex.get(pinKey(comp.id, "gate"))!;
      const sNode = pinIndex.get(pinKey(comp.id, "source"))!;
      const vg = nodeVar[gNode] >= 0 ? solution[nodeVar[gNode]] : 0;
      const vs = nodeVar[sNode] >= 0 ? solution[nodeVar[sNode]] : 0;
      const vth = Math.max(0.2, Number(comp.props?.vth) || 2.0);
      const vgs = vg - vs;
      const wasOn = Boolean(nmosStates.get(comp.id));
      let nextOn = wasOn;
      if (!wasOn && vgs > vth + 1e-3) nextOn = true;
      else if (wasOn && vgs < vth - 1e-3) nextOn = false;
      if (nextOn !== wasOn) {
        nmosStates.set(comp.id, nextOn);
        changed = true;
      }
    }

    for (const comp of opampComps) {
      const inpNode = pinIndex.get(pinKey(comp.id, "inp"))!;
      const innNode = pinIndex.get(pinKey(comp.id, "inn"))!;
      const outNode = pinIndex.get(pinKey(comp.id, "out"))!;
      const vp = nodeVar[inpNode] >= 0 ? solution[nodeVar[inpNode]] : 0;
      const vn = nodeVar[innNode] >= 0 ? solution[nodeVar[innNode]] : 0;
      const vo = nodeVar[outNode] >= 0 ? solution[nodeVar[outNode]] : 0;
      const gain = Math.max(10, Math.min(100000, Number(comp.props?.gain) || 1000));
      const vSat = Math.max(1, Number(comp.props?.vSat) || 12);
      const vIdeal = gain * (vp - vn);
      const prevSt = opampStates.get(comp.id) || "linear";
      let nextSt = prevSt;
      if (prevSt === "linear") {
        if (vo > vSat) nextSt = "sat-high";
        else if (vo < -vSat) nextSt = "sat-low";
      } else if (prevSt === "sat-high") {
        if (vIdeal < vSat - 1e-2) nextSt = "linear";
      } else {
        if (vIdeal > -vSat + 1e-2) nextSt = "linear";
      }
      if (nextSt !== prevSt) {
        opampStates.set(comp.id, nextSt);
        changed = true;
      }
    }

    for (const comp of relayComps) {
      const coilA = pinIndex.get(pinKey(comp.id, "coilA"))!;
      const coilB = pinIndex.get(pinKey(comp.id, "coilB"))!;
      const va = nodeVar[coilA] >= 0 ? solution[nodeVar[coilA]] : 0;
      const vb = nodeVar[coilB] >= 0 ? solution[nodeVar[coilB]] : 0;
      const vCoil = Math.abs(va - vb);
      const pullIn = Math.max(0.5, Number(comp.props?.pullInVoltage) || 4.0);
      const wasOn = Boolean(relayStates.get(comp.id));
      const nextOn = wasOn ? vCoil >= pullIn - 0.05 : vCoil >= pullIn;
      if (nextOn !== wasOn) {
        relayStates.set(comp.id, nextOn);
        changed = true;
      }
    }

    for (const comp of bridgeComps) {
      const ac1 = pinIndex.get(pinKey(comp.id, "ac1"))!;
      const ac2 = pinIndex.get(pinKey(comp.id, "ac2"))!;
      const pos = pinIndex.get(pinKey(comp.id, "pos"))!;
      const neg = pinIndex.get(pinKey(comp.id, "neg"))!;
      const vf = Math.max(Number(comp.props?.forwardVoltage) || 0.7, 0.1);
      const prevSt = bridgeStates.get(comp.id) || [true, false, true, false];
      const nextSt: [boolean, boolean, boolean, boolean] = [...prevSt] as [
        boolean,
        boolean,
        boolean,
        boolean,
      ];
      const nodes: Array<[number, number]> = [
        [ac1, pos],
        [ac2, pos],
        [neg, ac1],
        [neg, ac2],
      ];
      let bridgeChanged = false;
      for (let d = 0; d < 4; d++) {
        const va = nodeVar[nodes[d][0]] >= 0 ? solution[nodeVar[nodes[d][0]]] : 0;
        const vc = nodeVar[nodes[d][1]] >= 0 ? solution[nodeVar[nodes[d][1]]] : 0;
        if (prevSt[d]) {
          if (va - vc - vf < -1e-6) {
            nextSt[d] = false;
            bridgeChanged = true;
          }
        } else if (va - vc > vf + 1e-4) {
          nextSt[d] = true;
          bridgeChanged = true;
        }
      }
      if (bridgeChanged) {
        bridgeStates.set(comp.id, nextSt);
        changed = true;
      }
    }

    for (const comp of regComps) {
      const inN = pinIndex.get(pinKey(comp.id, "in"))!;
      const gndN = pinIndex.get(pinKey(comp.id, "gnd"))!;
      const vIn =
        (nodeVar[inN] >= 0 ? solution[nodeVar[inN]] : 0) -
        (nodeVar[gndN] >= 0 ? solution[nodeVar[gndN]] : 0);
      const vOutTarget = Math.max(1.2, Math.min(24, Number(comp.props?.vOut) || 5));
      const dropout = Math.max(0.2, Math.min(5, Number(comp.props?.dropout) || 2));
      const prevSt = regStates.get(comp.id) || "regulated";
      const nextSt: "off" | "dropout" | "regulated" =
        vIn >= vOutTarget + dropout ? "regulated" : vIn > dropout ? "dropout" : "off";
      if (nextSt !== prevSt) {
        regStates.set(comp.id, nextSt);
        changed = true;
      }
    }

    for (const comp of timerComps) {
      const vccN = pinIndex.get(pinKey(comp.id, "vcc"))!;
      const trigN = pinIndex.get(pinKey(comp.id, "trig"))!;
      const gndN = pinIndex.get(pinKey(comp.id, "gnd"))!;
      const vSup =
        (nodeVar[vccN] >= 0 ? solution[nodeVar[vccN]] : 0) -
        (nodeVar[gndN] >= 0 ? solution[nodeVar[gndN]] : 0);
      let nextHigh = false;
      if (vSup >= 4.0) {
        if ((comp.props?.timerMode || "astable") === "monostable") {
          const vTrig =
            (nodeVar[trigN] >= 0 ? solution[nodeVar[trigN]] : 0) -
            (nodeVar[gndN] >= 0 ? solution[nodeVar[gndN]] : 0);
          nextHigh = vTrig < vSup / 3;
        } else {
          const freq = Math.max(0.1, Number(comp.props?.freq) || 2);
          const duty = Math.max(5, Math.min(95, Number(comp.props?.duty) || 50)) / 100;
          const period = 1 / freq;
          const phase = ((simTime % period) + period) % period / period;
          nextHigh = phase < duty;
        }
      }
      if (nextHigh !== Boolean(timerStates.get(comp.id))) {
        timerStates.set(comp.id, nextHigh);
        changed = true;
      }
    }

    if (!changed) break;
    const sig =
      diodeComps.map((c) => (diodeStates.get(c.id) ? "1" : "0")).join("") +
      "|" +
      bridgeComps
        .map((c) => (bridgeStates.get(c.id) || []).map((v) => (v ? "1" : "0")).join(""))
        .join(",") +
      "|" +
      zenerComps.map((c) => zenerStates.get(c.id)?.[0] || "o").join("") +
      "|" +
      npnComps.map((c) => npnStates.get(c.id)?.[0] || "c").join("") +
      "|" +
      nmosComps.map((c) => (nmosStates.get(c.id) ? "1" : "0")).join("") +
      "|" +
      opampComps.map((c) => opampStates.get(c.id) || "l").join("") +
      "|" +
      relayComps.map((c) => (relayStates.get(c.id) ? "1" : "0")).join("") +
      "|" +
      regComps.map((c) => regStates.get(c.id)?.[0] || "r").join("") +
      "|" +
      timerComps.map((c) => (timerStates.get(c.id) ? "1" : "0")).join("");
    if (seenStates.has(sig)) break;
    seenStates.add(sig);
  }

  if (singular || !solution) {
    warnings.push(
      "Rangkaian tidak bisa diselesaikan: cek apakah ada dua sumber tegangan terhubung paralel secara langsung."
    );
    return {
      nodeVoltages,
      wireCurrents,
      compStates,
      nextCapVoltages,
      nextIndCurrents,
      warnings,
      totalPower: 0,
      suppliedPower: 0,
      absorbedPower: 0,
      maxCurrent: 0,
      shortCircuit: true,
      autoGround,
    };
  }

  const V = new Float64Array(numPins);
  for (let i = 0; i < numPins; i++) {
    V[i] = nodeVar[i] >= 0 ? solution[nodeVar[i]] : 0;
    nodeVoltages.set(indexToKey[i], V[i]);
  }

  let maxCurrent = 0;
  for (const wire of wires) {
    const u = pinIndex.get(pinKey(wire.fromComp, wire.fromPin));
    const v = pinIndex.get(pinKey(wire.toComp, wire.toPin));
    if (u === undefined || v === undefined) continue;
    const current = (V[u] - V[v]) * G_WIRE;
    const absCurrent = Math.abs(current);
    if (absCurrent > maxCurrent) maxCurrent = absCurrent;
    wireCurrents.set(wire.id, {
      current,
      absCurrent,
      direction: current >= 0 ? 1 : -1,
    });
  }

  let totalPower = 0;
  let suppliedPower = 0;
  let absorbedPower = 0;
  let shortCircuit = false;
  let ledOvercurrent = false;
  let sIdx = 0;

  for (const comp of components) {
    const props = comp.props || {};
    if (comp.type === "dc-source" || comp.type === "ac-source") {
      const pNode = pinIndex.get(pinKey(comp.id, "pos"))!;
      const nNode = pinIndex.get(pinKey(comp.id, "neg"))!;
      const vDrop = V[pNode] - V[nNode];
      const current = -solution[numVars + sIdx];
      const power = Math.abs(vDrop * current);
      const signedSupplied = vDrop * current;
      totalPower += power;
      if (signedSupplied >= 0) suppliedPower += signedSupplied;
      else absorbedPower += -signedSupplied;
      if (Math.abs(current) > 40) shortCircuit = true;
      if (Math.abs(current) > maxCurrent) maxCurrent = Math.abs(current);
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current,
        power,
        conducting: Math.abs(current) > 1e-5,
      });
      sIdx++;
    } else if (
      comp.type === "resistor" ||
      comp.type === "lamp" ||
      comp.type === "ldr" ||
      comp.type === "thermistor"
    ) {
      const u = pinIndex.get(pinKey(comp.id, "a"))!;
      const v = pinIndex.get(pinKey(comp.id, "b"))!;
      let r = 330;
      if (comp.type === "ldr") r = computeLdrResistance(props.lightLevel);
      else if (comp.type === "thermistor") {
        r = computeThermistorResistance(props.temperature, props.resistance);
      } else {
        const rDefault = comp.type === "lamp" ? 120 : 330;
        r = Math.max(Number(props.resistance) > 0 ? Number(props.resistance) : rDefault, 1e-3);
      }
      const vDrop = V[u] - V[v];
      const current = vDrop / r;
      const power = Math.abs(vDrop * current);
      absorbedPower += power;
      const brightness = comp.type === "lamp" ? Math.min(1, Math.pow(power / 0.8, 0.55)) : 0;
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current,
        power,
        brightness,
        conducting: Math.abs(current) > 1e-5,
        extraVoltage: r,
      });
    } else if (comp.type === "dc-motor") {
      const pos = pinIndex.get(pinKey(comp.id, "pos"))!;
      const neg = pinIndex.get(pinKey(comp.id, "neg"))!;
      const r = Math.max(Number(props.resistance) > 0 ? Number(props.resistance) : 12, 0.5);
      const vNom = Math.max(1, Number(props.nominalVoltage) || 9);
      const vDrop = V[pos] - V[neg];
      const current = vDrop / r;
      const power = Math.abs(vDrop * current);
      absorbedPower += power;
      const rpm = Math.round((vDrop / vNom) * 1800);
      const spinDir: -1 | 0 | 1 = Math.abs(vDrop) < 0.05 ? 0 : vDrop > 0 ? 1 : -1;
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current,
        power,
        conducting: Math.abs(current) > 1e-4,
        energized: spinDir !== 0,
        rpm,
        spinDir,
        region:
          spinDir === 0
            ? "Berhenti"
            : `${Math.abs(rpm)} RPM (${spinDir > 0 ? "CW" : "CCW"})`,
      });
    } else if (comp.type === "transformer") {
      const p1 = pinIndex.get(pinKey(comp.id, "p1"))!;
      const p2 = pinIndex.get(pinKey(comp.id, "p2"))!;
      const s1 = pinIndex.get(pinKey(comp.id, "s1"))!;
      const s2 = pinIndex.get(pinKey(comp.id, "s2"))!;
      const vPri = V[p1] - V[p2];
      const vSec = V[s1] - V[s2];
      const iSec = -solution[numVars + sIdx];
      const power = Math.abs(vSec * iSec);
      compStates.set(comp.id, {
        voltageDrop: vSec,
        extraVoltage: vPri,
        current: iSec,
        power,
        conducting: Math.abs(iSec) > 1e-5 || Math.abs(vSec) > 1e-3,
        region: `1:${Number(props.turnsRatio) || 0.5}`,
      });
      sIdx++;
    } else if (comp.type === "regulator-7805") {
      const inN = pinIndex.get(pinKey(comp.id, "in"))!;
      const gndN = pinIndex.get(pinKey(comp.id, "gnd"))!;
      const outN = pinIndex.get(pinKey(comp.id, "out"))!;
      const vIn = V[inN] - V[gndN];
      const vOut = V[outN] - V[gndN];
      const stReg = regStates.get(comp.id) || "regulated";
      const iOut = stReg === "off" ? 0 : -solution[numVars + sIdx];
      const power = Math.max(0, (vIn - vOut) * Math.max(0, iOut));
      absorbedPower += power;
      compStates.set(comp.id, {
        voltageDrop: vOut,
        extraVoltage: vIn,
        current: iOut,
        power,
        conducting: stReg !== "off" && Math.abs(iOut) > 1e-5,
        region:
          stReg === "regulated"
            ? "Regulasi Aktif"
            : stReg === "dropout"
              ? "Dropout (Vin kurang)"
              : "Mati (Vin rendah)",
      });
      sIdx++;
    } else if (comp.type === "bridge-rectifier") {
      const ac1 = pinIndex.get(pinKey(comp.id, "ac1"))!;
      const ac2 = pinIndex.get(pinKey(comp.id, "ac2"))!;
      const pos = pinIndex.get(pinKey(comp.id, "pos"))!;
      const neg = pinIndex.get(pinKey(comp.id, "neg"))!;
      const vf = Math.max(Number(props.forwardVoltage) || 0.7, 0.1);
      const stB = bridgeStates.get(comp.id) || [false, false, false, false];
      const iOut =
        (stB[0] ? Math.max(0, V[ac1] - V[pos] - vf) : 0) +
        (stB[1] ? Math.max(0, V[ac2] - V[pos] - vf) : 0);
      const vDc = V[pos] - V[neg];
      const powerLoss = iOut * 2 * vf;
      absorbedPower += powerLoss;
      compStates.set(comp.id, {
        voltageDrop: vDc,
        extraVoltage: V[ac1] - V[ac2],
        current: iOut,
        power: powerLoss,
        conducting: iOut > 1e-5,
        region: stB.some(Boolean) ? "Menyearahkan" : "Blokir (<2·Vf)",
      });
    } else if (comp.type === "timer-555") {
      const vccN = pinIndex.get(pinKey(comp.id, "vcc"))!;
      const outN = pinIndex.get(pinKey(comp.id, "out"))!;
      const gndN = pinIndex.get(pinKey(comp.id, "gnd"))!;
      const vSup = V[vccN] - V[gndN];
      const vOut = V[outN] - V[gndN];
      const high = Boolean(timerStates.get(comp.id));
      const iOut = high ? (V[vccN] - 1.2 - V[outN]) * 0.04 : -(V[outN] - V[gndN]) * 0.04;
      compStates.set(comp.id, {
        voltageDrop: vOut,
        extraVoltage: vSup,
        current: iOut,
        power: Math.abs((vSup * vSup) * 1e-3),
        conducting: Math.abs(vOut) > 0.5,
        energized: high,
        region: vSup < 4.0 ? "VCC < 4 V" : high ? "OUT HIGH (1)" : "OUT LOW (0)",
      });
    } else if (comp.type === "net-label" || comp.type === "note") {
      const netPin = pinIndex.get(pinKey(comp.id, "net"));
      compStates.set(comp.id, {
        voltageDrop: netPin !== undefined ? V[netPin] : 0,
        current: 0,
        power: 0,
        conducting: false,
      });
    } else if (comp.type === "buzzer") {
      const pos = pinIndex.get(pinKey(comp.id, "pos"))!;
      const neg = pinIndex.get(pinKey(comp.id, "neg"))!;
      const r = Math.max(Number(props.resistance) > 0 ? Number(props.resistance) : 100, 10);
      const vDrop = V[pos] - V[neg];
      const current = vDrop / r;
      const energized = vDrop > 1.5 && current > 0.005;
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current,
        power: Math.abs(vDrop * current),
        conducting: energized,
        energized,
        region: energized ? "Berbunyi" : "Diam",
      });
    } else if (comp.type === "switch" || comp.type === "push-button") {
      const u = pinIndex.get(pinKey(comp.id, "a"))!;
      const v = pinIndex.get(pinKey(comp.id, "b"))!;
      const closed = comp.type === "push-button" ? Boolean(props.closed) : props.closed !== false;
      const vDrop = V[u] - V[v];
      const current = closed ? vDrop * 200 : 0;
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current,
        power: 0,
        conducting: closed && Math.abs(current) > 1e-5,
      });
    } else if (comp.type === "relay") {
      const coilA = pinIndex.get(pinKey(comp.id, "coilA"))!;
      const coilB = pinIndex.get(pinKey(comp.id, "coilB"))!;
      const com = pinIndex.get(pinKey(comp.id, "com"))!;
      const no = pinIndex.get(pinKey(comp.id, "no"))!;
      const rCoil = Math.max(10, Number(props.coilResistance) || 200);
      const vCoil = V[coilA] - V[coilB];
      const isOn = Boolean(relayStates.get(comp.id));
      const contactCurrent = isOn ? (V[com] - V[no]) * 200 : 0;
      compStates.set(comp.id, {
        voltageDrop: vCoil,
        current: contactCurrent,
        power: (vCoil * vCoil) / rCoil,
        conducting: isOn && Math.abs(contactCurrent) > 1e-5,
        energized: isOn,
        region: isOn ? "Kontak Tutup (ON)" : "Kontak Buka (OFF)",
      });
    } else if (comp.type === "capacitor") {
      const u = pinIndex.get(pinKey(comp.id, "a"))!;
      const v = pinIndex.get(pinKey(comp.id, "b"))!;
      const cap = Math.max(Number(props.capacitance) || 100e-6, 1e-12);
      const vPrev = prevCapVoltages.get(comp.id) || 0;
      const vDrop = V[u] - V[v];
      const current = dt > 0 ? (cap / dt) * (vDrop - vPrev) : 0;
      nextCapVoltages.set(comp.id, dt > 0 ? vDrop : vPrev);
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        capVoltage: dt > 0 ? vDrop : vPrev,
        current,
        power: Math.abs(vDrop * current),
        conducting: Math.abs(current) > 1e-5,
      });
    } else if (comp.type === "diode" || comp.type === "led") {
      const aNode = pinIndex.get(pinKey(comp.id, "anode"))!;
      const cNode = pinIndex.get(pinKey(comp.id, "cathode"))!;
      const vf = Math.max(Number(props.forwardVoltage) || (comp.type === "led" ? 2.0 : 0.7), 0.1);
      const on = Boolean(diodeStates.get(comp.id));
      const vDrop = V[aNode] - V[cNode];
      const current = on ? Math.max(0, vDrop - vf) : 0;
      const power = Math.abs(vDrop * current);
      const maxLed = Number(props.maxCurrent) || 0.03;
      const overcurrent = comp.type === "led" && current > maxLed;
      if (overcurrent) ledOvercurrent = true;
      const brightness = comp.type === "led" ? Math.min(1, current / 0.02) : 0;
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current,
        power,
        conducting: on && current > 1e-5,
        brightness,
        overcurrent,
      });
    } else if (comp.type === "current-source") {
      const neg = pinIndex.get(pinKey(comp.id, "neg"))!;
      const pos = pinIndex.get(pinKey(comp.id, "pos"))!;
      const vDrop = V[pos] - V[neg];
      const current = Number.isFinite(Number(props.current)) ? Number(props.current) : 0.02;
      const power = Math.abs(vDrop * current);
      totalPower += power;
      if (Math.abs(current) > maxCurrent) maxCurrent = Math.abs(current);
      if (Math.abs(vDrop) > 500) {
        warnings.push("Sumber arus terbuka: hubungkan beban agar tegangan tidak melonjak.");
      }
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current,
        power,
        conducting: Math.abs(current) > 1e-6,
      });
    } else if (comp.type === "inductor") {
      const u = pinIndex.get(pinKey(comp.id, "a"))!;
      const v = pinIndex.get(pinKey(comp.id, "b"))!;
      const ind = Math.max(Number(props.inductance) || 0.1, 1e-6);
      const rSeries = 0.05;
      const iPrev = prevIndCurrents.get(comp.id) || 0;
      const vDrop = V[u] - V[v];
      const iNext =
        dt > 0
          ? (dt / (ind + rSeries * dt)) * vDrop + (ind / (ind + rSeries * dt)) * iPrev
          : vDrop / rSeries;
      nextIndCurrents.set(comp.id, iNext);
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current: iNext,
        indCurrent: iNext,
        power: Math.abs(vDrop * iNext),
        conducting: Math.abs(iNext) > 1e-5,
      });
    } else if (comp.type === "potentiometer") {
      const a = pinIndex.get(pinKey(comp.id, "a"))!;
      const bPin = pinIndex.get(pinKey(comp.id, "b"))!;
      const w = pinIndex.get(pinKey(comp.id, "w"))!;
      const rTot = Math.max(Number(props.resistance) > 0 ? Number(props.resistance) : 1000, 1e-2);
      const ratio = Math.max(0.01, Math.min(0.99, (props.wiper ?? 50) / 100));
      const r1 = rTot * ratio;
      const r2 = rTot * (1 - ratio);
      const i1 = (V[a] - V[w]) / r1;
      const i2 = (V[w] - V[bPin]) / r2;
      const current = Math.max(Math.abs(i1), Math.abs(i2));
      const power = i1 * i1 * r1 + i2 * i2 * r2;
      compStates.set(comp.id, {
        voltageDrop: V[a] - V[bPin],
        current,
        power,
        wiperVoltage: V[w],
        conducting: current > 1e-5,
      });
    } else if (comp.type === "fuse") {
      const u = pinIndex.get(pinKey(comp.id, "a"))!;
      const v = pinIndex.get(pinKey(comp.id, "b"))!;
      const blown = Boolean(props.blown);
      const vDrop = V[u] - V[v];
      const current = blown ? 0 : vDrop * 200;
      const maxFuse = Math.max(Number(props.maxCurrent) || 0.5, 1e-3);
      const overcurrent = !blown && Math.abs(current) > maxFuse;
      if (overcurrent) {
        warnings.push(
          `Sekering ${comp.label || "F"} melebihi batas (${formatSI(maxFuse, "A")}) — putus!`
        );
      }
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current,
        power: 0,
        conducting: !blown && Math.abs(current) > 1e-5,
        overcurrent,
        blown,
      });
    } else if (comp.type === "voltmeter") {
      const pos = pinIndex.get(pinKey(comp.id, "pos"))!;
      const neg = pinIndex.get(pinKey(comp.id, "neg"))!;
      const vDrop = V[pos] - V[neg];
      const current = vDrop * 1e-7;
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current,
        power: Math.abs(vDrop * current),
        conducting: Math.abs(vDrop) > 1e-4,
      });
    } else if (comp.type === "ammeter") {
      const pos = pinIndex.get(pinKey(comp.id, "pos"))!;
      const neg = pinIndex.get(pinKey(comp.id, "neg"))!;
      const vDrop = V[pos] - V[neg];
      const current = vDrop * 100;
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current,
        power: Math.abs(vDrop * current),
        conducting: Math.abs(current) > 1e-5,
      });
    } else if (comp.type === "zener") {
      const aNode = pinIndex.get(pinKey(comp.id, "anode"))!;
      const cNode = pinIndex.get(pinKey(comp.id, "cathode"))!;
      const vf = Math.max(Number(props.forwardVoltage) || 0.7, 0.1);
      const vz = Math.max(Number(props.zenerVoltage) || 5.1, 0.5);
      const stZ = zenerStates.get(comp.id) || "off";
      const vDrop = V[aNode] - V[cNode];
      let current = 0;
      let region = "Blokir (OFF)";
      if (stZ === "forward") {
        current = Math.max(0, vDrop - vf);
        region = "Bias Maju";
      } else if (stZ === "breakdown") {
        current = -Math.max(0, (-vDrop - vz) * 2);
        region = "Regulasi Zener";
      }
      compStates.set(comp.id, {
        voltageDrop: vDrop,
        current,
        power: Math.abs(vDrop * current),
        conducting: stZ !== "off" && Math.abs(current) > 1e-5,
        region,
      });
    } else if (comp.type === "npn") {
      const bNode = pinIndex.get(pinKey(comp.id, "base"))!;
      const cNode = pinIndex.get(pinKey(comp.id, "collector"))!;
      const eNode = pinIndex.get(pinKey(comp.id, "emitter"))!;
      const vbeOn = Math.max(0.3, Number(props.vbeOn) || 0.7);
      const beta = Math.max(5, Math.min(500, Number(props.beta) || 100));
      const vbe = V[bNode] - V[eNode];
      const vce = V[cNode] - V[eNode];
      const stNpn = npnStates.get(comp.id) || "cutoff";
      const ib = stNpn === "cutoff" ? 0 : Math.max(0, (vbe - vbeOn) * 0.01);
      const ic =
        stNpn === "cutoff"
          ? 0
          : stNpn === "active"
            ? beta * ib
            : Math.max(0, (vce - 0.2) * 0.5);
      const region =
        stNpn === "cutoff" ? "Cutoff (OFF)" : stNpn === "active" ? "Aktif" : "Saturasi (ON)";
      compStates.set(comp.id, {
        voltageDrop: vce,
        current: ic,
        power: Math.abs(vce * ic) + Math.abs(vbe * ib),
        conducting: stNpn !== "cutoff" && ic > 1e-5,
        region,
        extraVoltage: vbe,
      });
    } else if (comp.type === "nmos") {
      const gNode = pinIndex.get(pinKey(comp.id, "gate"))!;
      const dNode = pinIndex.get(pinKey(comp.id, "drain"))!;
      const sNode = pinIndex.get(pinKey(comp.id, "source"))!;
      const rdsOn = Math.max(0.05, Number(props.rdsOn) || 1.0);
      const vgs = V[gNode] - V[sNode];
      const vds = V[dNode] - V[sNode];
      const isOn = Boolean(nmosStates.get(comp.id));
      const idCurr = isOn ? vds / rdsOn : 0;
      compStates.set(comp.id, {
        voltageDrop: vds,
        current: idCurr,
        power: Math.abs(vds * idCurr),
        conducting: isOn && Math.abs(idCurr) > 1e-5,
        region: isOn ? "Konduksi (ON)" : "Cutoff (OFF)",
        extraVoltage: vgs,
      });
    } else if (comp.type === "opamp") {
      const inpNode = pinIndex.get(pinKey(comp.id, "inp"))!;
      const innNode = pinIndex.get(pinKey(comp.id, "inn"))!;
      const outNode = pinIndex.get(pinKey(comp.id, "out"))!;
      const vDiff = V[inpNode] - V[innNode];
      const vOut = V[outNode];
      const stOa = opampStates.get(comp.id) || "linear";
      const gain = Math.max(10, Math.min(100000, Number(props.gain) || 1000));
      const vSat = Math.max(1, Number(props.vSat) || 12);
      const vIdeal = stOa === "linear" ? gain * vDiff : stOa === "sat-high" ? vSat : -vSat;
      const iOut = (vIdeal - vOut) * 0.1;
      const region =
        stOa === "linear" ? "Linear" : stOa === "sat-high" ? "Saturasi +" : "Saturasi −";
      compStates.set(comp.id, {
        voltageDrop: vOut,
        current: iOut,
        power: Math.abs(vOut * iOut),
        conducting: Math.abs(vOut) > 1e-4,
        region,
        extraVoltage: vDiff,
      });
    } else if (comp.type === "ground") {
      compStates.set(comp.id, { voltageDrop: 0, current: 0, power: 0, conducting: false });
    }
  }

  // Tambahkan daya disipasi komponen pasif/aktif lain ke absorbedPower & evaluasi batas daya (overpower)
  const overpowerLabels: string[] = [];
  for (const comp of components) {
    const st = compStates.get(comp.id);
    if (!st) continue;
    if (
      ![
        "dc-source",
        "ac-source",
        "current-source",
        "resistor",
        "lamp",
        "ldr",
        "thermistor",
        "dc-motor",
        "regulator-7805",
        "bridge-rectifier",
        "transformer",
        "timer-555",
      ].includes(comp.type)
    ) {
      absorbedPower += st.power;
    }

    const p = comp.props || {};
    let rated: number | null = null;
    if (
      comp.type === "resistor" ||
      comp.type === "potentiometer" ||
      comp.type === "ldr" ||
      comp.type === "thermistor"
    ) {
      rated = Number(p.maxPower) > 0 ? Number(p.maxPower) : 0.25;
    } else if (
      comp.type === "diode" ||
      comp.type === "zener" ||
      comp.type === "npn" ||
      comp.type === "nmos"
    ) {
      rated = Number(p.maxPower) > 0 ? Number(p.maxPower) : 0.5;
    } else if (comp.type === "regulator-7805") {
      rated = Number(p.maxPower) > 0 ? Number(p.maxPower) : 1.0;
    } else if (comp.type === "dc-motor") {
      rated = Number(p.maxPower) > 0 ? Number(p.maxPower) : 5.0;
    } else if (comp.type === "led") {
      rated = Number(p.maxPower) > 0 ? Number(p.maxPower) : 0.1;
    }

    if (rated !== null) {
      st.ratedPower = rated;
      st.thermalRatio = st.power / rated;
      if (st.thermalRatio > 1.001) {
        st.overpower = true;
        overpowerLabels.push(
          `${comp.label || comp.type} (${formatSI(st.power, "W")} > ${formatSI(rated, "W")})`
        );
      }
    }
  }

  // Petakan state subcircuit kembali ke komponen asli di papan
  for (const [subId, entry] of expanded.subcircuitMap.entries()) {
    for (const [extPin, internalKey] of entry.pinToInternalKey.entries()) {
      const v = nodeVoltages.get(internalKey);
      if (v !== undefined) {
        nodeVoltages.set(pinKey(subId, extPin), v);
      }
    }
    let subPower = 0;
    let subMaxI = 0;
    let subOverpower = false;
    for (const icId of entry.internalCompIds) {
      const st = compStates.get(icId);
      if (!st) continue;
      subPower += st.power;
      if (Math.abs(st.current) > Math.abs(subMaxI)) subMaxI = st.current;
      if (st.overpower || st.overcurrent) subOverpower = true;
    }
    compStates.set(subId, {
      voltageDrop: 0,
      current: subMaxI,
      power: subPower,
      conducting: Math.abs(subMaxI) > 1e-5,
      overpower: subOverpower,
      region: `${entry.def.components.length} Komp`,
    });
  }

  if (shortCircuit) {
    warnings.push("Hubung singkat terdeteksi (> 40 A)! Tambahkan resistor pembatas atau buka saklar.");
  }
  if (ledOvercurrent) {
    warnings.push("Arus LED melebihi batas aman (30 mA). Perbesar nilai resistor seri.");
  }
  if (overpowerLabels.length > 0) {
    warnings.push(
      `Over-power / panas pada ${overpowerLabels[0]}! Perbesar resistansi atau naikkan batas daya.`
    );
  }

  return {
    nodeVoltages,
    wireCurrents,
    compStates,
    nextCapVoltages,
    nextIndCurrents,
    warnings,
    totalPower,
    suppliedPower,
    absorbedPower,
    maxCurrent,
    shortCircuit,
    autoGround,
  };
}

function solveComplexLinear(
  ArIn: Float64Array[],
  AiIn: Float64Array[],
  brIn: Float64Array,
  biIn: Float64Array
): { xr: Float64Array; xi: Float64Array } | null {
  const n = brIn.length;
  const Ar = ArIn.map((row) => new Float64Array(row));
  const Ai = AiIn.map((row) => new Float64Array(row));
  const br = new Float64Array(brIn);
  const bi = new Float64Array(biIn);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.hypot(Ar[col][col], Ai[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.hypot(Ar[r][col], Ai[r][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) return null;
    if (pivotRow !== col) {
      [Ar[col], Ar[pivotRow]] = [Ar[pivotRow], Ar[col]];
      [Ai[col], Ai[pivotRow]] = [Ai[pivotRow], Ai[col]];
      [br[col], br[pivotRow]] = [br[pivotRow], br[col]];
      [bi[col], bi[pivotRow]] = [bi[pivotRow], bi[col]];
    }

    const pr = Ar[col][col];
    const pi = Ai[col][col];
    const pDen = pr * pr + pi * pi;

    for (let r = col + 1; r < n; r++) {
      const cr = Ar[r][col];
      const ci = Ai[r][col];
      if (cr === 0 && ci === 0) continue;
      // factor = c / p
      const fr = (cr * pr + ci * pi) / pDen;
      const fi = (ci * pr - cr * pi) / pDen;
      for (let c = col; c < n; c++) {
        const ar = Ar[col][c];
        const ai = Ai[col][c];
        Ar[r][c] -= fr * ar - fi * ai;
        Ai[r][c] -= fr * ai + fi * ar;
      }
      br[r] -= fr * br[col] - fi * bi[col];
      bi[r] -= fr * bi[col] + fi * br[col];
    }
  }

  const xr = new Float64Array(n);
  const xi = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sr = br[r];
    let si = bi[r];
    for (let c = r + 1; c < n; c++) {
      sr -= Ar[r][c] * xr[c] - Ai[r][c] * xi[c];
      si -= Ar[r][c] * xi[c] + Ai[r][c] * xr[c];
    }
    const pr = Ar[r][r];
    const pi = Ai[r][r];
    const pDen = pr * pr + pi * pi;
    xr[r] = (sr * pr + si * pi) / pDen;
    xi[r] = (si * pr - sr * pi) / pDen;
  }
  return { xr, xi };
}

export function computeBodeAnalysis(
  rawComponents: CircuitComponent[],
  rawWires: Wire[],
  targetCompId?: string | null
): BodeAnalysisResult | null {
  const expanded = expandSubcircuits("electronic", rawComponents, rawWires);
  const components = expanded.components;
  const wires = expanded.wires;

  const sourceComp =
    components.find((c) => c.type === "ac-source") ||
    components.find((c) => c.type === "dc-source");
  if (!sourceComp) return null;

  const nonSourceTargets = components.filter(
    (c) =>
      c.id !== sourceComp.id &&
      c.type !== "ground" &&
      c.type !== "dc-source" &&
      c.type !== "ac-source" &&
      c.type !== "net-label" &&
      c.type !== "note"
  );
  const targetComp =
    (targetCompId ? nonSourceTargets.find((c) => c.id === targetCompId) : null) ||
    nonSourceTargets.find((c) => ["capacitor", "inductor", "opamp", "voltmeter", "transformer"].includes(c.type)) ||
    nonSourceTargets.find((c) => ["resistor", "potentiometer", "lamp", "buzzer", "dc-motor"].includes(c.type)) ||
    null;
  if (!targetComp) return null;

  const pinIndex = new Map<string, number>();
  let numPins = 0;
  const compPins = new Map<string, number[]>();

  for (const comp of components) {
    const pins = getCompPins(comp);
    if (pins.length === 0) continue;
    const idxs: number[] = [];
    for (const pin of pins) {
      const k = pinKey(comp.id, pin.name);
      pinIndex.set(k, numPins);
      idxs.push(numPins++);
    }
    compPins.set(comp.id, idxs);
  }
  if (numPins === 0) return null;

  const netGroups = new Map<string, number[]>();
  for (const comp of components) {
    if (comp.type !== "net-label") continue;
    const nm = (comp.props?.netName || "NET1").trim().toUpperCase();
    const idx = pinIndex.get(pinKey(comp.id, "net"));
    if (nm && idx !== undefined) {
      if (!netGroups.has(nm)) netGroups.set(nm, []);
      netGroups.get(nm)!.push(idx);
    }
  }

  const adj: number[][] = Array.from({ length: numPins }, () => []);
  for (const wire of wires) {
    const u = pinIndex.get(pinKey(wire.fromComp, wire.fromPin));
    const v = pinIndex.get(pinKey(wire.toComp, wire.toPin));
    if (u !== undefined && v !== undefined) {
      adj[u].push(v);
      adj[v].push(u);
    }
  }
  for (const idxs of netGroups.values()) {
    for (let i = 1; i < idxs.length; i++) {
      adj[idxs[0]].push(idxs[i]);
      adj[idxs[i]].push(idxs[0]);
    }
  }
  for (const idxs of compPins.values()) {
    for (let i = 1; i < idxs.length; i++) {
      adj[idxs[0]].push(idxs[i]);
      adj[idxs[i]].push(idxs[0]);
    }
  }

  const islandOf = new Int32Array(numPins).fill(-1);
  const islands: number[][] = [];
  for (let start = 0; start < numPins; start++) {
    if (islandOf[start] !== -1) continue;
    const islandId = islands.length;
    const members: number[] = [];
    const queue = [start];
    islandOf[start] = islandId;
    while (queue.length) {
      const u = queue.shift()!;
      members.push(u);
      for (const v of adj[u]) {
        if (islandOf[v] === -1) {
          islandOf[v] = islandId;
          queue.push(v);
        }
      }
    }
    islands.push(members);
  }

  const groundNodes = new Set<number>();
  for (const members of islands) {
    const memberSet = new Set(members);
    let refNode: number | null = null;
    for (const comp of components) {
      if (comp.type === "ground") {
        const gIdx = pinIndex.get(pinKey(comp.id, "gnd"));
        if (gIdx !== undefined && memberSet.has(gIdx)) {
          refNode = gIdx;
          groundNodes.add(gIdx);
        }
      }
    }
    if (refNode === null) {
      const gndNet = netGroups.get("GND");
      if (gndNet) {
        for (const gIdx of gndNet) {
          if (memberSet.has(gIdx)) {
            refNode = gIdx;
            groundNodes.add(gIdx);
          }
        }
      }
    }
    if (refNode === null) {
      for (const comp of components) {
        if (
          comp.type === "dc-source" ||
          comp.type === "ac-source" ||
          comp.type === "current-source"
        ) {
          const nIdx = pinIndex.get(pinKey(comp.id, "neg"));
          if (nIdx !== undefined && memberSet.has(nIdx)) {
            refNode = nIdx;
            break;
          }
        }
      }
    }
    if (refNode === null) refNode = members[0];
    groundNodes.add(refNode);
  }

  const nodeVar = new Int32Array(numPins).fill(-1);
  let numVars = 0;
  for (let i = 0; i < numPins; i++) {
    if (!groundNodes.has(i)) nodeVar[i] = numVars++;
  }

  const sources = components.filter(
    (c) => c.type === "dc-source" || c.type === "ac-source" || c.type === "transformer"
  );
  const totalVars = numVars + sources.length;
  if (totalVars === 0) return null;

  const points: BodePoint[] = [];
  const steps = 48;
  const fMin = 0.5;
  const fMax = 100000;

  for (let s = 0; s < steps; s++) {
    const freq = fMin * Math.pow(fMax / fMin, s / (steps - 1));
    const omega = 2 * Math.PI * freq;

    const Ar = Array.from({ length: totalVars }, () => new Float64Array(totalVars));
    const Ai = Array.from({ length: totalVars }, () => new Float64Array(totalVars));
    const br = new Float64Array(totalVars);
    const bi = new Float64Array(totalVars);

    const stampY = (u: number, v: number, yr: number, yi: number) => {
      const vu = nodeVar[u];
      const vv = nodeVar[v];
      if (vu >= 0) {
        Ar[vu][vu] += yr;
        Ai[vu][vu] += yi;
      }
      if (vv >= 0) {
        Ar[vv][vv] += yr;
        Ai[vv][vv] += yi;
      }
      if (vu >= 0 && vv >= 0) {
        Ar[vu][vv] -= yr;
        Ai[vu][vv] -= yi;
        Ar[vv][vu] -= yr;
        Ai[vv][vu] -= yi;
      }
    };

    for (let i = 0; i < numVars; i++) {
      Ar[i][i] += G_MIN;
    }
    for (const wire of wires) {
      const u = pinIndex.get(pinKey(wire.fromComp, wire.fromPin));
      const v = pinIndex.get(pinKey(wire.toComp, wire.toPin));
      if (u !== undefined && v !== undefined) stampY(u, v, G_WIRE, 0);
    }
    for (const idxs of netGroups.values()) {
      for (let i = 1; i < idxs.length; i++) stampY(idxs[0], idxs[i], G_WIRE, 0);
    }

    let sIdx = 0;
    for (const comp of components) {
      const props = comp.props || {};
      if (
        comp.type === "resistor" ||
        comp.type === "lamp" ||
        comp.type === "buzzer" ||
        comp.type === "dc-motor" ||
        comp.type === "ldr" ||
        comp.type === "thermistor"
      ) {
        const isPos = comp.type === "buzzer" || comp.type === "dc-motor";
        const u = pinIndex.get(pinKey(comp.id, isPos ? "pos" : "a"))!;
        const v = pinIndex.get(pinKey(comp.id, isPos ? "neg" : "b"))!;
        let r = 330;
        if (comp.type === "ldr") r = computeLdrResistance(props.lightLevel);
        else if (comp.type === "thermistor") {
          r = computeThermistorResistance(props.temperature, props.resistance);
        } else {
          const rDefault =
            comp.type === "lamp"
              ? 120
              : comp.type === "buzzer"
                ? 100
                : comp.type === "dc-motor"
                  ? 12
                  : 330;
          r = Math.max(Number(props.resistance) > 0 ? Number(props.resistance) : rDefault, 1e-3);
        }
        stampY(u, v, 1 / r, 0);
      } else if (comp.type === "capacitor") {
        const u = pinIndex.get(pinKey(comp.id, "a"))!;
        const v = pinIndex.get(pinKey(comp.id, "b"))!;
        const cap = Math.max(Number(props.capacitance) || 100e-6, 1e-12);
        stampY(u, v, 0, omega * cap);
      } else if (comp.type === "inductor") {
        const u = pinIndex.get(pinKey(comp.id, "a"))!;
        const v = pinIndex.get(pinKey(comp.id, "b"))!;
        const ind = Math.max(Number(props.inductance) || 0.1, 1e-6);
        const rL = 0.05;
        const wl = omega * ind;
        const den = rL * rL + wl * wl;
        stampY(u, v, rL / den, -wl / den);
      } else if (comp.type === "potentiometer") {
        const a = pinIndex.get(pinKey(comp.id, "a"))!;
        const bPin = pinIndex.get(pinKey(comp.id, "b"))!;
        const w = pinIndex.get(pinKey(comp.id, "w"))!;
        const rTot = Math.max(Number(props.resistance) > 0 ? Number(props.resistance) : 1000, 1e-2);
        const ratio = Math.max(0.01, Math.min(0.99, (props.wiper ?? 50) / 100));
        stampY(a, w, 1 / (rTot * ratio), 0);
        stampY(w, bPin, 1 / (rTot * (1 - ratio)), 0);
      } else if (comp.type === "switch" || comp.type === "push-button" || comp.type === "fuse") {
        const u = pinIndex.get(pinKey(comp.id, "a"))!;
        const v = pinIndex.get(pinKey(comp.id, "b"))!;
        const closed =
          comp.type === "fuse"
            ? !props.blown
            : comp.type === "push-button"
              ? Boolean(props.closed)
              : props.closed !== false;
        stampY(u, v, closed ? 200 : G_MIN, 0);
      } else if (comp.type === "relay") {
        const coilA = pinIndex.get(pinKey(comp.id, "coilA"))!;
        const coilB = pinIndex.get(pinKey(comp.id, "coilB"))!;
        const com = pinIndex.get(pinKey(comp.id, "com"))!;
        const no = pinIndex.get(pinKey(comp.id, "no"))!;
        const rCoil = Math.max(10, Number(props.coilResistance) || 200);
        stampY(coilA, coilB, 1 / rCoil, 0);
        stampY(com, no, 200, 0);
      } else if (comp.type === "voltmeter") {
        stampY(
          pinIndex.get(pinKey(comp.id, "pos"))!,
          pinIndex.get(pinKey(comp.id, "neg"))!,
          1e-7,
          0
        );
      } else if (comp.type === "ammeter") {
        stampY(
          pinIndex.get(pinKey(comp.id, "pos"))!,
          pinIndex.get(pinKey(comp.id, "neg"))!,
          100,
          0
        );
      } else if (comp.type === "diode" || comp.type === "led" || comp.type === "zener") {
        stampY(
          pinIndex.get(pinKey(comp.id, "anode"))!,
          pinIndex.get(pinKey(comp.id, "cathode"))!,
          1,
          0
        );
      } else if (comp.type === "npn") {
        stampY(
          pinIndex.get(pinKey(comp.id, "base"))!,
          pinIndex.get(pinKey(comp.id, "emitter"))!,
          0.01,
          0
        );
        stampY(
          pinIndex.get(pinKey(comp.id, "collector"))!,
          pinIndex.get(pinKey(comp.id, "emitter"))!,
          0.5,
          0
        );
      } else if (comp.type === "nmos") {
        stampY(
          pinIndex.get(pinKey(comp.id, "drain"))!,
          pinIndex.get(pinKey(comp.id, "source"))!,
          1,
          0
        );
      } else if (comp.type === "opamp") {
        const inpNode = pinIndex.get(pinKey(comp.id, "inp"))!;
        const innNode = pinIndex.get(pinKey(comp.id, "inn"))!;
        const outNode = pinIndex.get(pinKey(comp.id, "out"))!;
        const gain = Math.max(10, Math.min(100000, Number(props.gain) || 1000));
        const gOut = 0.1;
        stampY(inpNode, innNode, 1e-7, 0);
        const vo = nodeVar[outNode];
        const vp = nodeVar[inpNode];
        const vn = nodeVar[innNode];
        if (vo >= 0) {
          Ar[vo][vo] += gOut;
          if (vp >= 0) Ar[vo][vp] -= gOut * gain;
          if (vn >= 0) Ar[vo][vn] += gOut * gain;
        }
      } else if (comp.type === "dc-source" || comp.type === "ac-source") {
        const pNode = pinIndex.get(pinKey(comp.id, "pos"))!;
        const nNode = pinIndex.get(pinKey(comp.id, "neg"))!;
        const row = numVars + sIdx;
        const vp = nodeVar[pNode];
        const vn = nodeVar[nNode];
        if (vp >= 0) {
          Ar[vp][row] += 1;
          Ar[row][vp] += 1;
        }
        if (vn >= 0) {
          Ar[vn][row] -= 1;
          Ar[row][vn] -= 1;
        }
        br[row] = comp.id === sourceComp.id ? 1 : 0;
        sIdx++;
      } else if (comp.type === "transformer") {
        const p1 = pinIndex.get(pinKey(comp.id, "p1"))!;
        const p2 = pinIndex.get(pinKey(comp.id, "p2"))!;
        const s1 = pinIndex.get(pinKey(comp.id, "s1"))!;
        const s2 = pinIndex.get(pinKey(comp.id, "s2"))!;
        const ratio = Math.max(0.05, Math.min(20, Number(props.turnsRatio) || 0.5));
        stampY(p1, p2, 1e-5, 0);
        stampY(s1, s2, 1e-6, 0);
        stampY(p2, s2, 1e-7, 0);
        const row = numVars + sIdx;
        const vp1 = nodeVar[p1];
        const vp2 = nodeVar[p2];
        const vs1 = nodeVar[s1];
        const vs2 = nodeVar[s2];
        if (vs1 >= 0) {
          Ar[vs1][row] += 1;
          Ar[row][vs1] += 1;
        }
        if (vs2 >= 0) {
          Ar[vs2][row] -= 1;
          Ar[row][vs2] -= 1;
        }
        if (vp1 >= 0) {
          Ar[vp1][row] -= ratio;
          Ar[row][vp1] -= ratio;
        }
        if (vp2 >= 0) {
          Ar[vp2][row] += ratio;
          Ar[row][vp2] += ratio;
        }
        Ar[row][row] -= 0.05;
        sIdx++;
      }
    }

    const sol = solveComplexLinear(Ar, Ai, br, bi);
    if (!sol) continue;

    let pA = -1;
    let pB = -1;
    if (targetComp.type === "opamp") {
      pA = pinIndex.get(pinKey(targetComp.id, "out"))!;
    } else if (targetComp.type === "potentiometer") {
      pA = pinIndex.get(pinKey(targetComp.id, "w"))!;
      pB = pinIndex.get(pinKey(targetComp.id, "b"))!;
    } else if (
      targetComp.type === "voltmeter" ||
      targetComp.type === "ammeter" ||
      targetComp.type === "buzzer" ||
      targetComp.type === "dc-motor"
    ) {
      pA = pinIndex.get(pinKey(targetComp.id, "pos"))!;
      pB = pinIndex.get(pinKey(targetComp.id, "neg"))!;
    } else if (targetComp.type === "transformer") {
      pA = pinIndex.get(pinKey(targetComp.id, "s1"))!;
      pB = pinIndex.get(pinKey(targetComp.id, "s2"))!;
    } else if (targetComp.type === "diode" || targetComp.type === "led" || targetComp.type === "zener") {
      pA = pinIndex.get(pinKey(targetComp.id, "anode"))!;
      pB = pinIndex.get(pinKey(targetComp.id, "cathode"))!;
    } else {
      const pins = getCompPins(targetComp);
      if (pins.length >= 2) {
        pA = pinIndex.get(pinKey(targetComp.id, pins[0].name))!;
        pB = pinIndex.get(pinKey(targetComp.id, pins[1].name))!;
      }
    }

    const vAr = pA >= 0 && nodeVar[pA] >= 0 ? sol.xr[nodeVar[pA]] : 0;
    const vAi = pA >= 0 && nodeVar[pA] >= 0 ? sol.xi[nodeVar[pA]] : 0;
    const vBr = pB >= 0 && nodeVar[pB] >= 0 ? sol.xr[nodeVar[pB]] : 0;
    const vBi = pB >= 0 && nodeVar[pB] >= 0 ? sol.xi[nodeVar[pB]] : 0;

    const vr = vAr - vBr;
    const vi = vAi - vBi;
    const magRatio = Math.hypot(vr, vi);
    const gainDb = 20 * Math.log10(Math.max(1e-6, magRatio));
    const phaseDeg = (Math.atan2(vi, vr) * 180) / Math.PI;
    points.push({ freq, gainDb, phaseDeg, magRatio });
  }

  if (points.length === 0) return null;
  let maxGainDb = -Infinity;
  for (const pt of points) {
    if (pt.gainDb > maxGainDb) maxGainDb = pt.gainDb;
  }
  const targetDb = maxGainDb - 3;
  let cutoffHz: number | null = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const da = a.gainDb - targetDb;
    const db = b.gainDb - targetDb;
    if ((da >= 0 && db <= 0) || (da <= 0 && db >= 0)) {
      if (a.gainDb !== b.gainDb) {
        const frac = (targetDb - a.gainDb) / (b.gainDb - a.gainDb);
        const logF =
          Math.log10(a.freq) + frac * (Math.log10(b.freq) - Math.log10(a.freq));
        cutoffHz = Math.pow(10, logF);
        break;
      }
    }
  }

  return {
    points,
    cutoffHz,
    sourceLabel: sourceComp.label || sourceComp.type,
    targetLabel: targetComp.label || targetComp.type,
    maxGainDb,
  };
}

export function computeDcSweep(
  components: CircuitComponent[],
  wires: Wire[],
  options: {
    sourceId?: string | null;
    targetId?: string | null;
    minVal?: number;
    maxVal?: number;
    steps?: number;
  } = {}
): DcSweepResult | null {
  const sourceComp =
    (options.sourceId
      ? components.find(
          (c) =>
            c.id === options.sourceId &&
            (c.type === "dc-source" || c.type === "ac-source" || c.type === "potentiometer")
        )
      : null) ||
    components.find((c) => c.type === "dc-source" || c.type === "ac-source") ||
    components.find((c) => c.type === "potentiometer");
  if (!sourceComp) return null;

  const isPot = sourceComp.type === "potentiometer";
  const paramKind: "voltage" | "wiper" = isPot ? "wiper" : "voltage";
  const hasZener = components.some((c) => c.type === "zener");
  const baseV = Number(sourceComp.props?.voltage ?? sourceComp.props?.amplitude ?? 9) || 9;

  const minVal =
    options.minVal !== undefined && Number.isFinite(options.minVal)
      ? options.minVal
      : isPot
        ? 1
        : hasZener
          ? -10
          : 0;
  const maxVal =
    options.maxVal !== undefined && Number.isFinite(options.maxVal)
      ? options.maxVal
      : isPot
        ? 99
        : Math.max(12, Math.ceil(Math.abs(baseV) * 1.5));

  const targetComp =
    (options.targetId
      ? components.find(
          (c) =>
            c.id === options.targetId &&
            c.id !== sourceComp.id &&
            c.type !== "ground" &&
            c.type !== "note"
        )
      : null) ||
    components.find((c) =>
      ["zener", "diode", "led", "npn", "nmos", "opamp", "regulator-7805"].includes(c.type)
    ) ||
    components.find(
      (c) =>
        c.id !== sourceComp.id &&
        ["dc-motor", "resistor", "lamp", "voltmeter", "ammeter", "ldr", "thermistor"].includes(c.type)
    );
  if (!targetComp) return null;

  const steps = Math.max(10, Math.min(81, options.steps ?? 41));
  const points: DcSweepPoint[] = [];

  for (let i = 0; i < steps; i++) {
    const x = minVal + ((maxVal - minVal) * i) / (steps - 1);
    const sweptComps = components.map((c) => {
      if (c.id !== sourceComp.id) return c;
      if (isPot) {
        return { ...c, props: { ...c.props, wiper: x } };
      }
      if (c.type === "ac-source") {
        return { ...c, type: "dc-source", props: { ...c.props, voltage: x } };
      }
      return { ...c, props: { ...c.props, voltage: x } };
    });

    const sol = solveElectronic(sweptComps, wires, { dt: 0, simTime: 0 });
    const st = sol.compStates.get(targetComp.id);
    if (st) {
      points.push({
        x,
        vOut: st.voltageDrop,
        iOut: st.current,
        power: st.power,
      });
    }
  }

  if (points.length === 0) return null;
  return {
    sourceId: sourceComp.id,
    sourceLabel: sourceComp.label || sourceComp.type,
    paramKind,
    xUnit: isPot ? "%" : "V",
    targetId: targetComp.id,
    targetLabel: targetComp.label || targetComp.type,
    points,
  };
}

export function computeTheveninNorton(
  components: CircuitComponent[],
  wires: Wire[],
  pinA: PendingPin,
  pinB: PendingPin
): TheveninNortonResult | null {
  if (pinA.compId === pinB.compId && pinA.pinName === pinB.pinName) return null;

  const compA = components.find((c) => c.id === pinA.compId);
  const compB = components.find((c) => c.id === pinB.compId);
  if (!compA || !compB) return null;

  const sol0 = solveElectronic(components, wires, { dt: 0, simTime: 0 });
  const vA0 = sol0.nodeVoltages.get(pinKey(pinA.compId, pinA.pinName));
  const vB0 = sol0.nodeVoltages.get(pinKey(pinB.compId, pinB.pinName));
  if (vA0 === undefined || vB0 === undefined) return null;

  const vTh = vA0 - vB0;
  const iTest = 0.001; // 1 mA arus uji
  const probeComp: CircuitComponent = {
    id: "__thev_probe_src",
    mode: "electronic",
    type: "current-source",
    label: "I_TEST",
    x: 0,
    y: 0,
    props: { current: iTest },
  };
  const testWires: Wire[] = [
    ...wires,
    {
      id: "__thev_w1",
      fromComp: "__thev_probe_src",
      fromPin: "pos",
      toComp: pinA.compId,
      toPin: pinA.pinName,
    },
    {
      id: "__thev_w2",
      fromComp: "__thev_probe_src",
      fromPin: "neg",
      toComp: pinB.compId,
      toPin: pinB.pinName,
    },
  ];
  const sol1 = solveElectronic([...components, probeComp], testWires, { dt: 0, simTime: 0 });
  const vA1 = sol1.nodeVoltages.get(pinKey(pinA.compId, pinA.pinName)) ?? vA0;
  const vB1 = sol1.nodeVoltages.get(pinKey(pinB.compId, pinB.pinName)) ?? vB0;
  const rRaw = Math.abs((vA1 - vB1 - vTh) / iTest);

  const isIdealSource = rRaw < 1e-2;
  const isOpenCircuit = !Number.isFinite(rRaw) || rRaw > 1e7;
  const rTh = isOpenCircuit ? null : isIdealSource ? 0 : rRaw;
  const iNorton = rTh && rTh > 1e-4 ? vTh / rTh : null;

  return {
    vTh,
    rTh,
    iNorton,
    deltaV: vTh,
    isIdealSource,
    isOpenCircuit,
    pinALabel: `${compA.label || compA.type}:${pinA.pinName}`,
    pinBLabel: `${compB.label || compB.type}:${pinB.pinName}`,
  };
}
