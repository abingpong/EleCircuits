import { expandSubcircuits } from "./subcircuit";
import type {
  CircuitComponent,
  LogicBit,
  LogicIOItem,
  LogicSolution,
  Wire,
} from "../types/circuit";

export interface GateSpec {
  inputs: 1 | 2;
  evaluate: (a: number, b: number) => number;
}

export const GATES: Record<string, GateSpec> = {
  and: { inputs: 2, evaluate: (a, b) => a & b },
  or: { inputs: 2, evaluate: (a, b) => a | b },
  not: { inputs: 1, evaluate: (a) => 1 - a },
  nand: { inputs: 2, evaluate: (a, b) => 1 - (a & b) },
  nor: { inputs: 2, evaluate: (a, b) => 1 - (a | b) },
  xor: { inputs: 2, evaluate: (a, b) => a ^ b },
  xnor: { inputs: 2, evaluate: (a, b) => 1 - (a ^ b) },
  buffer: { inputs: 1, evaluate: (a) => a },
};

function toBit(val: number): LogicBit {
  return val === 1 ? 1 : 0;
}

export function gateValue(type: string, a: LogicBit, b: LogicBit): LogicBit {
  const gate = GATES[type];
  if (!gate) return null;
  if (a !== null && (gate.inputs === 1 || b !== null)) {
    return toBit(gate.evaluate(a, b ?? 0));
  }
  const withZero = gate.evaluate(a ?? 0, b ?? 0);
  const withOne = gate.evaluate(a ?? 1, b ?? 1);
  if (gate.inputs === 2 && a === null && b === null) return null;
  return withZero === withOne ? toBit(withZero) : null;
}

export const SEQUENTIAL_TYPES = new Set([
  "sr-latch",
  "dff",
  "jkff",
  "counter4",
  "shift-reg4",
]);

interface VirtualNetResolution {
  graphWires: Wire[];
  netDriverByGroup: Map<string, { compId: string; pinName: string; origWireIds: string[] }>;
  compToNetGroup: Map<string, string>;
  wireToNetGroup: Map<string, string>;
}

function resolveLogicNetLabels(
  components: CircuitComponent[],
  wires: Wire[]
): VirtualNetResolution {
  const netLabelComps = components.filter((c) => c.type === "net-label");
  if (netLabelComps.length === 0) {
    return {
      graphWires: wires,
      netDriverByGroup: new Map(),
      compToNetGroup: new Map(),
      wireToNetGroup: new Map(),
    };
  }

  const compToNetGroup = new Map<string, string>();
  for (const c of netLabelComps) {
    const grp = (c.props?.netName || "NET1").trim().toUpperCase();
    if (grp) compToNetGroup.set(c.id, grp);
  }

  const drivers = new Map<string, { compId: string; pinName: string; origWireIds: string[] }>();
  const receivers = new Map<string, Array<{ toComp: string; toPin: string; origWireId: string }>>();
  const wireToNetGroup = new Map<string, string>();
  const graphWires: Wire[] = [];

  for (const wire of wires) {
    const fromGrp = compToNetGroup.get(wire.fromComp);
    const toGrp = compToNetGroup.get(wire.toComp);
    if (!fromGrp && !toGrp) {
      graphWires.push(wire);
      continue;
    }
    if (toGrp && !fromGrp) {
      wireToNetGroup.set(wire.id, toGrp);
      if (!drivers.has(toGrp)) {
        drivers.set(toGrp, { compId: wire.fromComp, pinName: wire.fromPin, origWireIds: [wire.id] });
      } else {
        drivers.get(toGrp)!.origWireIds.push(wire.id);
      }
    } else if (fromGrp && !toGrp) {
      wireToNetGroup.set(wire.id, fromGrp);
      if (!receivers.has(fromGrp)) receivers.set(fromGrp, []);
      receivers.get(fromGrp)!.push({ toComp: wire.toComp, toPin: wire.toPin, origWireId: wire.id });
    } else if (fromGrp && toGrp) {
      wireToNetGroup.set(wire.id, fromGrp);
    }
  }

  for (const [grp, drv] of drivers.entries()) {
    for (const rec of receivers.get(grp) ?? []) {
      graphWires.push({
        id: `__vnet_${rec.origWireId}`,
        fromComp: drv.compId,
        fromPin: drv.pinName,
        toComp: rec.toComp,
        toPin: rec.toPin,
      });
    }
  }

  return { graphWires, netDriverByGroup: drivers, compToNetGroup, wireToNetGroup };
}

