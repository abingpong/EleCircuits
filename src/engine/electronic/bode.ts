import { expandSubcircuits } from "../subcircuit";
import { getCompPins } from "../symbols";
import type { BodeAnalysisResult, BodePoint, CircuitComponent, Wire } from "../../types/circuit";
import { G_MIN, G_WIRE, computeLdrResistance, computeThermistorResistance, pinKey } from "./helpers";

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
