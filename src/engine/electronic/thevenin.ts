import type { CircuitComponent, PendingPin, TheveninNortonResult, Wire } from "../../types/circuit";
import { pinKey } from "./helpers";
import { solveElectronic } from "./mnaSolver";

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