export function createsLoop(
  wires: Wire[],
  fromComp: string,
  toComp: string,
  components?: CircuitComponent[]
): boolean {
  if (fromComp === toComp) return true;
  const effectiveWires = components ? resolveLogicNetLabels(components, wires).graphWires : wires;
  const seqIds = components
    ? new Set(components.filter((c) => SEQUENTIAL_TYPES.has(c.type)).map((c) => c.id))
    : new Set<string>();
  if (seqIds.has(toComp)) return false;

  const outgoing = new Map<string, string[]>();
  for (const wire of effectiveWires) {
    if (!outgoing.has(wire.fromComp)) outgoing.set(wire.fromComp, []);
    outgoing.get(wire.fromComp)!.push(wire.toComp);
  }
  const stack = [toComp];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (id === fromComp) return true;
    if (visited.has(id) || seqIds.has(id)) continue;
    visited.add(id);
    for (const next of outgoing.get(id) ?? []) stack.push(next);
  }
  return false;
}

function evalComponentPins(
  comp: CircuitComponent,
  inp: Record<string, LogicBit>
): Record<string, LogicBit> {
  switch (comp.type) {
    case "switch":
    case "clock":
      return { out: comp.props?.value ? 1 : 0 };
    case "high":
      return { out: 1 };
    case "low":
      return { out: 0 };
    case "lamp":
    case "probe":
      return { out: inp.in ?? inp.a ?? null };
    case "and3": {
      const vals: LogicBit[] = [inp.a ?? null, inp.b ?? null, inp.c ?? null];
      if (vals.includes(0)) return { out: 0 };
      if (vals.every((v) => v === 1)) return { out: 1 };
      return { out: null };
    }
    case "or3": {
      const vals: LogicBit[] = [inp.a ?? null, inp.b ?? null, inp.c ?? null];
      if (vals.includes(1)) return { out: 1 };
      if (vals.every((v) => v === 0)) return { out: 0 };
      return { out: null };
    }
    case "mux2": {
      const s = inp.sel ?? null;
      const d0 = inp.a ?? null;
      const d1 = inp.b ?? null;
      if (s === 0) return { out: d0 };
      if (s === 1) return { out: d1 };
      if (d0 !== null && d0 === d1) return { out: d0 };
      return { out: null };
    }
    case "half-adder-ic": {
      const a = inp.a ?? null;
      const b = inp.b ?? null;
      return {
        sum: gateValue("xor", a, b),
        cout: gateValue("and", a, b),
      };
    }
    case "hex-display": {
      const d3 = inp.d3 ?? null;
      const d2 = inp.d2 ?? null;
      const d1 = inp.d1 ?? null;
      const d0 = inp.d0 ?? null;
      if (d3 === null && d2 === null && d1 === null && d0 === null) {
        return { out: null };
      }
      const num = (d3 ? 8 : 0) + (d2 ? 4 : 0) + (d1 ? 2 : 0) + (d0 ? 1 : 0);
      return { out: num > 0 ? 1 : 0 };
    }
    case "sr-latch": {
      if (inp.s === 1 && inp.r === 1) return { q: 0, qn: 0 };
      const q: LogicBit = comp.props?.q ? 1 : 0;
      return { q, qn: q ? 0 : 1 };
    }
    case "dff":
    case "jkff": {
      const q: LogicBit = comp.props?.q ? 1 : 0;
      return { q, qn: q ? 0 : 1 };
    }
    case "counter4":
    case "shift-reg4": {
      const cnt = (comp.props?.count ?? 0) & 0xf;
      return {
        q3: ((cnt >> 3) & 1) as LogicBit,
        q2: ((cnt >> 2) & 1) as LogicBit,
        q1: ((cnt >> 1) & 1) as LogicBit,
        q0: (cnt & 1) as LogicBit,
      };
    }
    case "full-adder-ic": {
      const a = inp.a ?? null;
      const b = inp.b ?? null;
      const cin = inp.cin ?? null;
      if (a === null || b === null || cin === null) {
        return { sum: null, cout: null };
      }
      const s = a + b + cin;
      return {
        sum: (s & 1) as LogicBit,
        cout: (s >= 2 ? 1 : 0) as LogicBit,
      };
    }
    case "mux4": {
      const s1 = inp.s1 ?? null;
      const s0 = inp.s0 ?? null;
      if (s1 === null || s0 === null) return { out: null };
      const idx = (s1 ? 2 : 0) + (s0 ? 1 : 0);
      return { out: inp["d" + idx] ?? null };
    }
    case "bcd-decoder": {
      const d3 = inp.d3 ?? null;
      const d2 = inp.d2 ?? null;
      const d1 = inp.d1 ?? null;
      const d0 = inp.d0 ?? null;
      if (d3 === null && d2 === null && d1 === null && d0 === null) {
        return { a: null, b: null, c: null, d: null, e: null, f: null, g: null };
      }
      const num = (d3 ? 8 : 0) + (d2 ? 4 : 0) + (d1 ? 2 : 0) + (d0 ? 1 : 0);
      const BCD_MASK = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];
      const mask = num <= 9 ? BCD_MASK[num] : 0;
      const bit = (i: number) => ((mask >> i) & 1) as LogicBit;
      return {
        a: bit(0),
        b: bit(1),
        c: bit(2),
        d: bit(3),
        e: bit(4),
        f: bit(5),
        g: bit(6),
      };
    }
    case "decoder3to8": {
      const en = inp.en ?? 1;
      const out: Record<string, LogicBit> = {
        y0: 0,
        y1: 0,
        y2: 0,
        y3: 0,
        y4: 0,
        y5: 0,
        y6: 0,
        y7: 0,
      };
      if (en === 0) return out;
      const a2 = inp.a2 ?? null;
      const a1 = inp.a1 ?? null;
      const a0 = inp.a0 ?? null;
      if (a2 === null && a1 === null && a0 === null) {
        return { y0: null, y1: null, y2: null, y3: null, y4: null, y5: null, y6: null, y7: null };
      }
      const idx = (a2 ? 4 : 0) + (a1 ? 2 : 0) + (a0 ? 1 : 0);
      out["y" + idx] = 1;
      return out;
    }
    case "comparator4": {
      const aBits = [inp.a3 ?? null, inp.a2 ?? null, inp.a1 ?? null, inp.a0 ?? null];
      const bBits = [inp.b3 ?? null, inp.b2 ?? null, inp.b1 ?? null, inp.b0 ?? null];
      if (aBits.every((v) => v === null) || bBits.every((v) => v === null)) {
        return { gt: null, eq: null, lt: null };
      }
      const aVal = (aBits[0] ? 8 : 0) + (aBits[1] ? 4 : 0) + (aBits[2] ? 2 : 0) + (aBits[3] ? 1 : 0);
      const bVal = (bBits[0] ? 8 : 0) + (bBits[1] ? 4 : 0) + (bBits[2] ? 2 : 0) + (bBits[3] ? 1 : 0);
      return {
        gt: aVal > bVal ? 1 : 0,
        eq: aVal === bVal ? 1 : 0,
        lt: aVal < bVal ? 1 : 0,
      };
    }
    case "alu4": {
      const aBits = [inp.a3 ?? null, inp.a2 ?? null, inp.a1 ?? null, inp.a0 ?? null];
      const bBits = [inp.b3 ?? null, inp.b2 ?? null, inp.b1 ?? null, inp.b0 ?? null];
      if (aBits.every((v) => v === null) && bBits.every((v) => v === null)) {
        return { r3: null, r2: null, r1: null, r0: null, cout: null, zero: null };
      }
      const aVal = (aBits[0] ? 8 : 0) + (aBits[1] ? 4 : 0) + (aBits[2] ? 2 : 0) + (aBits[3] ? 1 : 0);
      const bVal = (bBits[0] ? 8 : 0) + (bBits[1] ? 4 : 0) + (bBits[2] ? 2 : 0) + (bBits[3] ? 1 : 0);
      const op = (inp.op1 ? 2 : 0) + (inp.op0 ? 1 : 0);
      let res = 0;
      let cout: LogicBit = 0;
      if (op === 0) {
        const s = aVal + bVal;
        res = s & 0xf;
        cout = s > 15 ? 1 : 0;
      } else if (op === 1) {
        const d = aVal - bVal;
        res = d & 0xf;
        cout = aVal >= bVal ? 1 : 0;
      } else if (op === 2) {
        res = aVal & bVal;
        cout = 0;
      } else {
        res = aVal ^ bVal;
        cout = 0;
      }
      return {
        r3: ((res >> 3) & 1) as LogicBit,
        r2: ((res >> 2) & 1) as LogicBit,
        r1: ((res >> 1) & 1) as LogicBit,
        r0: (res & 1) as LogicBit,
        cout,
        zero: res === 0 ? 1 : 0,
      };
    }
    case "led-bar": {
      const bits = [
        inp.d7 ?? null,
        inp.d6 ?? null,
        inp.d5 ?? null,
        inp.d4 ?? null,
        inp.d3 ?? null,
        inp.d2 ?? null,
        inp.d1 ?? null,
        inp.d0 ?? null,
      ];
      if (bits.every((v) => v === null)) return { out: null };
      return { out: bits.some((v) => v === 1) ? 1 : 0 };
    }
    case "net-label":
    case "note":
      return {};
    default:
      return { out: gateValue(comp.type, inp.a ?? null, inp.b ?? null) };
  }
}

