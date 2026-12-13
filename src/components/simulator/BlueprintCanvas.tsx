import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MutableRefObject,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  computeFlowMetrics,
  computeLdrResistance,
  computeThermistorResistance,
  formatSI,
} from "../../engine/electronicSolver";
import { getCompPins, getDef, getWorldPin, rotatePoint, routeOrthogonal } from "../../engine/symbols";
import type {
  CircuitComponent,
  CircuitMode,
  ElectronicSolution,
  LogicSolution,
  PendingPin,
  SelectionState,
  TheveninNortonResult,
  Wire,
} from "../../types/circuit";
import { SymbolGraphic } from "../symbols/SymbolGraphic";

interface BlueprintCanvasProps {
  svgRef: MutableRefObject<SVGSVGElement | null>;
  wireFlowRefs: MutableRefObject<Map<string, SVGPathElement>>;
  motorRotorRefs: MutableRefObject<Map<string, SVGGElement>>;
  activeMode: CircuitMode;
  components: CircuitComponent[];
  wires: Wire[];
  panX: number;
  panY: number;
  zoom: number;
  selection: SelectionState;
  multiSelection: string[];
  marqueeRect: { x: number; y: number; w: number; h: number } | null;
  showNodeVoltages: boolean;
  probeMode: boolean;
  probePins: PendingPin[];
  theveninResult: TheveninNortonResult | null;
  pendingPin: PendingPin | null;
  previewPoint: { x: number; y: number } | null;
  electronFlow: boolean;
  flowSpeed: number;
  elecEval: ElectronicSolution | null;
  logicEval: LogicSolution | null;
  warnings: string[];
  onPointerDown: (event: PointerEvent<SVGSVGElement>) => void;
  onPointerMove: (event: PointerEvent<SVGSVGElement>) => void;
  onPointerUp: (event: PointerEvent<SVGSVGElement>) => void;
  onWheelZoom: (clientX: number, clientY: number, deltaY: number) => void;
  onPinchZoom: (
    clientX: number,
    clientY: number,
    scaleRatio: number,
    panDx: number,
    panDy: number
  ) => void;
  onDropComponent: (
    payload: { kind: "builtin"; type: string } | { kind: "subcircuit"; id: string },
    clientX: number,
    clientY: number
  ) => void;
  onToggleProbeMode: () => void;
  onClearProbe: () => void;
  isPanning: boolean;
  children?: ReactNode;
}

function compValueText(activeMode: CircuitMode, comp: CircuitComponent): string {
  if (activeMode === "logic") {
    if (comp.type === "clock") return (comp.props.freq || 1) + " Hz";
    return "";
  }
  const p = comp.props || {};
  if (comp.type === "dc-source") return formatSI(p.voltage ?? 9, "V");
  if (comp.type === "ac-source") {
    const wf = p.waveform === "square" ? "Kotak" : p.waveform === "triangle" ? "Segitiga" : "Sinus";
    return `${formatSI(p.amplitude ?? 9, "V")} · ${p.freq ?? 1} Hz (${wf})`;
  }
  if (comp.type === "current-source") return formatSI(p.current ?? 0.02, "A");
  if (comp.type === "resistor" || comp.type === "lamp") return formatSI(p.resistance ?? 330, "Ω");
  if (comp.type === "capacitor") return formatSI(p.capacitance ?? 100e-6, "F");
  if (comp.type === "inductor") return formatSI(p.inductance ?? 0.1, "H");
  if (comp.type === "potentiometer") {
    return `${formatSI(p.resistance ?? 1000, "Ω")} (${p.wiper ?? 50}%)`;
  }
  if (comp.type === "zener") return `Vz ${formatSI(p.zenerVoltage ?? 5.1, "V")}`;
  if (comp.type === "npn") return `β=${p.beta ?? 100}`;
  if (comp.type === "nmos") return `Vth=${p.vth ?? 2} V`;
  if (comp.type === "opamp") return `Av=${p.gain ?? 1000}`;
  if (comp.type === "fuse") {
    return p.blown ? "PUTUS" : `Maks ${formatSI(p.maxCurrent ?? 0.5, "A")}`;
  }
  if (comp.type === "switch") return p.closed !== false ? "TUTUP" : "BUKA";
  if (comp.type === "push-button") return p.closed ? "TEKAN" : "LEPAS";
  if (comp.type === "relay") return `Vaktif ${formatSI(p.pullInVoltage ?? 4, "V")}`;
  if (comp.type === "buzzer") return `${p.freq ?? 880} Hz`;
  if (comp.type === "dc-motor") return `${formatSI(p.resistance ?? 12, "Ω")}`;
  if (comp.type === "ldr") return `${p.lightLevel ?? 50}% Lux · ${formatSI(computeLdrResistance(p.lightLevel), "Ω")}`;
  if (comp.type === "thermistor") {
    return `${p.temperature ?? 25}°C · ${formatSI(computeThermistorResistance(p.temperature, p.resistance), "Ω")}`;
  }
  if (comp.type === "regulator-7805") return `Out ${formatSI(p.vOut ?? 5, "V")}`;
  if (comp.type === "transformer") return `1 : ${p.turnsRatio ?? 0.5}`;
  if (comp.type === "timer-555") {
    return p.timerMode === "monostable" ? "Monostable" : `${p.freq ?? 2} Hz (${p.duty ?? 50}%)`;
  }
  if (comp.type === "net-label" || comp.type === "note") return "";
  return "";
}

