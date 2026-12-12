import type {
  CircuitComponent,
  CircuitMode,
  PinDef,
  SubcircuitDef,
  SubcircuitPinMap,
  Wire,
} from "../types/circuit";
import { getCompPins, snapToGrid } from "./symbols";

export const WIRE_COLORS = [
  { id: "default", label: "Bawaan", hex: "" },
  { id: "red", label: "Merah (VCC)", hex: "#ef4444" },
  { id: "dark", label: "Abu/Hitam (GND)", hex: "#64748b" },
  { id: "blue", label: "Biru (Sinyal)", hex: "#38bdf8" },
  { id: "green", label: "Hijau (Data)", hex: "#34d399" },
  { id: "yellow", label: "Kuning (Kontrol)", hex: "#facc15" },
] as const;

const STORAGE_KEY = "elecircuits_subcircuits_v1";
const LEGACY_STORAGE_KEY = "techtools_subcircuits_v1";

export interface ExpandedSubcircuitEntry {
  def: SubcircuitDef;
  pinToInternalKey: Map<string, string>;
  internalCompIds: string[];
}

export interface ExpandedCircuit {
  components: CircuitComponent[];
  wires: Wire[];
  subcircuitMap: Map<string, ExpandedSubcircuitEntry>;
}

export function expandSubcircuits(
  mode: CircuitMode,
  components: CircuitComponent[],
  wires: Wire[],
  depth = 0
): ExpandedCircuit {
  const hasSub = components.some((c) => c.type === "subcircuit" && c.props?.subcircuit);
  if (!hasSub || depth >= 3) {
    return { components, wires, subcircuitMap: new Map() };
  }

  const subcircuitMap = new Map<string, ExpandedSubcircuitEntry>();
  const flatComps: CircuitComponent[] = [];
  const pinRewrite = new Map<string, { compId: string; pinName: string }>();

  for (const comp of components) {
    if (comp.type === "subcircuit" && comp.props?.subcircuit) {
      const def = comp.props.subcircuit;
      const expandedInner = expandSubcircuits(mode, def.components, def.wires, depth + 1);
      const idMap = new Map<string, string>();
      const internalCompIds: string[] = [];

      for (const ic of expandedInner.components) {
        const mappedId = `${comp.id}__${ic.id}`;
        idMap.set(ic.id, mappedId);
        internalCompIds.push(mappedId);
        flatComps.push({
          ...ic,
          id: mappedId,
          props: { ...ic.props },
        });
      }

      const pinToInternalKey = new Map<string, string>();
      for (const pm of def.pinMap) {
        const mappedCompId = idMap.get(pm.internalCompId) || `${comp.id}__${pm.internalCompId}`;
        pinToInternalKey.set(pm.name, `${mappedCompId}:${pm.internalPinName}`);
        pinRewrite.set(`${comp.id}:${pm.name}`, {
          compId: mappedCompId,
          pinName: pm.internalPinName,
        });
      }

      subcircuitMap.set(comp.id, {
        def,
        pinToInternalKey,
        internalCompIds,
      });

      for (const iw of expandedInner.wires) {
        const fc = idMap.get(iw.fromComp) || `${comp.id}__${iw.fromComp}`;
        const tc = idMap.get(iw.toComp) || `${comp.id}__${iw.toComp}`;
        wires = wires.concat({
          ...iw,
          id: `${comp.id}__${iw.id}`,
          fromComp: fc,
          toComp: tc,
        });
      }
    } else {
      flatComps.push(comp);
    }
  }

  const rewrittenWires = wires.map((w) => {
    const fKey = `${w.fromComp}:${w.fromPin}`;
    const tKey = `${w.toComp}:${w.toPin}`;
    const rf = pinRewrite.get(fKey);
    const rt = pinRewrite.get(tKey);
    if (!rf && !rt) return w;
    return {
      ...w,
      fromComp: rf ? rf.compId : w.fromComp,
      fromPin: rf ? rf.pinName : w.fromPin,
      toComp: rt ? rt.compId : w.toComp,
      toPin: rt ? rt.pinName : w.toPin,
    };
  });

  return {
    components: flatComps,
    wires: rewrittenWires,
    subcircuitMap,
  };
}