export function simulateLogic(
  rawComponents: CircuitComponent[],
  rawWires: Wire[]
): LogicSolution {
  const expanded = expandSubcircuits("logic", rawComponents, rawWires);
  const netRes = resolveLogicNetLabels(expanded.components, expanded.wires);
  const components = expanded.components.filter((c) => c.type !== "note");
  const wires = netRes.graphWires;

  const compMap = new Map(components.map((c) => [c.id, c]));
  const inDegree = new Map(components.map((c) => [c.id, 0]));
  const outgoing = new Map<string, Wire[]>(components.map((c) => [c.id, []]));
  const pinValues = new Map<string, LogicBit>();
  const compInputs = new Map<string, Record<string, LogicBit>>(
    components.map((c) => [c.id, {}])
  );
  const compOutputs = new Map<string, Record<string, LogicBit>>(
    components.map((c) => [c.id, {}])
  );

  for (const wire of wires) {
    if (!compMap.has(wire.fromComp) || !compMap.has(wire.toComp)) continue;
    outgoing.get(wire.fromComp)!.push(wire);
    const targetComp = compMap.get(wire.toComp)!;
    if (!SEQUENTIAL_TYPES.has(targetComp.type)) {
      inDegree.set(wire.toComp, (inDegree.get(wire.toComp) ?? 0) + 1);
    }
  }

  const ready: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) ready.push(id);
  }

  const compValues = new Map<string, LogicBit>(components.map((c) => [c.id, null]));
  const processed = new Set<string>();

  while (ready.length > 0) {
    const id = ready.shift()!;
    processed.add(id);
    const comp = compMap.get(id)!;
    const inputs = compInputs.get(id)!;
    const outs = evalComponentPins(comp, inputs);
    compOutputs.set(id, outs);
    for (const [pin, bit] of Object.entries(outs)) {
      pinValues.set(id + ":" + pin, bit);
    }
    compValues.set(id, outs.out ?? outs.sum ?? outs.q ?? outs.q0 ?? outs.r0 ?? outs.eq ?? outs.y0 ?? null);

    for (const wire of outgoing.get(id)!) {
      const val = outs[wire.fromPin] ?? null;
      const targetInputs = compInputs.get(wire.toComp)!;
      targetInputs[wire.toPin] = val;
      pinValues.set(wire.toComp + ":" + wire.toPin, val);

      const targetComp = compMap.get(wire.toComp);
      if (targetComp && !SEQUENTIAL_TYPES.has(targetComp.type)) {
        const nextDeg = (inDegree.get(wire.toComp) ?? 0) - 1;
        inDegree.set(wire.toComp, nextDeg);
        if (nextDeg === 0) ready.push(wire.toComp);
      }
    }
  }

  // Fallback untuk rangkaian berumpan-balik: evaluasi maksimal 8 putaran agar stabil.
  if (processed.size < components.length) {
    for (let pass = 0; pass < 8; pass++) {
      for (const comp of components) {
        if (processed.has(comp.id)) continue;
        const inputs = compInputs.get(comp.id)!;
        const outs = evalComponentPins(comp, inputs);
        compOutputs.set(comp.id, outs);
        for (const [pin, bit] of Object.entries(outs)) {
          pinValues.set(comp.id + ":" + pin, bit);
        }
        compValues.set(comp.id, outs.out ?? outs.sum ?? outs.r0 ?? outs.eq ?? null);
        for (const wire of outgoing.get(comp.id)!) {
          const val = outs[wire.fromPin] ?? null;
          const targetInputs = compInputs.get(wire.toComp)!;
          targetInputs[wire.toPin] = val;
          pinValues.set(wire.toComp + ":" + wire.toPin, val);
        }
      }
    }
  }

  // Terapkan nilai sinyal ke Net Label
  const netGroupValues = new Map<string, LogicBit>();
  for (const [grp, drv] of netRes.netDriverByGroup.entries()) {
    const outs = compOutputs.get(drv.compId);
    const val = outs ? outs[drv.pinName] ?? null : null;
    netGroupValues.set(grp, val);
  }
  for (const [compId, grp] of netRes.compToNetGroup.entries()) {
    const val = netGroupValues.get(grp) ?? null;
    compValues.set(compId, val);
    pinValues.set(compId + ":net", val);
  }

  // Petakan hasil pin dan nilai kembali ke komponen Custom IC (subcircuit)
  for (const [subId, entry] of expanded.subcircuitMap.entries()) {
    let firstOutBit: LogicBit = null;
    for (const pm of entry.def.pinMap) {
      const iKey = entry.pinToInternalKey.get(pm.name);
      const val = iKey ? pinValues.get(iKey) ?? null : null;
      pinValues.set(subId + ":" + pm.name, val);
      if (pm.dir === "out" && firstOutBit === null && val !== null) {
        firstOutBit = val;
      }
    }
    compValues.set(subId, firstOutBit);
  }

  const wireValues = new Map<string, LogicBit>();
  for (const wire of expanded.wires) {
    const grp = netRes.wireToNetGroup.get(wire.id);
    if (grp !== undefined) {
      wireValues.set(wire.id, netGroupValues.get(grp) ?? null);
    } else {
      const outs = compOutputs.get(wire.fromComp);
      wireValues.set(wire.id, outs ? outs[wire.fromPin] ?? null : null);
    }
  }
  for (const wire of rawWires) {
    if (wireValues.has(wire.id)) continue;
    const origComp = rawComponents.find((c) => c.id === wire.fromComp);
    if (origComp?.type === "subcircuit") {
      wireValues.set(wire.id, pinValues.get(`${wire.fromComp}:${wire.fromPin}`) ?? null);
    }
  }

  const inputs: LogicIOItem[] = [];
  const outputs: LogicIOItem[] = [];
  for (const comp of rawComponents) {
    const val = compValues.get(comp.id) ?? null;
    if (
      comp.type === "switch" ||
      comp.type === "clock" ||
      comp.type === "high" ||
      comp.type === "low"
    ) {
      inputs.push({ id: comp.id, label: comp.label || comp.type, type: comp.type, value: val });
    } else if (comp.type === "lamp" || comp.type === "probe") {
      outputs.push({ id: comp.id, label: comp.label || comp.type, type: comp.type, value: val });
    } else if (comp.type === "hex-display") {
      const inp = compInputs.get(comp.id) || {};
      const d3 = inp.d3 ?? null;
      const d2 = inp.d2 ?? null;
      const d1 = inp.d1 ?? null;
      const d0 = inp.d0 ?? null;
      let displayText = "—";
      if (d3 !== null || d2 !== null || d1 !== null || d0 !== null) {
        const num = (d3 ? 8 : 0) + (d2 ? 4 : 0) + (d1 ? 2 : 0) + (d0 ? 1 : 0);
        displayText = `0x${num.toString(16).toUpperCase()} (${num})`;
      }
      outputs.push({
        id: comp.id,
        label: comp.label || comp.type,
        type: comp.type,
        value: val,
        displayText,
      });
    } else if (comp.type === "led-bar") {
      const inp = compInputs.get(comp.id) || {};
      const bits = [inp.d7, inp.d6, inp.d5, inp.d4, inp.d3, inp.d2, inp.d1, inp.d0];
      let displayText = "—";
      if (bits.some((v) => v !== null && v !== undefined)) {
        const binStr = bits.map((b) => (b === 1 ? "1" : "0")).join("");
        const num = parseInt(binStr, 2);
        displayText = `${binStr} (0x${num.toString(16).toUpperCase().padStart(2, "0")})`;
      }
      outputs.push({
        id: comp.id,
        label: comp.label || comp.type,
        type: comp.type,
        value: val,
        displayText,
      });
    }
  }

  return { compValues, wireValues, pinValues, inputs, outputs };
}