function compLiveText(
  activeMode: CircuitMode,
  comp: CircuitComponent,
  elecEval: ElectronicSolution | null,
  logicEval: LogicSolution | null
): string {
  if (comp.type === "net-label" || comp.type === "note") return "";
  if (activeMode === "electronic") {
    const st = elecEval?.compStates.get(comp.id);
    if (!st) return "";
    if (comp.type === "capacitor") return formatSI(st.capVoltage || 0, "V");
    if (comp.type === "voltmeter") return formatSI(st.voltageDrop, "V");
    if (comp.type === "ammeter") return formatSI(st.current, "A");
    if (comp.type === "ac-source") return formatSI(st.voltageDrop, "V");
    if (comp.type === "opamp") return `${formatSI(st.voltageDrop, "V")} (${st.region || ""})`;
    if (
      comp.type === "npn" ||
      comp.type === "nmos" ||
      comp.type === "zener" ||
      comp.type === "relay" ||
      comp.type === "regulator-7805" ||
      comp.type === "timer-555"
    ) {
      return `${st.region || ""} · ${formatSI(st.voltageDrop, "V")}`;
    }
    if (comp.type === "dc-motor") return st.region || "Berhenti";
    if (comp.type === "transformer") return `Vs ${formatSI(st.voltageDrop, "V")}`;
    if (comp.type === "bridge-rectifier") return `Vdc ${formatSI(st.voltageDrop, "V")}`;
    if (comp.type === "buzzer") return st.energized ? `BUNYI (${formatSI(st.voltageDrop, "V")})` : "DIAM";
    if (comp.type === "potentiometer") return "W: " + formatSI(st.wiperVoltage || 0, "V");
    if (comp.type === "ground" || comp.type === "switch" || comp.type === "push-button") return "";
    if (comp.type === "fuse") return comp.props.blown || st.blown ? "PUTUS" : formatSI(Math.abs(st.current), "A");
    if (Math.abs(st.current) < 1e-6) return "0 A";
    return formatSI(Math.abs(st.current), "A");
  }
  if (comp.type === "half-adder-ic" || comp.type === "full-adder-ic") {
    const s = logicEval?.pinValues.get(comp.id + ":sum");
    const c = logicEval?.pinValues.get(comp.id + ":cout");
    return `S:${s ?? "—"} C:${c ?? "—"}`;
  }
  if (comp.type === "comparator4") {
    const gt = logicEval?.pinValues.get(comp.id + ":gt");
    const eq = logicEval?.pinValues.get(comp.id + ":eq");
    const lt = logicEval?.pinValues.get(comp.id + ":lt");
    if (gt === 1) return "A > B";
    if (eq === 1) return "A = B";
    if (lt === 1) return "A < B";
    return "—";
  }
  if (comp.type === "alu4") {
    const bits = [3, 2, 1, 0].map((i) => logicEval?.pinValues.get(comp.id + ":r" + i) ?? null);
    if (bits.every((b) => b === null)) return "—";
    const val = (bits[0] ? 8 : 0) + (bits[1] ? 4 : 0) + (bits[2] ? 2 : 0) + (bits[3] ? 1 : 0);
    return `R: 0x${val.toString(16).toUpperCase()} (${val})`;
  }
  if (comp.type === "led-bar") {
    const bits = [7, 6, 5, 4, 3, 2, 1, 0].map((i) => logicEval?.pinValues.get(comp.id + ":d" + i) ?? null);
    if (bits.every((b) => b === null)) return "BAR: —";
    const num = bits.reduce<number>((acc, b, i) => acc + (b === 1 ? 1 << (7 - i) : 0), 0);
    return `0x${num.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  if (comp.type === "sr-latch" || comp.type === "dff" || comp.type === "jkff") {
    const q = logicEval?.pinValues.get(comp.id + ":q");
    return `Q = ${q ?? "0"}`;
  }
  if (comp.type === "counter4" || comp.type === "shift-reg4") {
    const cnt = (comp.props.count ?? 0) & 0xf;
    return comp.type === "shift-reg4"
      ? `SR: ${cnt.toString(2).padStart(4, "0")}`
      : `CNT: 0x${cnt.toString(16).toUpperCase()} (${cnt})`;
  }
  if (comp.type === "hex-display") {
    const d3 = logicEval?.pinValues.get(comp.id + ":d3") ?? null;
    const d2 = logicEval?.pinValues.get(comp.id + ":d2") ?? null;
    const d1 = logicEval?.pinValues.get(comp.id + ":d1") ?? null;
    const d0 = logicEval?.pinValues.get(comp.id + ":d0") ?? null;
    if (d3 === null && d2 === null && d1 === null && d0 === null) return "HEX: —";
    const num = (d3 ? 8 : 0) + (d2 ? 4 : 0) + (d1 ? 2 : 0) + (d0 ? 1 : 0);
    return `HEX: ${num.toString(16).toUpperCase()} (${num})`;
  }
  const val = logicEval?.compValues.get(comp.id);
  if (comp.type === "lamp" || comp.type === "probe") {
    return val === 1 ? "HIGH (1)" : val === 0 ? "LOW (0)" : "—";
  }
  return "";
}

export function BlueprintCanvas({
  svgRef,
  wireFlowRefs,
  motorRotorRefs,
  activeMode,
  components,
  wires,
  panX,
  panY,
  zoom,
  selection,
  multiSelection,
  marqueeRect,
  showNodeVoltages,
  probeMode,
  probePins,
  theveninResult,
  pendingPin,
  previewPoint,
  electronFlow,
  flowSpeed,
  elecEval,
  logicEval,
  warnings,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onWheelZoom,
  onPinchZoom,
  onDropComponent,
  onToggleProbeMode,
  onClearProbe,
  isPanning,
  children,
}: BlueprintCanvasProps) {
  const [hoveredNet, setHoveredNet] = useState<string | null>(null);
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const lastPinchRef = useRef<{ dist: number; cx: number; cy: number } | null>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      onWheelZoom(event.clientX, event.clientY, event.deltaY);
    };
    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
  }, [svgRef, onWheelZoom]);

  const compMap = new Map(components.map((c) => [c.id, c]));
  const multiSet = new Set(multiSelection);
  const LANE_OFFSETS = [0, 10, -10, 20, -20];
  const trunkBuckets = new Map<string, number>();

  // Union-find jaringan pin & net-label untuk highlight satu node/net saat hover
  const { wireNetMap, netLabelNetMap } = useMemo(() => {
    const parent = new Map<string, string>();
    const find = (k: string): string => {
      if (!parent.has(k)) parent.set(k, k);
      let r = k;
      while (parent.get(r) !== r) r = parent.get(r)!;
      let cur = k;
      while (cur !== r) {
        const nxt = parent.get(cur)!;
        parent.set(cur, r);
        cur = nxt;
      }
      return r;
    };
    const unite = (a: string, b: string) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent.set(rb, ra);
    };

    for (const w of wires) {
      unite(`${w.fromComp}:${w.fromPin}`, `${w.toComp}:${w.toPin}`);
    }
    const labelGroups = new Map<string, string>();
    for (const c of components) {
      if (c.type !== "net-label") continue;
      const name = (c.props?.netName || c.label || "VCC").trim().toUpperCase();
      if (!name) continue;
      const pinKey = `${c.id}:pin`;
      const prev = labelGroups.get(name);
      if (prev) unite(prev, pinKey);
      else labelGroups.set(name, pinKey);
    }

    const wMap = new Map<string, string>();
    for (const w of wires) {
      wMap.set(w.id, find(`${w.fromComp}:${w.fromPin}`));
    }
    const nlMap = new Map<string, string>();
    for (const c of components) {
      if (c.type === "net-label") {
        nlMap.set(c.id, find(`${c.id}:pin`));
      }
    }
    return { wireNetMap: wMap, netLabelNetMap: nlMap };
  }, [components, wires]);

  function handleCanvasPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === "touch") {
      activeTouchesRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (activeTouchesRef.current.size === 2) {
        const pts = [...activeTouchesRef.current.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const cx = (pts[0].x + pts[1].x) / 2;
        const cy = (pts[0].y + pts[1].y) / 2;
        lastPinchRef.current = { dist, cx, cy };
        return;
      }
    }
    onPointerDown(event);
  }

  function handleCanvasPointerMove(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === "touch" && activeTouchesRef.current.has(event.pointerId)) {
      activeTouchesRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (activeTouchesRef.current.size === 2) {
        const pts = [...activeTouchesRef.current.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const cx = (pts[0].x + pts[1].x) / 2;
        const cy = (pts[0].y + pts[1].y) / 2;
        const prev = lastPinchRef.current;
        if (prev && prev.dist > 10 && dist > 10) {
          onPinchZoom(cx, cy, dist / prev.dist, cx - prev.cx, cy - prev.cy);
        }
        lastPinchRef.current = { dist, cx, cy };
        return;
      }
    }
    onPointerMove(event);
  }

  function handleCanvasPointerUp(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === "touch") {
      activeTouchesRef.current.delete(event.pointerId);
      if (activeTouchesRef.current.size < 2) {
        lastPinchRef.current = null;
      }
    }
    onPointerUp(event);
  }

  function handleStageDragOver(event: DragEvent<HTMLElement>) {
    if (event.dataTransfer.types.includes("application/x-elecircuits-comp")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  }

  function handleStageDrop(event: DragEvent<HTMLElement>) {
    const raw = event.dataTransfer.getData("application/x-elecircuits-comp");
    if (!raw) return;
    event.preventDefault();
    try {
      const parsed = JSON.parse(raw) as
        | { kind: "builtin"; type: string }
        | { kind: "subcircuit"; id: string };
      if (parsed && (parsed.kind === "builtin" || parsed.kind === "subcircuit")) {
        onDropComponent(parsed, event.clientX, event.clientY);
      }
    } catch {
      // Ignore invalid drop payload
    }
  }

  const nodeBadges: Array<{ key: string; x: number; y: number; label: string }> = [];
  if (activeMode === "electronic" && showNodeVoltages && elecEval) {
    const seenCoord = new Set<string>();
    for (const comp of components) {
      for (const pin of getCompPins(comp)) {
        const wp = getWorldPin(comp, pin.name);
        if (!wp) continue;
        const ck = `${Math.round(wp.x)}:${Math.round(wp.y)}`;
        if (seenCoord.has(ck)) continue;
        seenCoord.add(ck);
        const v = elecEval.nodeVoltages.get(`${comp.id}:${pin.name}`);
        if (v !== undefined) {
          nodeBadges.push({
            key: ck,
            x: wp.x,
            y: wp.y,
            label: formatSI(v, "V"),
          });
        }
      }
    }
  }

  const probeWorldPoints = probePins
    .map((pp) => {
      const c = compMap.get(pp.compId);
      return c ? getWorldPin(c, pp.pinName) : null;
    })
    .filter((pt): pt is { x: number; y: number; def: { name: string; x: number; y: number; label: string } } =>
      Boolean(pt)
    );

  // Kotak blok catatan selalu dirender di belakang komponen lain.
  const orderedComponents = [...components].sort((a, b) => {
    const aBox = a.type === "note" && a.props?.noteStyle === "box" ? 0 : 1;
    const bBox = b.type === "note" && b.props?.noteStyle === "box" ? 0 : 1;
    return aBox - bBox;
  });

  let previewPath = "";
  if (pendingPin && previewPoint) {
    const comp = compMap.get(pendingPin.compId);
    const p1 = comp ? getWorldPin(comp, pendingPin.pinName) : null;
    if (p1) {
      previewPath = routeOrthogonal(p1, previewPoint);
    }
  }

  return (
    <section
      className="canvas-stage"
      aria-label="Papan rangkaian blueprint"
      onDragOver={handleStageDragOver}
      onDrop={handleStageDrop}
    >
      <div className="canvas-viewport">
        <div id="sim-warning" className="canvas-warning" role="alert" hidden={warnings.length === 0}>
          {warnings[0] || ""}
        </div>
        <div id="canvas-empty" className="canvas-empty" hidden={components.length > 0}>
          Papan masih kosong. Pilih komponen di palet kiri atau muat contoh dari menu atas.
        </div>

        {activeMode === "electronic" ? (
          <div className="canvas-floating-tools">
            <button
              type="button"
              id="btn-probe-mode"
              className={`canvas-probe-pill${probeMode ? " is-active" : ""}`}
              aria-pressed={probeMode}
              title="Ukur beda potensial ΔV & ekivalen Thevenin/Norton antara 2 pin (P)"
              onClick={onToggleProbeMode}
            >
              {probeMode ? "Probe ΔV Aktif (Klik 2 Pin)" : "Probe ΔV / Thevenin (P)"}
            </button>
            {probePins.length > 0 ? (
              <button
                type="button"
                className="canvas-probe-clear"
                onClick={onClearProbe}
                title="Hapus tanda probe"
              >
                ×
              </button>
            ) : null}
          </div>
        ) : null}

        <svg
          ref={svgRef}
        id="blueprint-svg"
        className={`${pendingPin ? "is-wiring " : ""}${probeMode ? "is-probing " : ""}${isPanning ? "is-panning" : ""}`.trim()}
        style={{ touchAction: "none" }}
        tabIndex={0}
        aria-label="Kanvas blueprint rangkaian"
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
      >
        <defs>
          <pattern id="grid-minor" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" className="grid-minor-line" />
          </pattern>
          <pattern id="grid-major" width="100" height="100" patternUnits="userSpaceOnUse">
            <rect width="100" height="100" fill="url(#grid-minor)" />
            <path d="M 100 0 L 0 0 0 100" fill="none" className="grid-major-line" />
          </pattern>
        </defs>

        <g
          id="world-group"
          transform={`translate(${panX.toFixed(1)} ${panY.toFixed(1)}) scale(${zoom.toFixed(3)})`}
        >
          <rect
            id="blueprint-grid-bg"
            x="-4000"
            y="-4000"
            width="8000"
            height="8000"
            fill="url(#grid-major)"
          />

          <g id="layer-wires">
            {wires.map((wire) => {
              const c1 = compMap.get(wire.fromComp);
              const c2 = compMap.get(wire.toComp);
              if (!c1 || !c2) return null;
              const p1 = getWorldPin(c1, wire.fromPin);
              const p2 = getWorldPin(c2, wire.toPin);
              if (!p1 || !p2) return null;

              let laneOffset = 0;
              if (p1.x !== p2.x && p1.y !== p2.y) {
                const dx = Math.abs(p2.x - p1.x);
                const dy = Math.abs(p2.y - p1.y);
                const bucketKey =
                  dx < 20 && dy >= 40
                    ? `Y:${Math.round(((p1.y + p2.y) / 2) / 20) * 20}`
                    : `X:${Math.round(((p1.x + p2.x) / 2) / 20) * 20}`;
                const seenIdx = trunkBuckets.get(bucketKey) ?? 0;
                trunkBuckets.set(bucketKey, seenIdx + 1);
                laneOffset = LANE_OFFSETS[seenIdx % LANE_OFFSETS.length];
              }

              const d = routeOrthogonal(p1, p2, laneOffset);
              const isSelected = selection?.kind === "wire" && selection.id === wire.id;

              let showFlow = false;
              let flowStrokeWidth: number | undefined;
              let flowOpacity: number | undefined;
              let flowDashArray: string | undefined;
              let logicAttr: string | undefined;

              if (activeMode === "electronic") {
                const wc = elecEval?.wireCurrents.get(wire.id);
                const absI = wc?.absCurrent || 0;
                if (absI >= 1e-6) {
                  showFlow = true;
                  const fm = computeFlowMetrics(absI, flowSpeed);
                  flowStrokeWidth = fm.strokeWidth;
                  flowOpacity = fm.opacity;
                  flowDashArray = fm.dashArray;
                }
              } else {
                const val = logicEval?.wireValues.get(wire.id);
                logicAttr = val === null || val === undefined ? "unknown" : String(val);
                showFlow = val === 1;
              }

              const wireNet = wireNetMap.get(wire.id) ?? null;
              const isNetHighlighted = Boolean(hoveredNet && wireNet === hoveredNet);

              return (
                <g
                  key={wire.id}
                  className={`wire-group${activeMode === "electronic" && electronFlow ? " is-electron" : ""}`}
                  data-wire-id={wire.id}
                  data-selected={isSelected ? "true" : undefined}
                  data-net-highlight={isNetHighlighted ? "true" : undefined}
                  data-logic={logicAttr}
                  onPointerEnter={() => {
                    if (wireNet) setHoveredNet(wireNet);
                  }}
                  onPointerLeave={() => setHoveredNet(null)}
                >
                  <path d={d} className="wire-hit" />
                  <path
                    d={d}
                    className="wire-base"
                    style={wire.color ? { stroke: wire.color } : undefined}
                  />
                  <path
                    ref={(node) => {
                      if (node) wireFlowRefs.current.set(wire.id, node);
                      else wireFlowRefs.current.delete(wire.id);
                    }}
                    d={d}
                    className="wire-flow"
                    style={{
                      display: showFlow ? undefined : "none",
                      strokeWidth: flowStrokeWidth,
                      opacity: flowOpacity,
                      strokeDasharray: flowDashArray,
                    }}
                  />
                </g>
              );
            })}
          </g>

          <g id="layer-wire-preview">
            {previewPath ? <path className="wire-preview" d={previewPath} /> : null}
          </g>

          <g id="layer-components">
            {orderedComponents.map((comp) => {
              const def = getDef(activeMode, comp.type);
              if (!def) return null;
              const compPins = getCompPins(comp);

              const isSelected =
                (selection?.kind === "comp" && selection.id === comp.id) ||
                multiSet.has(comp.id);
              const elecState =
                activeMode === "electronic" ? elecEval?.compStates.get(comp.id) : undefined;
              const logicVal =
                activeMode === "logic" ? logicEval?.compValues.get(comp.id) ?? null : undefined;
              const logicAttr =
                activeMode === "logic"
                  ? logicVal === null || logicVal === undefined
                    ? "unknown"
                    : String(logicVal)
                  : undefined;

              const vertical = ((comp.rotation || 0) % 180) !== 0;
              const pinYs = compPins.map((p) => p.y);
              const minPinY = pinYs.length ? Math.min(...pinYs) : -20;
              const maxPinY = pinYs.length ? Math.max(...pinYs) : 20;
              const isTall =
                comp.type === "hex-display" ||
                comp.type === "counter4" ||
                comp.type === "shift-reg4" ||
                comp.type === "mux4" ||
                comp.type === "bcd-decoder" ||
                comp.type === "decoder3to8" ||
                comp.type === "comparator4" ||
                comp.type === "alu4" ||
                comp.type === "led-bar" ||
                comp.type === "npn" ||
                comp.type === "nmos" ||
                comp.type === "subcircuit";
              const isNoteBox = comp.type === "note" && comp.props?.noteStyle === "box";
              const labelX = vertical ? 30 : 0;
              const labelY = vertical
                ? -6
                : comp.type === "alu4"
                  ? -114
                  : comp.type === "decoder3to8" || comp.type === "comparator4" || comp.type === "led-bar"
                    ? -94
                    : comp.type === "subcircuit"
                      ? minPinY - 24
                      : comp.type === "bcd-decoder"
                        ? -74
                        : isTall
                          ? -52
                          : -30;
              const anchor = vertical ? "start" : "middle";
              const valText = compValueText(activeMode, comp);
              const liveText = compLiveText(activeMode, comp, elecEval, logicEval);

              let hexValue: number | null = null;
              if (activeMode === "logic" && comp.type === "hex-display") {
                const d3 = logicEval?.pinValues.get(comp.id + ":d3") ?? null;
                const d2 = logicEval?.pinValues.get(comp.id + ":d2") ?? null;
                const d1 = logicEval?.pinValues.get(comp.id + ":d1") ?? null;
                const d0 = logicEval?.pinValues.get(comp.id + ":d0") ?? null;
                if (d3 !== null || d2 !== null || d1 !== null || d0 !== null) {
                  hexValue = (d3 ? 8 : 0) + (d2 ? 4 : 0) + (d1 ? 2 : 0) + (d0 ? 1 : 0);
                }
              }

              const barBits =
                activeMode === "logic" && comp.type === "led-bar"
                  ? [7, 6, 5, 4, 3, 2, 1, 0].map(
                      (i) => logicEval?.pinValues.get(comp.id + ":d" + i) ?? null
                    )
                  : undefined;

              const boxY =
                comp.type === "alu4"
                  ? -112
                  : comp.type === "decoder3to8" || comp.type === "comparator4" || comp.type === "led-bar"
                    ? -92
                    : comp.type === "subcircuit"
                      ? minPinY - 22
                      : comp.type === "bcd-decoder"
                        ? -70
                        : isTall
                          ? -48
                          : -36;
              const boxH =
                comp.type === "alu4"
                  ? 204
                  : comp.type === "decoder3to8" || comp.type === "comparator4" || comp.type === "led-bar"
                    ? 168
                    : comp.type === "subcircuit"
                      ? Math.max(72, maxPinY - minPinY + 44)
                      : comp.type === "bcd-decoder"
                        ? 140
                        : comp.type === "mux4"
                          ? 122
                          : comp.type === "npn" || comp.type === "nmos"
                            ? 96
                            : comp.type === "mux2" ||
                                comp.type === "hex-display" ||
                                comp.type === "counter4" ||
                                comp.type === "shift-reg4"
                              ? 84
                              : 72;

              const boxW = comp.type === "subcircuit" ? 124 : 92;
              const boxX = comp.type === "subcircuit" ? -62 : -46;
              const isOverheat = Boolean(elecState?.overpower || elecState?.overcurrent);
              const netLabelNet = comp.type === "net-label" ? netLabelNetMap.get(comp.id) ?? null : null;
              const isNetCompHighlighted = Boolean(hoveredNet && netLabelNet === hoveredNet);

              return (
                <g
                  key={comp.id}
                  className={`bp-comp${isSelected ? " is-selected" : ""}${elecState?.overcurrent ? " is-overcurrent" : ""}${elecState?.overpower ? " is-overpower" : ""}`}
                  transform={`translate(${comp.x} ${comp.y})`}
                  data-comp-id={comp.id}
                  data-net-highlight={isNetCompHighlighted ? "true" : undefined}
                  data-logic={logicAttr}
                  onPointerEnter={() => {
                    if (netLabelNet) setHoveredNet(netLabelNet);
                  }}
                  onPointerLeave={() => {
                    if (netLabelNet) setHoveredNet(null);
                  }}
                >
                  {!isNoteBox ? (
                    <rect className="bp-comp-box" x={boxX} y={boxY} width={boxW} height={boxH} rx="6" />
                  ) : null}
                  <g className="bp-sym" transform={`rotate(${comp.rotation || 0})`}>
                    <SymbolGraphic
                      mode={activeMode}
                      type={comp.type}
                      props={comp.props}
                      state={{
                        brightness: elecState?.brightness,
                        capVoltage: elecState?.capVoltage,
                        value: logicVal,
                        blown: elecState?.blown,
                        hexValue,
                        energized: elecState?.energized,
                        rpm: elecState?.rpm,
                        spinDir: elecState?.spinDir,
                        barBits,
                        motorRotorRef:
                          comp.type === "dc-motor"
                            ? (node) => {
                                if (node) motorRotorRefs.current.set(comp.id, node);
                                else motorRotorRefs.current.delete(comp.id);
                              }
                            : undefined,
                      }}
                    />
                  </g>

                  {comp.type !== "note" && comp.type !== "net-label" ? (
                    <text className="bp-label" x={labelX} y={labelY} textAnchor={anchor}>
                      {comp.label || def.name}
                    </text>
                  ) : null}

                  {isOverheat ? (
                    <g transform="translate(0 -46)">
                      <rect className="thermal-badge" x="-26" y="-8" width="52" height="14" rx="4" />
                      <text className="thermal-badge-text" x="0" y="2" textAnchor="middle">
                        ⚠ PANAS
                      </text>
                    </g>
                  ) : null}

                  {valText ? (
                    <text
                      className="bp-value"
                      x={vertical ? 30 : 0}
                      y={vertical ? 8 : comp.type === "regulator-7805" ? 54 : 34}
                      textAnchor={anchor}
                    >
                      {valText}
                    </text>
                  ) : null}

                  {liveText ? (
                    <text
                      className={`bp-readout${comp.type === "voltmeter" || comp.type === "ac-source" ? " is-voltage" : ""}`}
                      x={vertical ? 30 : 0}
                      y={
                        vertical
                          ? 22
                          : comp.type === "alu4"
                            ? 100
                            : comp.type === "decoder3to8" || comp.type === "comparator4" || comp.type === "led-bar"
                              ? 82
                              : comp.type === "subcircuit"
                                ? maxPinY + 34
                                : comp.type === "regulator-7805"
                                  ? 66
                                  : comp.type === "mux2" || comp.type === "npn" || comp.type === "nmos"
                                    ? 54
                                    : 47
                      }
                      textAnchor={anchor}
                    >
                      {liveText}
                    </text>
                  ) : null}

                  {compPins.map((pin) => {
                    const rot = rotatePoint(pin.x, pin.y, comp.rotation || 0);
                    const isActivePin =
                      pendingPin !== null &&
                      pendingPin.compId === comp.id &&
                      pendingPin.pinName === pin.name;
                    const pinVal =
                      activeMode === "logic"
                        ? logicEval?.pinValues.get(comp.id + ":" + pin.name)
                        : null;

                    return (
                      <g
                        key={pin.name}
                        className={`bp-pin${isActivePin ? " is-active" : ""}${pinVal === 1 ? " is-high" : ""}`}
                        transform={`translate(${rot.x} ${rot.y})`}
                        data-comp-id={comp.id}
                        data-pin-name={pin.name}
                      >
                        <circle className="bp-pin-hit" cx="0" cy="0" r="12" />
                        <circle className="bp-pin-dot" cx="0" cy="0" r="4.5" />
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </g>

          {nodeBadges.length > 0 ? (
            <g id="layer-node-voltages">
              {nodeBadges.map((b) => (
                <g key={b.key} transform={`translate(${b.x} ${b.y - 16})`}>
                  <rect className="node-v-badge" x="-22" y="-9" width="44" height="16" rx="4" />
                  <text className="node-v-text" x="0" y="2" textAnchor="middle">
                    {b.label}
                  </text>
                </g>
              ))}
            </g>
          ) : null}

          {activeMode === "electronic" && probeWorldPoints.length > 0 ? (
            <g id="layer-probe">
              {probeWorldPoints.length === 2 ? (
                <>
                  <line
                    className="probe-line"
                    x1={probeWorldPoints[0].x}
                    y1={probeWorldPoints[0].y}
                    x2={probeWorldPoints[1].x}
                    y2={probeWorldPoints[1].y}
                  />
                  {theveninResult ? (
                    <g
                      transform={`translate(${(probeWorldPoints[0].x + probeWorldPoints[1].x) / 2} ${(probeWorldPoints[0].y + probeWorldPoints[1].y) / 2 - 14})`}
                    >
                      <rect className="probe-badge-bg" x="-86" y="-12" width="172" height="22" rx="5" />
                      <text className="probe-badge-text" x="0" y="3" textAnchor="middle">
                        {`ΔV=${formatSI(theveninResult.deltaV, "V")} · Rth=${theveninResult.rTh === null ? "∞" : formatSI(theveninResult.rTh, "Ω")}`}
                      </text>
                    </g>
                  ) : null}
                </>
              ) : null}
              {probeWorldPoints.map((pt, idx) => (
                <g key={idx} transform={`translate(${pt.x} ${pt.y})`}>
                  <circle className={`probe-ring probe-ring-${idx === 0 ? "a" : "b"}`} cx="0" cy="0" r="10" />
                  <text className="probe-pin-tag" x="0" y="-13" textAnchor="middle">
                    {idx === 0 ? "A (+)" : "B (−)"}
                  </text>
                </g>
              ))}
            </g>
          ) : null}

          {marqueeRect ? (
            <rect
              className="marquee-box"
              x={marqueeRect.x}
              y={marqueeRect.y}
              width={marqueeRect.w}
              height={marqueeRect.h}
            />
          ) : null}
        </g>
        </svg>

        <div className="canvas-shortcuts" aria-hidden="true">
          Geser: Seret kosong · Shift+Seret: Kotak Pilih · R: Putar · Del: Hapus · Ctrl+S: Simpan · /: Cari · ?: Pintasan
        </div>
      </div>
      {children}
    </section>
  );
}
