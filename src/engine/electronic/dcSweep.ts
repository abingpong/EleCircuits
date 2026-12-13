import type { CircuitComponent, DcSweepPoint, DcSweepResult, Wire } from "../../types/circuit";
import { solveElectronic } from "./mnaSolver";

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