export function stepSequentialComponents(
  components: CircuitComponent[],
  wires: Wire[]
): { components: CircuitComponent[]; changed: boolean } {
  const hasSeq = components.some((c) => SEQUENTIAL_TYPES.has(c.type));
  if (!hasSeq) return { components, changed: false };

  const sol = simulateLogic(components, wires);
  let changed = false;
  const nextComponents = components.map((comp) => {
    if (comp.type === "sr-latch") {
      const s = sol.pinValues.get(comp.id + ":s");
      const r = sol.pinValues.get(comp.id + ":r");
      const prevQ: 0 | 1 = comp.props?.q ? 1 : 0;
      let nextQ: 0 | 1 = prevQ;
      if (s === 1 && r === 0) nextQ = 1;
      else if (s === 0 && r === 1) nextQ = 0;
      if (nextQ !== prevQ) {
        changed = true;
        return { ...comp, props: { ...comp.props, q: nextQ } };
      }
      return comp;
    }
    if (comp.type === "dff") {
      const clk: 0 | 1 = sol.pinValues.get(comp.id + ":clk") === 1 ? 1 : 0;
      const prevClk: 0 | 1 = comp.props?.prevClk ? 1 : 0;
      const d: 0 | 1 = sol.pinValues.get(comp.id + ":d") === 1 ? 1 : 0;
      const prevQ: 0 | 1 = comp.props?.q ? 1 : 0;
      const nextQ: 0 | 1 = prevClk === 0 && clk === 1 ? d : prevQ;
      if (nextQ !== prevQ || clk !== prevClk) {
        changed = true;
        return { ...comp, props: { ...comp.props, q: nextQ, prevClk: clk } };
      }
      return comp;
    }
    if (comp.type === "jkff") {
      const clk: 0 | 1 = sol.pinValues.get(comp.id + ":clk") === 1 ? 1 : 0;
      const prevClk: 0 | 1 = comp.props?.prevClk ? 1 : 0;
      const j: 0 | 1 = sol.pinValues.get(comp.id + ":j") === 1 ? 1 : 0;
      const k: 0 | 1 = sol.pinValues.get(comp.id + ":k") === 1 ? 1 : 0;
      const prevQ: 0 | 1 = comp.props?.q ? 1 : 0;
      let nextQ: 0 | 1 = prevQ;
      if (prevClk === 0 && clk === 1) {
        if (j === 1 && k === 0) nextQ = 1;
        else if (j === 0 && k === 1) nextQ = 0;
        else if (j === 1 && k === 1) nextQ = prevQ ? 0 : 1;
      }
      if (nextQ !== prevQ || clk !== prevClk) {
        changed = true;
        return { ...comp, props: { ...comp.props, q: nextQ, prevClk: clk } };
      }
      return comp;
    }
    if (comp.type === "counter4") {
      const rst = sol.pinValues.get(comp.id + ":rst") === 1;
      const clk: 0 | 1 = sol.pinValues.get(comp.id + ":clk") === 1 ? 1 : 0;
      const prevClk: 0 | 1 = comp.props?.prevClk ? 1 : 0;
      const prevCnt = (comp.props?.count ?? 0) & 0xf;
      let nextCnt = prevCnt;
      if (rst) {
        nextCnt = 0;
      } else if (prevClk === 0 && clk === 1) {
        nextCnt = (prevCnt + 1) & 0xf;
      }
      if (nextCnt !== prevCnt || clk !== prevClk) {
        changed = true;
        return { ...comp, props: { ...comp.props, count: nextCnt, prevClk: clk } };
      }
      return comp;
    }
    if (comp.type === "shift-reg4") {
      const rst = sol.pinValues.get(comp.id + ":rst") === 1;
      const clk: 0 | 1 = sol.pinValues.get(comp.id + ":clk") === 1 ? 1 : 0;
      const prevClk: 0 | 1 = comp.props?.prevClk ? 1 : 0;
      const din = sol.pinValues.get(comp.id + ":din") === 1 ? 1 : 0;
      const prevCnt = (comp.props?.count ?? 0) & 0xf;
      let nextCnt = prevCnt;
      if (rst) {
        nextCnt = 0;
      } else if (prevClk === 0 && clk === 1) {
        nextCnt = ((prevCnt << 1) | din) & 0xf;
      }
      if (nextCnt !== prevCnt || clk !== prevClk) {
        changed = true;
        return { ...comp, props: { ...comp.props, count: nextCnt, prevClk: clk } };
      }
      return comp;
    }
    return comp;
  });

  return { components: changed ? nextComponents : components, changed };
}

