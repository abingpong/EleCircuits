import type { CircuitComponent, CircuitMode, Wire } from "../types/circuit";

export interface SharedCircuitPayload {
  name?: string;
  mode: CircuitMode;
  components: CircuitComponent[];
  wires: Wire[];
}

const COMPRESSED_PREFIX = "z1.";
const MAX_DECOMPRESSED_BYTES = 250_000;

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

function sanitizePayload(payload: SharedCircuitPayload): SharedCircuitPayload {
  return {
    name: payload.name ? String(payload.name).slice(0, 80) : undefined,
    mode: payload.mode === "logic" ? "logic" : "electronic",
    components: payload.components.slice(0, 120),
    wires: payload.wires.slice(0, 300),
  };
}

function validateParsedPayload(parsed: unknown): SharedCircuitPayload | null {
  if (!parsed || typeof parsed !== "object") return null;
  const p = parsed as Partial<SharedCircuitPayload>;
  if (
    (p.mode !== "electronic" && p.mode !== "logic") ||
    !Array.isArray(p.components) ||
    !Array.isArray(p.wires) ||
    p.components.length > 120 ||
    p.wires.length > 300
  ) {
    return null;
  }

  for (const c of p.components) {
    if (
      !c ||
      typeof c !== "object" ||
      typeof c.id !== "string" ||
      typeof c.type !== "string" ||
      !Number.isFinite(c.x) ||
      !Number.isFinite(c.y)
    ) {
      return null;
    }
  }

  for (const w of p.wires) {
    if (
      !w ||
      typeof w !== "object" ||
      typeof w.id !== "string" ||
      typeof w.fromComp !== "string" ||
      typeof w.fromPin !== "string" ||
      typeof w.toComp !== "string" ||
      typeof w.toPin !== "string"
    ) {
      return null;
    }
  }

  return {
    name: typeof p.name === "string" ? p.name.slice(0, 80) : "Skematik Bersama",
    mode: p.mode,
    components: p.components,
    wires: p.wires,
  };
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  const cs = new CompressionStream("deflate-raw");
  const writer = cs.writable.getWriter();
  await writer.write(new Uint8Array(bytes));
  await writer.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  await writer.write(new Uint8Array(bytes));
  await writer.close();
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_DECOMPRESSED_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const ch of chunks) {
    merged.set(ch, offset);
    offset += ch.byteLength;
  }
  return merged;
}

export function encodeSharedCircuit(payload: SharedCircuitPayload): string {
  const clean = sanitizePayload(payload);
  const bytes = new TextEncoder().encode(JSON.stringify(clean));
  return toBase64Url(bytes);
}

export function decodeSharedCircuit(token: string): SharedCircuitPayload | null {
  try {
    if (!token || token.length > 48000) return null;
    const trimmed = token.trim();
    if (trimmed.startsWith(COMPRESSED_PREFIX)) return null;
    const bytes = fromBase64Url(trimmed);
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return validateParsedPayload(parsed);
  } catch {
    return null;
  }
}

/**
 * Mengkodekan skematik menjadi token URL terkompresi (`z1.<deflate-raw>`),
 * atau fallback ke base64url biasa bila kompresi lebih panjang / tidak tersedia.
 */
export async function encodeSharedCircuitCompressed(
  payload: SharedCircuitPayload
): Promise<string> {
  const clean = sanitizePayload(payload);
  const plainBytes = new TextEncoder().encode(JSON.stringify(clean));
  const plainToken = toBase64Url(plainBytes);
  try {
    const compressed = await deflateRaw(plainBytes);
    if (!compressed) return plainToken;
    const compToken = COMPRESSED_PREFIX + toBase64Url(compressed);
    return compToken.length < plainToken.length ? compToken : plainToken;
  } catch {
    return plainToken;
  }
}

/** Mendekode token skematik baik format terkompresi `z1.` maupun format legacy. */
export async function decodeSharedCircuitAsync(
  token: string
): Promise<SharedCircuitPayload | null> {
  try {
    const trimmed = token.trim();
    if (!trimmed || trimmed.length > 48000) return null;
    if (!trimmed.startsWith(COMPRESSED_PREFIX)) {
      return decodeSharedCircuit(trimmed);
    }
    const rawCompressed = fromBase64Url(trimmed.slice(COMPRESSED_PREFIX.length));
    const inflated = await inflateRaw(rawCompressed);
    if (!inflated) return null;
    const parsed = JSON.parse(new TextDecoder().decode(inflated));
    return validateParsedPayload(parsed);
  } catch {
    return null;
  }
}

/** Mengubah rangkaian menjadi JSON siap ekspor untuk backup atau pengumpulan tugas. */
export function serializeCircuitJson(payload: SharedCircuitPayload): string {
  const clean = sanitizePayload(payload);
  return JSON.stringify(
    {
      version: 1,
      app: "EleCircuits",
      exportedAt: new Date().toISOString(),
      name: clean.name || "Rangkaian EleCircuits",
      mode: clean.mode,
      components: clean.components,
      wires: clean.wires,
    },
    null,
    2
  );
}

/** Mem-parsing dan memvalidasi isi file JSON skematik EleCircuits. */
export function parseCircuitJson(rawText: string): SharedCircuitPayload | null {
  try {
    if (!rawText || rawText.length > 500_000) return null;
    const parsed = JSON.parse(rawText);
    return validateParsedPayload(parsed);
  } catch {
    return null;
  }
}
