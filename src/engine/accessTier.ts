import { COMPONENTS } from "./symbols";
import type { CircuitMode } from "../types/circuit";

export const GUEST_ELECTRONIC_TYPES: ReadonlySet<string> = new Set([
  "dc-source",
  "resistor",
  "capacitor",
  "potentiometer",
  "led",
  "diode",
  "lamp",
  "switch",
  "push-button",
  "voltmeter",
  "ammeter",
  "ground",
]);

export const GUEST_LOGIC_TYPES: ReadonlySet<string> = new Set([
  "switch",
  "high",
  "low",
  "and",
  "or",
  "not",
  "nand",
  "nor",
  "xor",
  "lamp",
  "probe",
]);

/** Cek apakah suatu tipe komponen dapat ditambahkan ke kanvas untuk status login saat ini. */
export function isComponentUnlocked(
  mode: CircuitMode,
  type: string,
  isAuthenticated: boolean
): boolean {
  if (isAuthenticated) return true;
  if (mode === "electronic") return GUEST_ELECTRONIC_TYPES.has(type);
  return GUEST_LOGIC_TYPES.has(type);
}

/** Hitung jumlah komponen terbuka dan total komponen (kecuali subcircuit internal) pada suatu mode. */
export function getAccessCounts(
  mode: CircuitMode,
  isAuthenticated: boolean
): { unlocked: number; total: number } {
  const defs = Object.values(COMPONENTS[mode]).filter((d) => d.type !== "subcircuit");
  const total = defs.length;
  if (isAuthenticated) return { unlocked: total, total };
  const unlocked = defs.filter((d) => isComponentUnlocked(mode, d.type, false)).length;
  return { unlocked, total };
}
