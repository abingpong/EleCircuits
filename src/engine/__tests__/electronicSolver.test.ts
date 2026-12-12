import { describe, expect, it } from "vitest";
import {
  computeAcVoltage,
  computeBodeAnalysis,
  computeDcSweep,
  computeFlowMetrics,
  computeLdrResistance,
  computeThermistorResistance,
  computeTheveninNorton,
  formatSI,
  solveElectronic,
} from "../electronicSolver";
import { buildSubcircuitFromSelection, unpackSubcircuit } from "../subcircuit";
import { COMPONENTS, ELECTRONIC_PRESETS, GRID, getWorldPin } from "../symbols";
import type { CircuitComponent, Wire } from "../../types/circuit";

function expectClose(actual: number, expected: number, eps = 1e-3) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(eps);
}

describe("Electronic Solver & Blueprint Symbols", () => {
  it("semua pin komponen blueprint berada pada kelipatan grid 20px untuk 4 rotasi", () => {
    for (const mode of ["electronic", "logic"] as const) {
      for (const def of Object.values(COMPONENTS[mode])) {
        for (const rot of [0, 90, 180, 270]) {
          const comp: CircuitComponent = {
            id: "t",
            mode,
            type: def.type,
            x: 100,
            y: 200,
            rotation: rot,
            props: {},
          };
          for (const pin of def.pins) {
            const wp = getWorldPin(comp, pin.name);
            expect(wp).not.toBeNull();
            expect(wp!.x % GRID).toBe(0);
            expect(wp!.y % GRID).toBe(0);
          }
        }
      }
    }
  });

  it("Electronic MNA: Hukum Ohm 12 V / 100 Ω = 120 mA", () => {
    const comps: CircuitComponent[] = [
      { id: "v1", mode: "electronic", type: "dc-source", x: 0, y: 0, props: { voltage: 12 } },
      { id: "r1", mode: "electronic", type: "resistor", x: 0, y: 0, props: { resistance: 100 } },
      { id: "g1", mode: "electronic", type: "ground", x: 0, y: 0, props: {} },
    ];
    const wires: Wire[] = [
      { id: "w1", fromComp: "v1", fromPin: "pos", toComp: "r1", toPin: "a" },
      { id: "w2", fromComp: "r1", fromPin: "b", toComp: "v1", toPin: "neg" },
      { id: "w3", fromComp: "v1", fromPin: "neg", toComp: "g1", toPin: "gnd" },
    ];
    const res = solveElectronic(comps, wires);
    expectClose(res.compStates.get("r1")!.current, 0.12, 1e-4);
    expectClose(res.compStates.get("r1")!.voltageDrop, 12, 1e-3);
    expectClose(res.wireCurrents.get("w1")!.current, 0.12, 1e-4);
    expect(res.shortCircuit).toBe(false);
  });

  it("Electronic MNA: Paralel 2 cabang membagi arus (KCL)", () => {
    const preset = ELECTRONIC_PRESETS.find((p) => p.id === "parallel-kcl")!;
    const res = solveElectronic(preset.components, preset.wires);
    expectClose(res.compStates.get("c3")!.current, 0.12, 2e-3);
    expectClose(res.compStates.get("c4")!.current, 0.04, 2e-3);
    expectClose(res.compStates.get("c1")!.current, 0.16, 3e-3);
    expectClose(res.wireCurrents.get("w1")!.absCurrent, 0.16, 3e-3);
  });

  it("Electronic MNA: Saklar terbuka menghentikan arus", () => {
    const preset = structuredClone(ELECTRONIC_PRESETS[0]);
    preset.components.find((c) => c.type === "switch")!.props.closed = false;
    const res = solveElectronic(preset.components, preset.wires);
    expectClose(res.compStates.get("c3")!.current, 0, 1e-6);
    expectClose(res.compStates.get("c4")!.brightness!, 0, 1e-6);
  });

  it("Electronic MNA: LED preset 9 V + 330 Ω aman dan menyala", () => {
    const preset = ELECTRONIC_PRESETS.find((p) => p.id === "led-basic")!;
    const res = solveElectronic(preset.components, preset.wires);
    expectClose(res.compStates.get("c4")!.current, 0.0211, 1e-3);
    expect(res.compStates.get("c4")!.overcurrent).toBe(false);
    expect(res.compStates.get("c4")!.brightness!).toBeGreaterThan(0.9);
  });

  it("Electronic MNA: LED tanpa resistor memicu peringatan overcurrent", () => {
    const comps: CircuitComponent[] = [
      { id: "v1", mode: "electronic", type: "dc-source", x: 0, y: 0, props: { voltage: 9 } },
      {
        id: "d1",
        mode: "electronic",
        type: "led",
        x: 0,
        y: 0,
        props: { forwardVoltage: 2, maxCurrent: 0.03 },
      },
    ];
    const wires: Wire[] = [
      { id: "w1", fromComp: "v1", fromPin: "pos", toComp: "d1", toPin: "anode" },
      { id: "w2", fromComp: "d1", fromPin: "cathode", toComp: "v1", toPin: "neg" },
    ];
    const res = solveElectronic(comps, wires);
    expect(res.compStates.get("d1")!.overcurrent).toBe(true);
    expect(res.warnings.some((w) => /LED/.test(w))).toBe(true);
  });

  it("Electronic MNA: Dioda bias mundur memblokir arus", () => {
    const comps: CircuitComponent[] = [
      { id: "v1", mode: "electronic", type: "dc-source", x: 0, y: 0, props: { voltage: 5 } },
      { id: "d1", mode: "electronic", type: "diode", x: 0, y: 0, props: { forwardVoltage: 0.7 } },
      { id: "r1", mode: "electronic", type: "resistor", x: 0, y: 0, props: { resistance: 100 } },
    ];
    const wires: Wire[] = [
      { id: "w1", fromComp: "v1", fromPin: "pos", toComp: "d1", toPin: "cathode" },
      { id: "w2", fromComp: "d1", fromPin: "anode", toComp: "r1", toPin: "a" },
      { id: "w3", fromComp: "r1", fromPin: "b", toComp: "v1", toPin: "neg" },
    ];
    const res = solveElectronic(comps, wires);
    expectClose(res.compStates.get("r1")!.current, 0, 1e-6);
  });

  it("Electronic MNA: Pengisian kapasitor RC menaikkan tegangan mendekati V sumber", () => {
    const preset = ELECTRONIC_PRESETS.find((p) => p.id === "rc-charge")!;
    let capVoltages = new Map<string, number>();
    let lastRes = null;
    for (let i = 0; i < 100; i++) {
      lastRes = solveElectronic(preset.components, preset.wires, { dt: 0.05, capVoltages });
      capVoltages = lastRes.nextCapVoltages;
    }
    const vCap = lastRes!.compStates.get("c4")!.capVoltage!;
    const iCap = lastRes!.compStates.get("c4")!.current;
    expect(vCap).toBeGreaterThan(8.8);
    expect(vCap).toBeLessThanOrEqual(9.0);
    expect(iCap).toBeGreaterThanOrEqual(0);
    expect(iCap).toBeLessThan(0.0001);
  });

  it("formatSI memformat arus dan hambatan dengan satuan SI id-ID", () => {
    expect(formatSI(0.0212, "A")).toBe("21,2 mA");
    expect(formatSI(3300, "Ω")).toBe("3,3 kΩ");
  });

  it("computeFlowMetrics membedakan kecepatan arus kecil vs arus besar serta skala speedScale", () => {
    const zero = computeFlowMetrics(0, 1);
    const low = computeFlowMetrics(0.002, 1);
    const med = computeFlowMetrics(0.025, 1);
    const high = computeFlowMetrics(0.15, 1);
    const fastHigh = computeFlowMetrics(0.15, 2.5);

    expect(zero.speed).toBe(0);
    expect(zero.opacity).toBe(0);
    expect(low.tier).toBe("low");
    expect(med.tier).toBe("medium");
    expect(high.tier).toBe("high");
    expect(med.speed).toBeGreaterThan(low.speed * 2);
    expect(high.speed).toBeGreaterThan(med.speed * 1.8);
    expect(high.strokeWidth).toBeGreaterThan(low.strokeWidth);
    expect(fastHigh.speed).toBeGreaterThan(high.speed);
    expect(fastHigh.speed).toBeLessThanOrEqual(520);
  });

  it("Electronic MNA: Potensiometer + Voltmeter & Amperemeter mengukur pembagi tegangan dan arus", () => {
    const preset = structuredClone(ELECTRONIC_PRESETS.find((p) => p.id === "pot-divider-meter")!);
    const res1 = solveElectronic(preset.components, preset.wires);
    expectClose(res1.compStates.get("c4")!.voltageDrop, 6.0, 0.05);
    expectClose(res1.compStates.get("c2")!.current, 0.012, 5e-4);

    preset.components.find((c) => c.id === "c3")!.props.wiper = 25;
    const res2 = solveElectronic(preset.components, preset.wires);
    expectClose(res2.compStates.get("c4")!.voltageDrop, 9.0, 0.05);
  });

  it("Electronic MNA: Sumber Arus 20 mA mendorong arus tepat 20 mA pada resistor", () => {
    const comps: CircuitComponent[] = [
      { id: "i1", mode: "electronic", type: "current-source", x: 0, y: 0, props: { current: 0.02 } },
      { id: "r1", mode: "electronic", type: "resistor", x: 0, y: 0, props: { resistance: 250 } },
    ];
    const wires: Wire[] = [
      { id: "w1", fromComp: "i1", fromPin: "pos", toComp: "r1", toPin: "a" },
      { id: "w2", fromComp: "r1", fromPin: "b", toComp: "i1", toPin: "neg" },
    ];
    const res = solveElectronic(comps, wires);
    expectClose(res.compStates.get("r1")!.current, 0.02, 1e-4);
    expectClose(res.compStates.get("r1")!.voltageDrop, 5.0, 0.02);
  });

  it("Electronic MNA: Induktor RL menaikkan arus bertahap dari 0 menuju 12V / 100Ω", () => {
    const preset = ELECTRONIC_PRESETS.find((p) => p.id === "rl-inductor")!;
    let indCurrents = new Map<string, number>();
    let firstRes = null;
    let lastRes = null;
    for (let i = 0; i < 80; i++) {
      lastRes = solveElectronic(preset.components, preset.wires, { dt: 0.002, indCurrents });
      if (i === 0) firstRes = lastRes;
      indCurrents = lastRes.nextIndCurrents;
    }
    expect(firstRes!.compStates.get("c4")!.indCurrent!).toBeLessThan(0.06);
    expect(lastRes!.compStates.get("c4")!.indCurrent!).toBeGreaterThan(0.115);
    expectClose(lastRes!.compStates.get("c5")!.current, 0.12, 5e-3);
  });

  it("Electronic MNA: Sekering mendeteksi arus berlebih dan memutus arus saat blown=true", () => {
    const comps: CircuitComponent[] = [
      { id: "v1", mode: "electronic", type: "dc-source", x: 0, y: 0, props: { voltage: 12 } },
      { id: "f1", mode: "electronic", type: "fuse", label: "F1", x: 0, y: 0, props: { maxCurrent: 0.5, blown: false } },
      { id: "r1", mode: "electronic", type: "resistor", x: 0, y: 0, props: { resistance: 10 } },
    ];
    const wires: Wire[] = [
      { id: "w1", fromComp: "v1", fromPin: "pos", toComp: "f1", toPin: "a" },
      { id: "w2", fromComp: "f1", fromPin: "b", toComp: "r1", toPin: "a" },
      { id: "w3", fromComp: "r1", fromPin: "b", toComp: "v1", toPin: "neg" },
    ];
    const res1 = solveElectronic(comps, wires);
    expect(res1.compStates.get("f1")!.overcurrent).toBe(true);
    expect(res1.warnings.some((w) => /Sekering/.test(w))).toBe(true);

    comps[1].props.blown = true;
    const res2 = solveElectronic(comps, wires);
    expectClose(res2.compStates.get("r1")!.current, 0, 1e-6);
  });

  it("Electronic MNA: Sumber AC (Sinus, Kotak, Segitiga) & penyearah setengah gelombang", () => {
    expectClose(computeAcVoltage({ amplitude: 10, freq: 1, waveform: "sine" }, 0.25), 10, 1e-4);
    expectClose(computeAcVoltage({ amplitude: 10, freq: 1, waveform: "sine" }, 0.75), -10, 1e-4);
    expectClose(computeAcVoltage({ amplitude: 5, freq: 1, waveform: "square", dcOffset: 2 }, 0.1), 7, 1e-4);
    expectClose(computeAcVoltage({ amplitude: 8, freq: 1, waveform: "triangle" }, 0.25), 8, 1e-3);

    const comps: CircuitComponent[] = [
      { id: "ac1", mode: "electronic", type: "ac-source", x: 0, y: 0, props: { amplitude: 10, freq: 1, waveform: "sine" } },
      { id: "d1", mode: "electronic", type: "diode", x: 0, y: 0, props: { forwardVoltage: 0.7 } },
      { id: "r1", mode: "electronic", type: "resistor", x: 0, y: 0, props: { resistance: 100 } },
    ];
    const wires: Wire[] = [
      { id: "w1", fromComp: "ac1", fromPin: "pos", toComp: "d1", toPin: "anode" },
      { id: "w2", fromComp: "d1", fromPin: "cathode", toComp: "r1", toPin: "a" },
      { id: "w3", fromComp: "r1", fromPin: "b", toComp: "ac1", toPin: "neg" },
    ];
    const posHalf = solveElectronic(comps, wires, { simTime: 0.25 });
    const negHalf = solveElectronic(comps, wires, { simTime: 0.75 });
    expect(posHalf.compStates.get("r1")!.current).toBeGreaterThan(0.08);
    expectClose(negHalf.compStates.get("r1")!.current, 0, 1e-5);
  });

  it("Electronic MNA: Dioda Zener menstabilkan tegangan reverse breakdown 5,1 V", () => {
    const comps: CircuitComponent[] = [
      { id: "v1", mode: "electronic", type: "dc-source", x: 0, y: 0, props: { voltage: 12 } },
      { id: "r1", mode: "electronic", type: "resistor", x: 0, y: 0, props: { resistance: 330 } },
      { id: "dz", mode: "electronic", type: "zener", x: 0, y: 0, props: { forwardVoltage: 0.7, zenerVoltage: 5.1 } },
      { id: "g1", mode: "electronic", type: "ground", x: 0, y: 0, props: {} },
    ];
    const wires: Wire[] = [
      { id: "w1", fromComp: "v1", fromPin: "pos", toComp: "r1", toPin: "a" },
      { id: "w2", fromComp: "r1", fromPin: "b", toComp: "dz", toPin: "cathode" },
      { id: "w3", fromComp: "dz", fromPin: "anode", toComp: "v1", toPin: "neg" },
      { id: "w4", fromComp: "v1", fromPin: "neg", toComp: "g1", toPin: "gnd" },
    ];
    const res = solveElectronic(comps, wires);
    expect(res.compStates.get("dz")!.region).toBe("Regulasi Zener");
    expectClose(Math.abs(res.compStates.get("dz")!.voltageDrop), 5.11, 0.05);
  });

  it("Electronic MNA: Transistor NPN & MOSFET N-Ch mengontrol arus kolektor/drain", () => {
    const npnPreset = structuredClone(ELECTRONIC_PRESETS.find((p) => p.id === "npn-switch")!);
    const npnOn = solveElectronic(npnPreset.components, npnPreset.wires);
    expect(npnOn.compStates.get("c6")!.brightness!).toBeGreaterThan(0.7);

    npnPreset.components.find((c) => c.id === "c2")!.props.closed = false;
    const npnOff = solveElectronic(npnPreset.components, npnPreset.wires);
    expectClose(npnOff.compStates.get("c4")!.current, 0, 1e-5);
    expectClose(npnOff.compStates.get("c6")!.brightness!, 0, 1e-5);

    const mosComps: CircuitComponent[] = [
      { id: "vdd", mode: "electronic", type: "dc-source", x: 0, y: 0, props: { voltage: 10 } },
      { id: "vg", mode: "electronic", type: "dc-source", x: 0, y: 0, props: { voltage: 5 } },
      { id: "r1", mode: "electronic", type: "resistor", x: 0, y: 0, props: { resistance: 100 } },
      { id: "m1", mode: "electronic", type: "nmos", x: 0, y: 0, props: { vth: 2.0, rdsOn: 1.0 } },
      { id: "g1", mode: "electronic", type: "ground", x: 0, y: 0, props: {} },
    ];
    const mosWires: Wire[] = [
      { id: "w1", fromComp: "vdd", fromPin: "pos", toComp: "r1", toPin: "a" },
      { id: "w2", fromComp: "r1", fromPin: "b", toComp: "m1", toPin: "drain" },
      { id: "w3", fromComp: "vg", fromPin: "pos", toComp: "m1", toPin: "gate" },
      { id: "w4", fromComp: "m1", fromPin: "source", toComp: "vdd", toPin: "neg" },
      { id: "w5", fromComp: "vg", fromPin: "neg", toComp: "g1", toPin: "gnd" },
      { id: "w6", fromComp: "vdd", fromPin: "neg", toComp: "g1", toPin: "gnd" },
    ];
    const mosOn = solveElectronic(mosComps, mosWires);
    expect(mosOn.compStates.get("m1")!.region).toBe("Konduksi (ON)");
    expectClose(mosOn.compStates.get("r1")!.current, 10 / 101, 2e-3);

    mosComps[1].props.voltage = 1;
    const mosOff = solveElectronic(mosComps, mosWires);
    expect(mosOff.compStates.get("m1")!.region).toBe("Cutoff (OFF)");
    expectClose(mosOff.compStates.get("r1")!.current, 0, 1e-5);
  });

  it("Electronic MNA: Penguat Membalik Op-Amp Ideal (Rf=2kΩ, Rin=1kΩ -> Vout ≈ -2 V)", () => {
    const comps: CircuitComponent[] = [
      { id: "vin", mode: "electronic", type: "dc-source", x: 0, y: 0, props: { voltage: 1 } },
      { id: "rin", mode: "electronic", type: "resistor", x: 0, y: 0, props: { resistance: 1000 } },
      { id: "rf", mode: "electronic", type: "resistor", x: 0, y: 0, props: { resistance: 2000 } },
      { id: "oa", mode: "electronic", type: "opamp", x: 0, y: 0, props: { gain: 5000, vSat: 12 } },
      { id: "g1", mode: "electronic", type: "ground", x: 0, y: 0, props: {} },
    ];
    const wires: Wire[] = [
      { id: "w1", fromComp: "vin", fromPin: "pos", toComp: "rin", toPin: "a" },
      { id: "w2", fromComp: "rin", fromPin: "b", toComp: "oa", toPin: "inn" },
      { id: "w3", fromComp: "oa", fromPin: "inn", toComp: "rf", toPin: "a" },
      { id: "w4", fromComp: "rf", fromPin: "b", toComp: "oa", toPin: "out" },
      { id: "w5", fromComp: "oa", fromPin: "inp", toComp: "g1", toPin: "gnd" },
      { id: "w6", fromComp: "vin", fromPin: "neg", toComp: "g1", toPin: "gnd" },
    ];
    const res = solveElectronic(comps, wires);
    expectClose(res.compStates.get("oa")!.voltageDrop, -2.0, 0.05);
    expect(res.compStates.get("oa")!.region).toBe("Linear");
  });

  it("Electronic MNA: Relay SPST + Push-Button + Buzzer menyala saat tombol ditekan", () => {
    const preset = structuredClone(ELECTRONIC_PRESETS.find((p) => p.id === "relay-buzzer")!);
    const resOpen = solveElectronic(preset.components, preset.wires);
    expect(resOpen.compStates.get("c3")!.energized).toBe(false);
    expect(resOpen.compStates.get("c4")!.energized).toBe(false);
    expectClose(resOpen.compStates.get("c4")!.current, 0, 1e-5);

    preset.components.find((c) => c.id === "c2")!.props.closed = true;
    const resPressed = solveElectronic(preset.components, preset.wires);
    expect(resPressed.compStates.get("c3")!.energized).toBe(true);
    expect(resPressed.compStates.get("c4")!.energized).toBe(true);
    expectClose(resPressed.compStates.get("c4")!.current, 0.09, 5e-3);
  });

  it("Electronic Bode AC: Filter Low-Pass RC (1 kΩ + 1 µF) menghasilkan fc ≈ 159 Hz", () => {
    const preset = ELECTRONIC_PRESETS.find((p) => p.id === "rc-lowpass-bode")!;
    const bode = computeBodeAnalysis(preset.components, preset.wires, "c3");
    expect(bode).not.toBeNull();
    expect(bode!.cutoffHz).not.toBeNull();
    expectClose(bode!.cutoffHz!, 159.15, 25);
    expect(bode!.points[0].gainDb).toBeGreaterThan(-0.5);
    expect(bode!.points[bode!.points.length - 1].gainDb).toBeLessThan(-35);
  });

  it("Electronic MNA: Motor DC, LDR, Thermistor, Net Label & Over-Power + Neraca Daya", () => {
    expect(computeLdrResistance(0)).toBeGreaterThan(90000);
    expect(computeLdrResistance(100)).toBeLessThan(300);
    expect(computeThermistorResistance(25, 10000)).toBeCloseTo(10000, 0);
    expect(computeThermistorResistance(100, 10000)).toBeLessThan(1500);

    // Preset motor + LDR + Net Label VCC
    const mPreset = structuredClone(ELECTRONIC_PRESETS.find((p) => p.id === "motor-ldr-sensor")!);
    const brightRes = solveElectronic(mPreset.components, mPreset.wires);
    expect(brightRes.compStates.get("c5")!.rpm!).toBeGreaterThan(20);
    expect(brightRes.compStates.get("c5")!.spinDir).toBe(1);

    // Over-power resistor: 10V across 100Ω = 1.0W > 0.25W
    const opComps: CircuitComponent[] = [
      { id: "v1", mode: "electronic", type: "dc-source", label: "V1", x: 0, y: 0, props: { voltage: 10 } },
      { id: "r1", mode: "electronic", type: "resistor", label: "R_PANAS", x: 0, y: 0, props: { resistance: 100, maxPower: 0.25 } },
    ];
    const opWires: Wire[] = [
      { id: "w1", fromComp: "v1", fromPin: "pos", toComp: "r1", toPin: "a" },
      { id: "w2", fromComp: "r1", fromPin: "b", toComp: "v1", toPin: "neg" },
    ];
    const opRes = solveElectronic(opComps, opWires);
    expect(opRes.compStates.get("r1")!.overpower).toBe(true);
    expect(opRes.warnings.some((w) => /Over-power/i.test(w))).toBe(true);
    expectClose(opRes.suppliedPower, 1.0, 0.02);
    expectClose(opRes.absorbedPower, 1.0, 0.02);
  });

  it("Electronic MNA: Bridge Rectifier + Regulator 7805 + Transformator 2:1 + Timer 555", () => {
    // Transformator step-down 10Vrms * 0.5 = 5V
    const trComps: CircuitComponent[] = [
      { id: "v1", mode: "electronic", type: "dc-source", x: 0, y: 0, props: { voltage: 10 } },
      { id: "tr1", mode: "electronic", type: "transformer", x: 0, y: 0, props: { turnsRatio: 0.5 } },
      { id: "r1", mode: "electronic", type: "resistor", x: 0, y: 0, props: { resistance: 100 } },
      { id: "g1", mode: "electronic", type: "ground", x: 0, y: 0, props: {} },
    ];
    const trWires: Wire[] = [
      { id: "w1", fromComp: "v1", fromPin: "pos", toComp: "tr1", toPin: "p1" },
      { id: "w2", fromComp: "v1", fromPin: "neg", toComp: "tr1", toPin: "p2" },
      { id: "w3", fromComp: "v1", fromPin: "neg", toComp: "g1", toPin: "gnd" },
      { id: "w4", fromComp: "tr1", fromPin: "s1", toComp: "r1", toPin: "a" },
      { id: "w5", fromComp: "tr1", fromPin: "s2", toComp: "r1", toPin: "b" },
    ];
    const trRes = solveElectronic(trComps, trWires);
    expectClose(trRes.compStates.get("r1")!.voltageDrop, 5.0, 0.15);

    // Preset Adaptor AC -> Bridge -> 7805 (5 V) -> LED
    const psu = structuredClone(ELECTRONIC_PRESETS.find((p) => p.id === "full-wave-psu")!);
    let capV = new Map<string, number>();
    let psuRes = solveElectronic(psu.components, psu.wires, { dt: 0, simTime: 0.125 });
    for (let i = 0; i < 12; i++) {
      psuRes = solveElectronic(psu.components, psu.wires, {
        dt: 0.02,
        simTime: 0.05 + i * 0.02,
        capVoltages: capV,
      });
      capV = psuRes.nextCapVoltages;
    }
    expect(psuRes.shortCircuit).toBe(false);
    expectClose(psuRes.compStates.get("c4")!.voltageDrop, 5.0, 0.35);

    // Timer 555 astable toggles HIGH then LOW
    const tPreset = ELECTRONIC_PRESETS.find((p) => p.id === "timer-555-led")!;
    const tHigh = solveElectronic(tPreset.components, tPreset.wires, { simTime: 0.1 });
    const tLow = solveElectronic(tPreset.components, tPreset.wires, { simTime: 0.4 });
    expect(tHigh.compStates.get("c2")!.energized).toBe(true);
    expect(tHigh.compStates.get("c4")!.brightness!).toBeGreaterThan(0.5);
    expect(tLow.compStates.get("c2")!.energized).toBe(false);
    expectClose(tLow.compStates.get("c4")!.current, 0, 1e-4);
  });

  it("Electronic Analisis: DC Sweep, Thevenin/Norton Ekivalen & Subcircuit", () => {
    // Pembagi tegangan 10V dengan R1=1kΩ, R2=1kΩ -> Vth = 5V, Rth = 500Ω, In = 10mA
    const divComps: CircuitComponent[] = [
      { id: "v1", mode: "electronic", type: "dc-source", label: "V1", x: 100, y: 200, props: { voltage: 10 } },
      { id: "r1", mode: "electronic", type: "resistor", label: "R1", x: 240, y: 120, props: { resistance: 1000 } },
      { id: "r2", mode: "electronic", type: "resistor", label: "R2", x: 360, y: 200, props: { resistance: 1000 } },
      { id: "g1", mode: "electronic", type: "ground", label: "GND", x: 100, y: 300, props: {} },
    ];
    const divWires: Wire[] = [
      { id: "w1", fromComp: "v1", fromPin: "pos", toComp: "r1", toPin: "a" },
      { id: "w2", fromComp: "r1", fromPin: "b", toComp: "r2", toPin: "a" },
      { id: "w3", fromComp: "r2", fromPin: "b", toComp: "v1", toPin: "neg" },
      { id: "w4", fromComp: "v1", fromPin: "neg", toComp: "g1", toPin: "gnd" },
    ];

    const thev = computeTheveninNorton(
      divComps,
      divWires,
      { compId: "r2", pinName: "a" },
      { compId: "r2", pinName: "b" }
    );
    expect(thev).not.toBeNull();
    expectClose(thev!.vTh, 5.0, 0.05);
    expectClose(thev!.rTh!, 500, 5);
    expectClose(thev!.iNorton!, 0.01, 2e-4);

    const sweep = computeDcSweep(divComps, divWires, {
      sourceId: "v1",
      targetId: "r2",
      minVal: 0,
      maxVal: 12,
      steps: 13,
    });
    expect(sweep).not.toBeNull();
    expect(sweep!.points.length).toBe(13);
    expectClose(sweep!.points[sweep!.points.length - 1].vOut, 6.0, 0.05);

    // Bungkus R1 & R2 menjadi Custom IC lalu simulasi + bongkar kembali
    const sub = buildSubcircuitFromSelection("electronic", "DividerIC", ["r1", "r2"], divComps, divWires);
    expect(sub).not.toBeNull();
    const subSol = solveElectronic(sub!.nextComponents, sub!.nextWires);
    expect(subSol.shortCircuit).toBe(false);
    expectClose(subSol.compStates.get(sub!.instanceComp.id)!.power, 0.05, 2e-3);

    const unpacked = unpackSubcircuit(sub!.instanceComp, sub!.nextComponents, sub!.nextWires);
    expect(unpacked).not.toBeNull();
    const unpackedSol = solveElectronic(unpacked!.nextComponents, unpacked!.nextWires);
    expectClose(unpackedSol.totalPower, 0.05, 2e-3);
  });
});