function layoutPins(
  entries: Array<{
    name: string;
    label: string;
    dir: "in" | "out" | "bi";
    side: "left" | "right";
    internalCompId: string;
    internalPinName: string;
  }>
): { pins: PinDef[]; pinMap: SubcircuitPinMap[] } {
  const left = entries.filter((e) => e.side === "left");
  const right = entries.filter((e) => e.side === "right");
  const pins: PinDef[] = [];
  const pinMap: SubcircuitPinMap[] = [];

  const placeSide = (list: typeof entries, xPos: number) => {
    const startY = -Math.floor((list.length - 1) / 2) * 20;
    list.forEach((item, idx) => {
      const yPos = snapToGrid(startY + idx * 20);
      pins.push({
        name: item.name,
        label: item.label.slice(0, 6),
        x: xPos,
        y: yPos,
        dir: item.dir,
      });
      pinMap.push({
        name: item.name,
        label: item.label.slice(0, 6),
        dir: item.dir,
        internalCompId: item.internalCompId,
        internalPinName: item.internalPinName,
      });
    });
  };

  placeSide(left, -60);
  placeSide(right, 60);

  return { pins, pinMap };
}

export interface BuildSubcircuitResult {
  subcircuitDef: SubcircuitDef;
  instanceComp: CircuitComponent;
  nextComponents: CircuitComponent[];
  nextWires: Wire[];
}

