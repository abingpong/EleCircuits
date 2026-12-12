import { describe, expect, it } from "vitest";
import {
  GATES,
  analyzeBooleanOutputs,
  createsLoop,
  generateTruthTable,
  simulateLogic,
  stepSequentialComponents,
} from "../logicSolver";
import { buildSubcircuitFromSelection, unpackSubcircuit } from "../subcircuit";
import { LOGIC_PRESETS } from "../symbols";
import { translateAuthError } from "../../lib/authService";
import { decodeSharedCircuit, encodeSharedCircuit } from "../../lib/shareCircuit";
import type { CircuitComponent, Wire } from "../../types/circuit";

describe("Logic Solver & Auth Helpers", () => {
  it("LogicSim: semua 8 gerbang sesuai tabel kebenaran", () => {
    const expected: Record<string, number[]> = {
      and: [0, 0, 0, 1],
      or: [0, 1, 1, 1],
      nand: [1, 1, 1, 0],
      nor: [1, 0, 0, 0],
      xor: [0, 1, 1, 0],
      xnor: [1, 0, 0, 1],
    };
    for (const [type, rows] of Object.entries(expected)) {
      const got: number[] = [];
      for (const a of [0, 1]) {
        for (const b of [0, 1]) got.push(GATES[type].evaluate(a, b));
      }
      expect(got).toEqual(rows);
    }
    expect(GATES.not.evaluate(0, 0)).toBe(1);
    expect(GATES.not.evaluate(1, 0)).toBe(0);
    expect(GATES.buffer.evaluate(1, 0)).toBe(1);
  });

  it("LogicSim: Half Adder 4 kombinasi input", () => {
    const cases: Array<[number, number, number, number]> = [
      [0, 0, 0, 0],
      [0, 1, 1, 0],
      [1, 0, 1, 0],
      [1, 1, 0, 1],
    ];
    for (const [a, b, sum, carry] of cases) {
      const preset = structuredClone(LOGIC_PRESETS.find((p) => p.id === "half-adder")!);
      preset.components.find((c) => c.id === "l1")!.props.value = a;
      preset.components.find((c) => c.id === "l2")!.props.value = b;
      const res = simulateLogic(preset.components, preset.wires);
      expect(res.compValues.get("l5")).toBe(sum);
      expect(res.compValues.get("l6")).toBe(carry);
      expect(res.inputs.length).toBe(2);
      expect(res.outputs.length).toBe(2);
    }
  });

  it("LogicSim: createsLoop mendeteksi loop kabel", () => {
    const wires: Wire[] = [
      { id: "w1", fromComp: "a", fromPin: "out", toComp: "b", toPin: "a" },
      { id: "w2", fromComp: "b", fromPin: "out", toComp: "c", toPin: "a" },
    ];
    expect(createsLoop(wires, "c", "a")).toBe(true);
    expect(createsLoop(wires, "a", "c")).toBe(false);
  });

  it("translateAuthError memetakan kode error Firebase ke Bahasa Indonesia", () => {
    expect(translateAuthError({ code: "auth/invalid-email" })).toBe("Format email tidak valid.");
    expect(translateAuthError({ code: "auth/weak-password" })).toBe("Kata sandi minimal 6 karakter.");
    expect(translateAuthError({ message: "Custom error" })).toBe("Custom error");
  });

  it("LogicSim: MUX 2:1 memilih D0 saat S=0 dan D1 saat S=1", () => {
    const preset = structuredClone(LOGIC_PRESETS.find((p) => p.id === "mux-selector")!);
    const res0 = simulateLogic(preset.components, preset.wires);
    expect(res0.compValues.get("l5")).toBe(1);

    preset.components.find((c) => c.id === "l3")!.props.value = 1;
    const res1 = simulateLogic(preset.components, preset.wires);
    expect(res1.compValues.get("l5")).toBe(0);
  });

  it("LogicSim: AND 3-In, OR 3-In, Half Adder IC, dan 7-Segmen Hex", () => {
    const comps: CircuitComponent[] = [
      { id: "h", mode: "logic", type: "high", x: 0, y: 0, props: {} },
      { id: "l", mode: "logic", type: "low", x: 0, y: 0, props: {} },
      { id: "a3", mode: "logic", type: "and3", x: 0, y: 0, props: {} },
      { id: "o3", mode: "logic", type: "or3", x: 0, y: 0, props: {} },
      { id: "ha", mode: "logic", type: "half-adder-ic", x: 0, y: 0, props: {} },
      { id: "hx", mode: "logic", type: "hex-display", label: "HEX", x: 0, y: 0, props: {} },
    ];
    const wires: Wire[] = [
      { id: "w1", fromComp: "h", fromPin: "out", toComp: "a3", toPin: "a" },
      { id: "w2", fromComp: "h", fromPin: "out", toComp: "a3", toPin: "b" },
      { id: "w3", fromComp: "l", fromPin: "out", toComp: "a3", toPin: "c" },
      { id: "w4", fromComp: "l", fromPin: "out", toComp: "o3", toPin: "a" },
      { id: "w5", fromComp: "l", fromPin: "out", toComp: "o3", toPin: "b" },
      { id: "w6", fromComp: "h", fromPin: "out", toComp: "o3", toPin: "c" },
      { id: "w7", fromComp: "h", fromPin: "out", toComp: "ha", toPin: "a" },
      { id: "w8", fromComp: "h", fromPin: "out", toComp: "ha", toPin: "b" },
      // Hex input: 1010 = 0xA (10)
      { id: "w9", fromComp: "h", fromPin: "out", toComp: "hx", toPin: "d3" },
      { id: "w10", fromComp: "l", fromPin: "out", toComp: "hx", toPin: "d2" },
      { id: "w11", fromComp: "h", fromPin: "out", toComp: "hx", toPin: "d1" },
      { id: "w12", fromComp: "l", fromPin: "out", toComp: "hx", toPin: "d0" },
    ];
    const res = simulateLogic(comps, wires);
    expect(res.compValues.get("a3")).toBe(0);
    expect(res.compValues.get("o3")).toBe(1);
    expect(res.pinValues.get("ha:sum")).toBe(0);
    expect(res.pinValues.get("ha:cout")).toBe(1);
    expect(res.outputs.find((o) => o.id === "hx")?.displayText).toBe("0xA (10)");
  });

  it("LogicSim: D Flip-Flop, JK Flip-Flop, Counter 4-Bit & umpan balik sekuensial", () => {
    const preset = structuredClone(LOGIC_PRESETS.find((p) => p.id === "binary-counter-hex")!);
    let comps = preset.components;
    const wires = preset.wires;

    // 3 pulsa clock (0->1) menaikkan counter dari 0 menjadi 3
    for (let step = 0; step < 3; step++) {
      comps = comps.map((c) => (c.id === "l1" ? { ...c, props: { ...c.props, value: 1 } } : c));
      comps = stepSequentialComponents(comps, wires).components;
      comps = comps.map((c) => (c.id === "l1" ? { ...c, props: { ...c.props, value: 0 } } : c));
      comps = stepSequentialComponents(comps, wires).components;
    }
    expect(comps.find((c) => c.id === "l3")!.props.count).toBe(3);
    const simAfter = simulateLogic(comps, wires);
    expect(simAfter.outputs.find((o) => o.id === "l4")?.displayText).toBe("0x3 (3)");

    // D Flip-Flop toggle Q' -> D diperbolehkan oleh createsLoop jika components diteruskan
    const dffComps: CircuitComponent[] = [
      { id: "clk", mode: "logic", type: "switch", x: 0, y: 0, props: { value: 0 } },
      { id: "d1", mode: "logic", type: "dff", x: 0, y: 0, props: { q: 0, prevClk: 0 } },
    ];
    const dffWires: Wire[] = [
      { id: "w1", fromComp: "clk", fromPin: "out", toComp: "d1", toPin: "clk" },
      { id: "w2", fromComp: "d1", fromPin: "qn", toComp: "d1", toPin: "d" },
    ];
    expect(createsLoop(dffWires, "d1", "d1", dffComps)).toBe(true);
    // Umpan balik dari gerbang luar ke DFF D tetap sah:
    const fbComps: CircuitComponent[] = [
      { id: "clk", mode: "logic", type: "switch", x: 0, y: 0, props: { value: 0 } },
      { id: "d1", mode: "logic", type: "dff", x: 0, y: 0, props: { q: 0, prevClk: 0 } },
      { id: "inv", mode: "logic", type: "not", x: 0, y: 0, props: {} },
    ];
    const fbWires: Wire[] = [
      { id: "w1", fromComp: "clk", fromPin: "out", toComp: "d1", toPin: "clk" },
      { id: "w2", fromComp: "d1", fromPin: "q", toComp: "inv", toPin: "a" },
    ];
    expect(createsLoop(fbWires, "inv", "d1", fbComps)).toBe(false);

    dffComps[0].props.value = 1;
    const afterEdge1 = stepSequentialComponents(dffComps, dffWires).components;
    expect(afterEdge1.find((c) => c.id === "d1")!.props.q).toBe(1);
  });

  it("LogicSim: generateTruthTable menghasilkan tabel kebenaran lengkap Half Adder", () => {
    const preset = LOGIC_PRESETS.find((p) => p.id === "half-adder")!;
    const tt = generateTruthTable(preset.components, preset.wires);
    expect(tt.inputCols.length).toBe(2);
    expect(tt.outputCols.length).toBe(2);
    expect(tt.rows.length).toBe(4);
    expect(tt.rows.map((r) => [...r.inputs, ...r.outputs])).toEqual([
      [0, 0, "0", "0"],
      [0, 1, "1", "0"],
      [1, 0, "1", "0"],
      [1, 1, "0", "1"],
    ]);
  });

  it("LogicSim: Full Adder IC, MUX 4:1, Dekoder BCD & Shift Register 4-Bit", () => {
    const comps: CircuitComponent[] = [
      { id: "h", mode: "logic", type: "high", x: 0, y: 0, props: {} },
      { id: "l", mode: "logic", type: "low", x: 0, y: 0, props: {} },
      { id: "fa", mode: "logic", type: "full-adder-ic", x: 0, y: 0, props: {} },
      { id: "mx", mode: "logic", type: "mux4", x: 0, y: 0, props: {} },
      { id: "bcd", mode: "logic", type: "bcd-decoder", x: 0, y: 0, props: {} },
    ];
    const wires: Wire[] = [
      // FA: 1 + 1 + 1 -> sum=1, cout=1
      { id: "w1", fromComp: "h", fromPin: "out", toComp: "fa", toPin: "a" },
      { id: "w2", fromComp: "h", fromPin: "out", toComp: "fa", toPin: "b" },
      { id: "w3", fromComp: "h", fromPin: "out", toComp: "fa", toPin: "cin" },
      // MUX4: S1=1, S0=0 -> pilih D2=1
      { id: "w4", fromComp: "l", fromPin: "out", toComp: "mx", toPin: "d0" },
      { id: "w5", fromComp: "l", fromPin: "out", toComp: "mx", toPin: "d1" },
      { id: "w6", fromComp: "h", fromPin: "out", toComp: "mx", toPin: "d2" },
      { id: "w7", fromComp: "l", fromPin: "out", toComp: "mx", toPin: "d3" },
      { id: "w8", fromComp: "h", fromPin: "out", toComp: "mx", toPin: "s1" },
      { id: "w9", fromComp: "l", fromPin: "out", toComp: "mx", toPin: "s0" },
      // BCD: 0101 (5) -> a=1, b=0, c=1, d=1, e=0, f=1, g=1
      { id: "w10", fromComp: "l", fromPin: "out", toComp: "bcd", toPin: "d3" },
      { id: "w11", fromComp: "h", fromPin: "out", toComp: "bcd", toPin: "d2" },
      { id: "w12", fromComp: "l", fromPin: "out", toComp: "bcd", toPin: "d1" },
      { id: "w13", fromComp: "h", fromPin: "out", toComp: "bcd", toPin: "d0" },
    ];
    const res = simulateLogic(comps, wires);
    expect(res.pinValues.get("fa:sum")).toBe(1);
    expect(res.pinValues.get("fa:cout")).toBe(1);
    expect(res.compValues.get("mx")).toBe(1);
    expect(res.pinValues.get("bcd:a")).toBe(1);
    expect(res.pinValues.get("bcd:b")).toBe(0);
    expect(res.pinValues.get("bcd:f")).toBe(1);
    expect(res.pinValues.get("bcd:g")).toBe(1);

    // Shift Register 4-bit: masuk bit 1, 0, 1 -> 0b0101 = 5
    const srPreset = structuredClone(LOGIC_PRESETS.find((p) => p.id === "shift-reg-demo")!);
    let srComps = srPreset.components;
    for (const bit of [1, 0, 1] as const) {
      srComps = srComps.map((c) =>
        c.id === "l1"
          ? { ...c, props: { ...c.props, value: bit } }
          : c.id === "l2"
            ? { ...c, props: { ...c.props, value: 1 } }
            : c
      );
      srComps = stepSequentialComponents(srComps, srPreset.wires).components;
      srComps = srComps.map((c) => (c.id === "l2" ? { ...c, props: { ...c.props, value: 0 } } : c));
      srComps = stepSequentialComponents(srComps, srPreset.wires).components;
    }
    expect(srComps.find((c) => c.id === "l4")!.props.count).toBe(5);
  });

  it("LogicSim: analyzeBooleanOutputs menyederhanakan SOP dan membentuk K-Map", () => {
    const preset = LOGIC_PRESETS.find((p) => p.id === "half-adder")!;
    const ba = analyzeBooleanOutputs(preset.components, preset.wires);
    expect(ba.outputs.length).toBe(2);
    expect(ba.outputs[1].expression).toBe("Input_A·Input_B");
    expect(ba.outputs[0].kmap?.cells.flat().map((c) => c.value)).toEqual(["0", "1", "1", "0"]);

    // Rangkaian Y = A (B terabaikan): buffer dari A saja -> SOP sederhana = "A"
    const redComps: CircuitComponent[] = [
      { id: "a", mode: "logic", type: "switch", label: "A", x: 0, y: 0, props: { value: 0 } },
      { id: "b", mode: "logic", type: "switch", label: "B", x: 0, y: 100, props: { value: 0 } },
      { id: "buf", mode: "logic", type: "buffer", x: 100, y: 0, props: {} },
      { id: "out", mode: "logic", type: "probe", label: "Y", x: 200, y: 0, props: {} },
    ];
    const redWires: Wire[] = [
      { id: "w1", fromComp: "a", fromPin: "out", toComp: "buf", toPin: "a" },
      { id: "w2", fromComp: "buf", fromPin: "out", toComp: "out", toPin: "in" },
    ];
    const redBa = analyzeBooleanOutputs(redComps, redWires);
    expect(redBa.outputs[0].expression).toBe("A");
  });

  it("shareCircuit encodeSharedCircuit / decodeSharedCircuit validasi round-trip", () => {
    const preset = LOGIC_PRESETS[0];
    const tok = encodeSharedCircuit({
      name: preset.name,
      mode: "logic",
      components: preset.components,
      wires: preset.wires,
    });
    const decoded = decodeSharedCircuit(tok);
    expect(decoded).not.toBeNull();
    expect(decoded!.mode).toBe("logic");
    expect(decoded!.components.length).toBe(preset.components.length);
    expect(decodeSharedCircuit("invalid-$$$")).toBeNull();
  });

  it("LogicSim: Decoder 3-to-8, Komparator 4-Bit, ALU 4-Bit, LED Bar Graph & Net Label", () => {
    const decPreset = structuredClone(LOGIC_PRESETS.find((p) => p.id === "decoder-bar-demo")!);
    // Default preset inputs: A2=0, A1=1, A0=1 -> Y3=1 (d3=1) -> 0b00001000 = 0x08
    const decRes = simulateLogic(decPreset.components, decPreset.wires);
    expect(decRes.pinValues.get("l5:y3")).toBe(1);
    expect(decRes.pinValues.get("l5:y0")).toBe(0);
    expect(decRes.outputs.find((o) => o.id === "l6")?.displayText).toBe("00001000 (0x08)");

    // ALU preset: default A=0101 (5), B=0011 (3), OP=00 (ADD) -> 8
    const aluPreset = structuredClone(LOGIC_PRESETS.find((p) => p.id === "alu4-demo")!);
    const addRes = simulateLogic(aluPreset.components, aluPreset.wires);
    expect(addRes.outputs.find((o) => o.id === "hex")?.displayText).toBe("0x8 (8)");

    // OP=01 (SUB): 5 - 3 = 2
    aluPreset.components.find((c) => c.id === "op0")!.props.value = 1;
    const subRes = simulateLogic(aluPreset.components, aluPreset.wires);
    expect(subRes.outputs.find((o) => o.id === "hex")?.displayText).toBe("0x2 (2)");

    // Comparator 4-bit (5 > 3) & Net Label bridge
    const cmpNetComps: CircuitComponent[] = [
      { id: "h", mode: "logic", type: "high", x: 0, y: 0, props: {} },
      { id: "l", mode: "logic", type: "low", x: 0, y: 0, props: {} },
      { id: "n1", mode: "logic", type: "net-label", x: 0, y: 0, props: { netName: "BUS_A0" } },
      { id: "n2", mode: "logic", type: "net-label", x: 0, y: 0, props: { netName: "BUS_A0" } },
      { id: "cmp", mode: "logic", type: "comparator4", x: 0, y: 0, props: {} },
    ];
    const cmpNetWires: Wire[] = [
      { id: "w1", fromComp: "h", fromPin: "out", toComp: "n1", toPin: "net" },
      { id: "w2", fromComp: "n2", fromPin: "net", toComp: "cmp", toPin: "a1" },
      { id: "w3", fromComp: "h", fromPin: "out", toComp: "cmp", toPin: "b0" },
    ];
    const cmpRes = simulateLogic(cmpNetComps, cmpNetWires);
    expect(cmpRes.compValues.get("n2")).toBe(1);
    expect(cmpRes.pinValues.get("cmp:gt")).toBe(1); // A=2 > B=1
    expect(cmpRes.pinValues.get("cmp:eq")).toBe(0);
  });

  it("LogicSim: Bungkus Half Adder jadi Custom IC Subcircuit & bongkar kembali", () => {
    const preset = structuredClone(LOGIC_PRESETS.find((p) => p.id === "half-adder")!);
    // Bungkus XOR (l3) & AND (l4) menjadi blok HalfAdderIC
    const built = buildSubcircuitFromSelection("logic", "HalfAdderIC", ["l3", "l4"], preset.components, preset.wires);
    expect(built).not.toBeNull();
    const icSol = simulateLogic(built!.nextComponents, built!.nextWires);
    // Preset input default: A=1, B=0 -> SUM=1, CARRY=0
    expect(icSol.compValues.get("l5")).toBe(1);
    expect(icSol.compValues.get("l6")).toBe(0);

    // Bongkar kembali dan pastikan tetap SUM=1, CARRY=0
    const unpacked = unpackSubcircuit(built!.instanceComp, built!.nextComponents, built!.nextWires);
    expect(unpacked).not.toBeNull();
    const unpackedSol = simulateLogic(unpacked!.nextComponents, unpacked!.nextWires);
    expect(unpackedSol.compValues.get("l5")).toBe(1);
    expect(unpackedSol.compValues.get("l6")).toBe(0);
  });
});