export interface TruthTableColumn {
  id: string;
  label: string;
}

export interface TruthTableRow {
  inputs: Array<0 | 1>;
  outputs: string[];
  matchesCurrent: boolean;
}

export interface TruthTableResult {
  inputCols: TruthTableColumn[];
  outputCols: TruthTableColumn[];
  rows: TruthTableRow[];
  truncated: boolean;
  hasSequential: boolean;
}

export function generateTruthTable(
  components: CircuitComponent[],
  wires: Wire[]
): TruthTableResult {
  const hasSequential = components.some((c) => SEQUENTIAL_TYPES.has(c.type));
  const switches = components
    .filter((c) => c.type === "switch")
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const clocks = components
    .filter((c) => c.type === "clock")
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const allInputs = switches.length > 0 ? switches : clocks;
  const truncated = allInputs.length > 6;
  const usedInputs = allInputs.slice(0, 6);

  const outputs = components
    .filter((c) => c.type === "lamp" || c.type === "probe" || c.type === "hex-display")
    .sort((a, b) => a.y - b.y || a.x - b.x);

  const inputCols = usedInputs.map((c) => ({ id: c.id, label: c.label || c.type }));
  const outputCols = outputs.map((c) => ({ id: c.id, label: c.label || c.type }));

  if (usedInputs.length === 0 || outputs.length === 0) {
    return { inputCols, outputCols, rows: [], truncated, hasSequential };
  }

  const inputIndexById = new Map(usedInputs.map((c, idx) => [c.id, idx]));
  const totalRows = 1 << usedInputs.length;
  const rows: TruthTableRow[] = [];

  for (let mask = 0; mask < totalRows; mask++) {
    const combo: Array<0 | 1> = usedInputs.map((_, idx) => {
      const bitPos = usedInputs.length - 1 - idx;
      return ((mask >> bitPos) & 1) as 0 | 1;
    });
    const matchesCurrent = usedInputs.every(
      (c, idx) => (c.props?.value ? 1 : 0) === combo[idx]
    );
    const cloned = components.map((c) => {
      const idx = inputIndexById.get(c.id);
      if (idx === undefined) return c;
      return { ...c, props: { ...c.props, value: combo[idx] } };
    });
    const sim = simulateLogic(cloned, wires);
    const outCells = outputs.map((o) => {
      const item = sim.outputs.find((x) => x.id === o.id);
      if (item?.displayText) return item.displayText;
      if (item?.value === 1) return "1";
      if (item?.value === 0) return "0";
      return "—";
    });
    rows.push({ inputs: combo, outputs: outCells, matchesCurrent });
  }

  return { inputCols, outputCols, rows, truncated, hasSequential };
}