export function buildSubcircuitFromSelection(
  mode: CircuitMode,
  name: string,
  selectedIds: string[],
  allComponents: CircuitComponent[],
  allWires: Wire[]
): BuildSubcircuitResult | null {
  const cleanName = (name || "IC Kustom").trim().slice(0, 28) || "IC Kustom";
  const selectedSet = new Set(selectedIds);
  const rawSelected = allComponents.filter((c) => selectedSet.has(c.id) && c.type !== "note");
  if (rawSelected.length < 2) return null;

  const usableSet = new Set(rawSelected.map((c) => c.id));
  const internalComps: CircuitComponent[] = rawSelected.map((c) => structuredClone(c));
  const internalWires: Wire[] = allWires
    .filter((w) => usableSet.has(w.fromComp) && usableSet.has(w.toComp))
    .map((w) => structuredClone(w));
  const boundaryWires = allWires.filter(
    (w) => usableSet.has(w.fromComp) !== usableSet.has(w.toComp)
  );
  const outsideWires = allWires.filter(
    (w) => !usableSet.has(w.fromComp) && !usableSet.has(w.toComp)
  );

  // Centroid for the replacement instance
  const avgX = snapToGrid(
    rawSelected.reduce((acc, c) => acc + c.x, 0) / Math.max(1, rawSelected.length)
  );
  const avgY = snapToGrid(
    rawSelected.reduce((acc, c) => acc + c.y, 0) / Math.max(1, rawSelected.length)
  );

  // Normalize internal component coordinates relative to centroid
  for (const ic of internalComps) {
    ic.x = snapToGrid(ic.x - avgX);
    ic.y = snapToGrid(ic.y - avgY);
  }

  const exposedEntries: Array<{
    name: string;
    label: string;
    dir: "in" | "out" | "bi";
    side: "left" | "right";
    internalCompId: string;
    internalPinName: string;
    rewireIds: string[];
  }> = [];
  const usedInternalKeys = new Set<string>();
  let pinSeq = 1;

  // 1) Boundary wires crossing selection always become external pins
  const boundaryGroups = new Map<
    string,
    { compId: string; pinName: string; isDestInLogic: boolean; wireIds: string[] }
  >();
  for (const bw of boundaryWires) {
    const insideIsFrom = usableSet.has(bw.fromComp);
    const compId = insideIsFrom ? bw.fromComp : bw.toComp;
    const pinName = insideIsFrom ? bw.fromPin : bw.toPin;
    const key = `${compId}:${pinName}`;
    if (!boundaryGroups.has(key)) {
      boundaryGroups.set(key, {
        compId,
        pinName,
        isDestInLogic: !insideIsFrom,
        wireIds: [],
      });
    }
    boundaryGroups.get(key)!.wireIds.push(bw.id);
  }

  for (const [key, grp] of boundaryGroups.entries()) {
    const ic = internalComps.find((c) => c.id === grp.compId);
    if (!ic) continue;
    const pinDef = getCompPins(ic).find((p) => p.name === grp.pinName);
    const dir: "in" | "out" | "bi" =
      mode === "logic" ? (pinDef?.dir || (grp.isDestInLogic ? "in" : "out")) : "bi";
    const side: "left" | "right" =
      mode === "logic"
        ? dir === "out"
          ? "right"
          : "left"
        : exposedEntries.length % 2 === 0
          ? "left"
          : "right";
    const pName = `p${pinSeq++}`;
    usedInternalKeys.add(key);
    exposedEntries.push({
      name: pName,
      label: pinDef?.label || ic.label || pName.toUpperCase(),
      dir,
      side,
      internalCompId: ic.id,
      internalPinName: grp.pinName,
      rewireIds: grp.wireIds,
    });
  }

  // 2) In Logic mode, convert internal switches/clocks/lamps/probes into pass-through buffer ports
  if (mode === "logic") {
    for (const ic of internalComps) {
      if (ic.type === "switch" || ic.type === "high" || ic.type === "low" || ic.type === "clock") {
        const origLabel = ic.label || ic.type.toUpperCase();
        ic.type = "buffer";
        ic.props = {};
        const pName = `in${pinSeq++}`;
        exposedEntries.push({
          name: pName,
          label: origLabel,
          dir: "in",
          side: "left",
          internalCompId: ic.id,
          internalPinName: "a",
          rewireIds: [],
        });
      } else if (ic.type === "lamp" || ic.type === "probe") {
        const origLabel = ic.label || ic.type.toUpperCase();
        ic.type = "buffer";
        ic.props = {};
        const pName = `out${pinSeq++}`;
        exposedEntries.push({
          name: pName,
          label: origLabel,
          dir: "out",
          side: "right",
          internalCompId: ic.id,
          internalPinName: "out",
          rewireIds: [],
        });
      }
    }

    // Expose unconnected gate inputs/outputs if needed (up to 8 total)
    const connectedInputs = new Set(internalWires.map((w) => `${w.toComp}:${w.toPin}`));
    const connectedOutputs = new Set(internalWires.map((w) => `${w.fromComp}:${w.fromPin}`));
    for (const ic of internalComps) {
      for (const pin of getCompPins(ic)) {
        if (exposedEntries.length >= 10) break;
        const k = `${ic.id}:${pin.name}`;
        if (usedInternalKeys.has(k)) continue;
        if (pin.dir === "in" && !connectedInputs.has(k)) {
          usedInternalKeys.add(k);
          const pName = `in${pinSeq++}`;
          exposedEntries.push({
            name: pName,
            label: `${ic.label || ""}${pin.label}`.slice(0, 5) || pName,
            dir: "in",
            side: "left",
            internalCompId: ic.id,
            internalPinName: pin.name,
            rewireIds: [],
          });
        } else if (pin.dir === "out" && !connectedOutputs.has(k)) {
          usedInternalKeys.add(k);
          const pName = `out${pinSeq++}`;
          exposedEntries.push({
            name: pName,
            label: `${ic.label || ""}${pin.label}`.slice(0, 5) || pName,
            dir: "out",
            side: "right",
            internalCompId: ic.id,
            internalPinName: pin.name,
            rewireIds: [],
          });
        }
      }
    }
  } else if (exposedEntries.length < 2) {
    // Electronic mode fallback: expose internal net-label or unconnected pins
    const connected = new Set<string>();
    for (const w of internalWires) {
      connected.add(`${w.fromComp}:${w.fromPin}`);
      connected.add(`${w.toComp}:${w.toPin}`);
    }
    for (const ic of internalComps) {
      for (const pin of getCompPins(ic)) {
        if (exposedEntries.length >= 8) break;
        const k = `${ic.id}:${pin.name}`;
        if (usedInternalKeys.has(k)) continue;
        if (ic.type === "net-label" || !connected.has(k)) {
          usedInternalKeys.add(k);
          const pName = `p${pinSeq++}`;
          exposedEntries.push({
            name: pName,
            label:
              ic.type === "net-label"
                ? (ic.props.netName || "NET").slice(0, 5)
                : `${ic.label || ""}${pin.label}`.slice(0, 5) || pName,
            dir: "bi",
            side: exposedEntries.length % 2 === 0 ? "left" : "right",
            internalCompId: ic.id,
            internalPinName: pin.name,
            rewireIds: [],
          });
        }
      }
    }
  }

  if (exposedEntries.length === 0) return null;

  const { pins, pinMap } = layoutPins(exposedEntries);
  const subId = "ic_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 5);
  const subcircuitDef: SubcircuitDef = {
    id: subId,
    name: cleanName,
    mode,
    pins,
    pinMap,
    components: internalComps,
    wires: internalWires,
  };

  const instanceId = "c_ic_" + Date.now().toString(36).slice(-5);
  const instanceComp: CircuitComponent = {
    id: instanceId,
    mode,
    type: "subcircuit",
    label: cleanName.slice(0, 14),
    x: avgX,
    y: avgY,
    rotation: 0,
    props: {
      subcircuit: structuredClone(subcircuitDef),
    },
  };

  // Rewire boundary wires to point to the new subcircuit instance pin
  const wireIdToExtPin = new Map<string, string>();
  for (const ex of exposedEntries) {
    for (const wid of ex.rewireIds) {
      wireIdToExtPin.set(wid, ex.name);
    }
  }

  const rewiredBoundary: Wire[] = boundaryWires.map((bw) => {
    const extPin = wireIdToExtPin.get(bw.id) || pins[0].name;
    if (usableSet.has(bw.fromComp)) {
      return { ...bw, fromComp: instanceId, fromPin: extPin };
    }
    return { ...bw, toComp: instanceId, toPin: extPin };
  });

  const nextComponents = [
    ...allComponents.filter((c) => !usableSet.has(c.id)),
    instanceComp,
  ];
  const nextWires = [...outsideWires, ...rewiredBoundary];

  return { subcircuitDef, instanceComp, nextComponents, nextWires };
}

