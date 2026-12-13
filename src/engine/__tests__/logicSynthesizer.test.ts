import { describe, expect, it } from "vitest";
import { generateTruthTable, simulateLogic } from "../logicSolver";
import { synthesizeLogicFromExpression } from "../logicSynthesizer";
import { GRID, getCompPins, getWorldPin } from "../symbols";

describe("Boolean Expression Synthesizer", () => {
  it("mensintesis A*B + !C sesuai tabel kebenaran dan pin di grid 20px", () => {
    const res = synthesizeLogicFromExpression("A*B + !C");
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.variables).toEqual(["A", "B", "C"]);
    for (const c of res.components) {
      for (const p of getCompPins(c)) {
        const wp = getWorldPin(c, p.name);
        expect(wp).not.toBeNull();
        expect(wp!.x % GRID).toBe(0);
        expect(wp!.y % GRID).toBe(0);
      }
    }

    const tt = generateTruthTable(res.components, res.wires);
    expect(tt.rows.length).toBe(8);
    for (const row of tt.rows) {
      const [a, b, c] = row.inputs;
      const expected = (a & b) | (c ? 0 : 1);
      expect(row.outputs[0]).toBe(String(expected));
    }
  });

  it("mendukung perkalian implisit dan apostrof komplemen: A'B + AB' (ekuivalen XOR)", () => {
    const res = synthesizeLogicFromExpression("A'B + AB'");
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const tt = generateTruthTable(res.components, res.wires);
    expect(tt.rows.map((r) => r.outputs[0])).toEqual(["0", "1", "1", "0"]);
  });

  it("mendukung format operator Unicode dari K-Map SOP: A·B' + C", () => {
    const res = synthesizeLogicFromExpression("A·B' + C");
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const tt = generateTruthTable(res.components, res.wires);
    for (const row of tt.rows) {
      const [a, b, c] = row.inputs;
      const expected = (a & (b ? 0 : 1)) | c;
      expect(row.outputs[0]).toBe(String(expected));
    }
  });

  it("mendukung ekspresi XOR & tanda kurung: (A ^ B) & C", () => {
    const res = synthesizeLogicFromExpression("(A ^ B) & C");
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const tt = generateTruthTable(res.components, res.wires);
    for (const row of tt.rows) {
      const [a, b, c] = row.inputs;
      expect(row.outputs[0]).toBe(String((a ^ b) & c));
    }
  });

  it("mendukung konstanta 1 tanpa variabel", () => {
    const res = synthesizeLogicFromExpression("1");
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const sol = simulateLogic(res.components, res.wires);
    const outLamp = res.components.find((c) => c.type === "lamp")!;
    expect(sol.compValues.get(outLamp.id)).toBe(1);
  });

  it("menolak sintaks tidak valid dan >5 variabel", () => {
    expect(synthesizeLogicFromExpression("")).toMatchObject({ ok: false });
    expect(synthesizeLogicFromExpression("A + (B")).toMatchObject({ ok: false });
    expect(synthesizeLogicFromExpression("A + B + C + D + E + F")).toMatchObject({ ok: false });
  });
});