export interface KMapCell {
  rowIndex: number;
  inputs: Array<0 | 1>;
  value: "0" | "1" | "—";
  matchesCurrent: boolean;
}

export interface KMapGrid {
  rowVarLabel: string;
  colVarLabel: string;
  rowHeaders: string[];
  colHeaders: string[];
  cells: KMapCell[][];
}

export interface BooleanOutputAnalysis {
  outputId: string;
  outputLabel: string;
  expression: string;
  kmap: KMapGrid | null;
}

export interface BooleanAnalysisResult {
  inputCols: TruthTableColumn[];
  outputs: BooleanOutputAnalysis[];
  tooManyVars: boolean;
}

interface Implicant {
  value: number;
  mask: number;
  covered: Set<number>;
}

function minimizeSop(
  numVars: number,
  inputLabels: string[],
  minterms: number[],
  dontCares: number[]
): string {
  const total = 1 << numVars;
  if (minterms.length === 0) return "0";
  if (minterms.length + dontCares.length === total) return "1";

  let current: Implicant[] = [...minterms, ...dontCares].map((m) => ({
    value: m,
    mask: 0,
    covered: new Set([m]),
  }));
  const primes: Implicant[] = [];

  while (current.length > 0) {
    const used = new Set<number>();
    const nextMap = new Map<string, Implicant>();

    for (let i = 0; i < current.length; i++) {
      for (let j = i + 1; j < current.length; j++) {
        const a = current[i];
        const b = current[j];
        if (a.mask !== b.mask) continue;
        const diff = a.value ^ b.value;
        if (diff !== 0 && (diff & (diff - 1)) === 0) {
          used.add(i);
          used.add(j);
          const nextMask = a.mask | diff;
          const nextVal = a.value & ~diff;
          const key = `${nextVal & ~nextMask}:${nextMask}`;
          if (!nextMap.has(key)) {
            nextMap.set(key, {
              value: nextVal,
              mask: nextMask,
              covered: new Set([...a.covered, ...b.covered]),
            });
          }
        }
      }
    }

    for (let i = 0; i < current.length; i++) {
      if (!used.has(i)) primes.push(current[i]);
    }
    current = [...nextMap.values()];
  }

  // Filter minterms only (exclude don't-cares from cover requirements)
  const mintermSet = new Set(minterms);
  const remaining = new Set(minterms);
  const chosen: Implicant[] = [];

  // Essential prime implicants
  for (const m of minterms) {
    const holders = primes.filter((p) => p.covered.has(m));
    if (holders.length === 1 && remaining.has(m)) {
      const pi = holders[0];
      if (!chosen.includes(pi)) {
        chosen.push(pi);
        for (const cm of pi.covered) {
          if (mintermSet.has(cm)) remaining.delete(cm);
        }
      }
    }
  }

  // Greedy cover for remaining minterms
  while (remaining.size > 0) {
    let best: Implicant | null = null;
    let bestCount = -1;
    for (const pi of primes) {
      let cnt = 0;
      for (const m of remaining) {
        if (pi.covered.has(m)) cnt++;
      }
      if (cnt > bestCount) {
        bestCount = cnt;
        best = pi;
      }
    }
    if (!best || bestCount <= 0) break;
    chosen.push(best);
    for (const cm of best.covered) remaining.delete(cm);
  }

  if (chosen.length === 0) return "0";

  return chosen
    .map((pi) => {
      const lits: string[] = [];
      for (let idx = 0; idx < numVars; idx++) {
        const bit = 1 << (numVars - 1 - idx);
        if ((pi.mask & bit) !== 0) continue;
        const lbl = inputLabels[idx];
        lits.push((pi.value & bit) !== 0 ? lbl : `${lbl}'`);
      }
      return lits.length > 0 ? lits.join("·") : "1";
    })
    .join(" + ");
}