export function unpackSubcircuit(
  comp: CircuitComponent,
  allComponents: CircuitComponent[],
  allWires: Wire[]
): { nextComponents: CircuitComponent[]; nextWires: Wire[] } | null {
  const def = comp.props?.subcircuit;
  if (comp.type !== "subcircuit" || !def) return null;

  const idMap = new Map<string, string>();
  const prefix = comp.id + "_u_";
  const unpackedComps: CircuitComponent[] = def.components.map((ic) => {
    const nid = prefix + ic.id;
    idMap.set(ic.id, nid);
    return {
      ...structuredClone(ic),
      id: nid,
      x: snapToGrid(comp.x + ic.x),
      y: snapToGrid(comp.y + ic.y),
    };
  });

  const unpackedWires: Wire[] = def.wires.map((iw) => ({
    ...structuredClone(iw),
    id: prefix + iw.id,
    fromComp: idMap.get(iw.fromComp) || prefix + iw.fromComp,
    toComp: idMap.get(iw.toComp) || prefix + iw.toComp,
  }));

  const pinLookup = new Map(def.pinMap.map((pm) => [pm.name, pm]));
  const rewiredOuter = allWires.map((w) => {
    let next = w;
    if (next.fromComp === comp.id) {
      const pm = pinLookup.get(next.fromPin);
      if (pm) {
        next = {
          ...next,
          fromComp: idMap.get(pm.internalCompId) || prefix + pm.internalCompId,
          fromPin: pm.internalPinName,
        };
      }
    }
    if (next.toComp === comp.id) {
      const pm = pinLookup.get(next.toPin);
      if (pm) {
        next = {
          ...next,
          toComp: idMap.get(pm.internalCompId) || prefix + pm.internalCompId,
          toPin: pm.internalPinName,
        };
      }
    }
    return next;
  });

  return {
    nextComponents: [...allComponents.filter((c) => c.id !== comp.id), ...unpackedComps],
    nextWires: [...rewiredOuter, ...unpackedWires],
  };
}

export function loadCustomICs(mode?: CircuitMode): SubcircuitDef[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is SubcircuitDef =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        (item.mode === "electronic" || item.mode === "logic") &&
        Array.isArray(item.pins) &&
        Array.isArray(item.pinMap) &&
        Array.isArray(item.components) &&
        Array.isArray(item.wires)
    );
    return mode ? valid.filter((v) => v.mode === mode) : valid;
  } catch {
    return [];
  }
}

export function saveCustomIC(def: SubcircuitDef): SubcircuitDef[] {
  const current = loadCustomICs();
  const next = [def, ...current.filter((item) => item.id !== def.id)].slice(0, 24);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function deleteCustomIC(id: string): SubcircuitDef[] {
  const next = loadCustomICs().filter((item) => item.id !== id);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors
  }
  return next;
}
