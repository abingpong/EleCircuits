import type { CircuitComponent, CircuitMode, Wire } from "../types/circuit";

export interface SharedCircuitPayload {
  name?: string;
  mode: CircuitMode;
  components: CircuitComponent[];
  wires: Wire[];
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(token: string): Uint8Array {
  const b64 = token.replace(/-/g, "+").replace(/_/g, "/");
  const pad = (4 - (b64.length % 4)) % 4;
  const padded = b64 + "=".repeat(pad);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function encodeSharedCircuit(payload: SharedCircuitPayload): string {
  const clean: SharedCircuitPayload = {
    name: payload.name ? String(payload.name).slice(0, 80) : undefined,
    mode: payload.mode === "logic" ? "logic" : "electronic",
    components: payload.components.slice(0, 120),
    wires: payload.wires.slice(0, 300),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(clean));
  return toBase64Url(bytes);
}

export function decodeSharedCircuit(token: string): SharedCircuitPayload | null {
  try {
    if (!token || token.length > 48000) return null;
    const bytes = fromBase64Url(token.trim());
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<SharedCircuitPayload>;
    if (
      !parsed ||
      (parsed.mode !== "electronic" && parsed.mode !== "logic") ||
      !Array.isArray(parsed.components) ||
      !Array.isArray(parsed.wires) ||
      parsed.components.length > 120 ||
      parsed.wires.length > 300
    ) {
      return null;
    }
    return {
      name: typeof parsed.name === "string" ? parsed.name.slice(0, 80) : "Skematik Bersama",
      mode: parsed.mode,
      components: parsed.components,
      wires: parsed.wires,
    };
  } catch {
    return null;
  }
}