const GRAY_1 = [0, 1];
const GRAY_2 = [0, 1, 3, 2];

function buildKMapGrid(
  numVars: number,
  inputLabels: string[],
  rows: TruthTableRow[],
  outIdx: number
): KMapGrid | null {
  if (numVars < 2 || numVars > 4) return null;

  const rowBits = numVars <= 3 ? 1 : 2;
  const colBits = numVars - rowBits;
  const rowCodes = rowBits === 1 ? GRAY_1 : GRAY_2;
  const colCodes = colBits === 1 ? GRAY_1 : GRAY_2;

  const rowVarLabel = inputLabels.slice(0, rowBits).join("");
  const colVarLabel = inputLabels.slice(rowBits).join("");
  const rowHeaders = rowCodes.map((c) => c.toString(2).padStart(rowBits, "0"));
  const colHeaders = colCodes.map((c) => c.toString(2).padStart(colBits, "0"));

  const cells: KMapCell[][] = rowCodes.map((rc) =>
    colCodes.map((cc) => {
      const rowIndex = (rc << colBits) | cc;
      const tr = rows[rowIndex];
      const rawVal = tr?.outputs[outIdx] ?? "—";
      const val: "0" | "1" | "—" = rawVal === "1" ? "1" : rawVal === "0" ? "0" : "—";
      return {
        rowIndex,
        inputs: tr?.inputs ?? [],
        value: val,
        matchesCurrent: Boolean(tr?.matchesCurrent),
      };
    })
  );

  return { rowVarLabel, colVarLabel, rowHeaders, colHeaders, cells };
}

