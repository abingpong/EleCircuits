import { describe, expect, it } from "vitest";
import { getAccessCounts, isComponentUnlocked } from "../accessTier";
import { ELECTRONIC_PRESETS } from "../symbols";
import {
  decodeSharedCircuitAsync,
  encodeSharedCircuit,
  encodeSharedCircuitCompressed,
  parseCircuitJson,
  serializeCircuitJson,
} from "../../lib/shareCircuit";

describe("Guest Access Tier & Share/JSON Compression", () => {
  it("membatasi komponen lanjutan di Mode Tamu dan membuka semua saat login", () => {
    expect(isComponentUnlocked("electronic", "resistor", false)).toBe(true);
    expect(isComponentUnlocked("electronic", "led", false)).toBe(true);
    expect(isComponentUnlocked("electronic", "opamp", false)).toBe(false);
    expect(isComponentUnlocked("electronic", "timer-555", false)).toBe(false);
    expect(isComponentUnlocked("electronic", "opamp", true)).toBe(true);

    expect(isComponentUnlocked("logic", "and", false)).toBe(true);
    expect(isComponentUnlocked("logic", "alu4", false)).toBe(false);
    expect(isComponentUnlocked("logic", "alu4", true)).toBe(true);

    const elecGuest = getAccessCounts("electronic", false);
    const elecAuth = getAccessCounts("electronic", true);
    expect(elecGuest.unlocked).toBeLessThan(elecGuest.total);
    expect(elecAuth.unlocked).toBe(elecAuth.total);
  });

  it("mengompresi token tautan bagikan dengan z1. dan melakukan roundtrip", async () => {
    const preset = ELECTRONIC_PRESETS[0];
    const payload = {
      name: preset.name,
      mode: "electronic" as const,
      components: preset.components,
      wires: preset.wires,
    };
    const plain = encodeSharedCircuit(payload);
    const compressed = await encodeSharedCircuitCompressed(payload);
    expect(compressed.startsWith("z1.")).toBe(true);
    expect(compressed.length).toBeLessThan(plain.length);

    const decodedNew = await decodeSharedCircuitAsync(compressed);
    expect(decodedNew).not.toBeNull();
    expect(decodedNew!.components.length).toBe(preset.components.length);
    expect(decodedNew!.wires.length).toBe(preset.wires.length);

    const decodedLegacy = await decodeSharedCircuitAsync(plain);
    expect(decodedLegacy).not.toBeNull();
    expect(decodedLegacy!.name).toBe(preset.name);
  });

  it("mengekspor dan mengimpor skematik JSON dengan validasi", () => {
    const preset = ELECTRONIC_PRESETS[0];
    const json = serializeCircuitJson({
      name: "Uji JSON",
      mode: "electronic",
      components: preset.components,
      wires: preset.wires,
    });
    const parsed = parseCircuitJson(json);
    expect(parsed).not.toBeNull();
    expect(parsed!.name).toBe("Uji JSON");
    expect(parsed!.mode).toBe("electronic");
    expect(parsed!.components.length).toBe(preset.components.length);

    expect(parseCircuitJson("{invalid")).toBeNull();
    expect(parseCircuitJson(JSON.stringify({ mode: "unknown", components: [], wires: [] }))).toBeNull();
  });
});