export function analyzeBooleanOutputs(
  components: CircuitComponent[],
  wires: Wire[]
): BooleanAnalysisResult {
  const tt = generateTruthTable(components, wires);
  const n = tt.inputCols.length;
  if (n === 0 || n > 4 || tt.truncated) {
    return {
      inputCols: tt.inputCols,
      outputs: [],
      tooManyVars: n > 4 || tt.truncated,
    };
  }

  const inputLabels = tt.inputCols.map((c) => c.label.replace(/\s+/g, "_"));
  const outComps = components
    .filter((c) => c.type === "lamp" || c.type === "probe" || c.type === "hex-display")
    .sort((a, b) => a.y - b.y || a.x - b.x);

  const outputs: BooleanOutputAnalysis[] = [];
  tt.outputCols.forEach((col, outIdx) => {
    if (outComps[outIdx]?.type === "hex-display") return;
    const minterms: number[] = [];
    const dontCares: number[] = [];
    tt.rows.forEach((row, rIdx) => {
      const v = row.outputs[outIdx];
      if (v === "1") minterms.push(rIdx);
      else if (v !== "0") dontCares.push(rIdx);
    });
    const expression = minimizeSop(n, inputLabels, minterms, dontCares);
    const kmap = buildKMapGrid(n, inputLabels, tt.rows, outIdx);
    outputs.push({
      outputId: col.id,
      outputLabel: col.label,
      expression,
      kmap,
    });
  });

  return { inputCols: tt.inputCols, outputs, tooManyVars: false };
}
