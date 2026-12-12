import type { CircuitComponent } from "../types/circuit";

function getThemePalette(isLight: boolean) {
  return isLight
    ? {
        bgCanvas: "#fafafa",
        bgPanel: "#ffffff",
        bgInset: "#f4f4f5",
        gridMinor: "#eceef1",
        gridMajor: "#d4d4d8",
        borderStrong: "rgba(13, 15, 18, 0.25)",
        text: "#0d0f12",
        muted: "#52525b",
        accent: "#0d0f12",
        sigVoltage: "#d97706",
        sigCurrent: "#0284c7",
        sigElectron: "#b45309",
        sigHigh: "#059669",
        sigLow: "#71717a",
        sigError: "#dc2626",
        wireIdle: "#71717a",
      }
    : {
        bgCanvas: "#0d0f12",
        bgPanel: "#15181d",
        bgInset: "#090b0e",
        gridMinor: "#171b22",
        gridMajor: "#242934",
        borderStrong: "rgba(255, 255, 255, 0.2)",
        text: "#f4f4f5",
        muted: "#a1a1aa",
        accent: "#f4f4f5",
        sigVoltage: "#f59e0b",
        sigCurrent: "#38bdf8",
        sigElectron: "#fbbf24",
        sigHigh: "#34d399",
        sigLow: "#71717a",
        sigError: "#f87171",
        wireIdle: "#52525b",
      };
}

function computeBoundingBox(components: CircuitComponent[]) {
  if (components.length === 0) {
    return { minX: -200, minY: -150, width: 400, height: 300 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of components) {
    minX = Math.min(minX, c.x - 80);
    maxX = Math.max(maxX, c.x + 80);
    minY = Math.min(minY, c.y - 75);
    maxY = Math.max(maxY, c.y + 80);
  }
  const pad = 40;
  return {
    minX: Math.round(minX - pad),
    minY: Math.round(minY - pad),
    width: Math.max(360, Math.round(maxX - minX + pad * 2)),
    height: Math.max(260, Math.round(maxY - minY + pad * 2)),
  };
}

export function buildStandaloneSvg(
  svgEl: SVGSVGElement,
  components: CircuitComponent[],
  isLight: boolean
): { svgMarkup: string; width: number; height: number } {
  const pal = getThemePalette(isLight);
  const box = computeBoundingBox(components);
  const clone = svgEl.cloneNode(true) as SVGSVGElement;

  clone.removeAttribute("id");
  clone.removeAttribute("class");
  clone.removeAttribute("tabindex");
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("viewBox", `${box.minX} ${box.minY} ${box.width} ${box.height}`);
  clone.setAttribute("width", String(box.width));
  clone.setAttribute("height", String(box.height));

  const world = clone.querySelector("#world-group");
  if (world) {
    world.removeAttribute("transform");
  }
  const preview = clone.querySelector("#layer-wire-preview");
  preview?.remove();
  const probeLayer = clone.querySelector("#layer-probe");
  probeLayer?.remove();

  // Pastikan latar belakang grid menutupi bounding box ekspor
  const bgGrid = clone.querySelector("#blueprint-grid-bg");
  if (bgGrid) {
    bgGrid.setAttribute("x", String(box.minX));
    bgGrid.setAttribute("y", String(box.minY));
    bgGrid.setAttribute("width", String(box.width));
    bgGrid.setAttribute("height", String(box.height));
  }

  const bgSolid = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bgSolid.setAttribute("x", String(box.minX));
  bgSolid.setAttribute("y", String(box.minY));
  bgSolid.setAttribute("width", String(box.width));
  bgSolid.setAttribute("height", String(box.height));
  bgSolid.setAttribute("fill", pal.bgCanvas);
  const defs = clone.querySelector("defs");
  if (defs && defs.nextSibling) {
    clone.insertBefore(bgSolid, defs.nextSibling);
  } else {
    clone.prepend(bgSolid);
  }

  const styleEl = document.createElementNS("http://www.w3.org/2000/svg", "style");
  styleEl.textContent = `
    .grid-minor-line { stroke: ${pal.gridMinor}; stroke-width: 1; fill: none; }
    .grid-major-line { stroke: ${pal.gridMajor}; stroke-width: 1.25; fill: none; }
    .wire-hit, .bp-switch-hit, .bp-pin-hit, .bp-comp-box { fill: transparent; stroke: none; }
    .wire-base { fill: none; stroke: ${pal.wireIdle}; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
    .wire-flow { fill: none; stroke: ${pal.sigCurrent}; stroke-linecap: round; stroke-linejoin: round; }
    .wire-group.is-electron .wire-flow { stroke: ${pal.sigElectron}; }
    .wire-group[data-logic="1"] .wire-base { stroke: ${pal.sigHigh}; stroke-width: 3; }
    .wire-group[data-logic="1"] .wire-flow { stroke: ${pal.sigHigh}; stroke-dasharray: 5 11; }
    .wire-group[data-logic="0"] .wire-base { stroke: ${pal.sigLow}; }
    .bp-sym { fill: none; stroke: ${pal.text}; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
    .bp-sym .sym-fill { fill: ${pal.text}; stroke: none; }
    .bp-sym .sym-plus { fill: ${pal.sigVoltage}; stroke: none; font: 700 13px monospace; }
    .bp-sym .sym-minus { fill: ${pal.muted}; stroke: none; font: 700 13px monospace; }
    .bp-sym .cap-meter { fill: ${pal.sigVoltage}; stroke: none; }
    .bp-sym .bulb-glow { fill: ${pal.sigVoltage}; stroke: none; }
    .bp-sym .led-emit { stroke: ${pal.sigVoltage}; }
    .bp-sym .led-body { fill: transparent; }
    .bp-sym .logic-fill { fill: ${pal.bgPanel}; }
    .bp-sym .logic-state-text { fill: ${pal.text}; stroke: none; font: 700 14px monospace; }
    .bp-comp[data-logic="1"] .logic-state-text { fill: ${pal.sigHigh}; }
    .bp-comp[data-logic="1"] .logic-lamp-glow { fill: ${pal.sigHigh}; opacity: 0.35; }
    .bp-comp[data-logic="1"] .logic-lamp-core { fill: ${pal.sigHigh}; stroke: ${pal.sigHigh}; }
    .bp-sym .meter-letter { stroke: none; font: 700 13px monospace; }
    .bp-sym .meter-v { fill: ${pal.sigVoltage}; }
    .bp-sym .meter-a { fill: ${pal.sigCurrent}; }
    .bp-sym .fuse-blown { stroke: ${pal.sigError}; }
    .bp-sym .mux-pin-label { fill: ${pal.muted}; stroke: none; font: 600 9px monospace; }
    .bp-sym .hex-housing { fill: ${pal.bgInset}; stroke: ${pal.borderStrong}; stroke-width: 1.8; }
    .bp-sym .hex-seg { stroke: rgba(128,128,128,0.22); stroke-width: 3.4; stroke-linecap: round; }
    .bp-sym .hex-seg.seg-on { stroke: ${pal.sigHigh}; }
    .bp-sym .net-flag { fill: ${pal.bgPanel}; stroke: ${pal.accent}; stroke-width: 1.6; }
    .bp-sym .net-flag.is-high { stroke: ${pal.sigHigh}; }
    .bp-sym .net-flag-text { fill: ${pal.text}; stroke: none; font: 700 9.5px monospace; }
    .bp-sym .note-box-frame { fill: rgba(56,189,248,0.03); stroke-width: 1.5; stroke-dasharray: 6 4; }
    .bp-sym .note-box-header { fill: ${pal.bgPanel}; stroke-width: 1.5; }
    .bp-sym .note-box-title { stroke: none; font: 700 10.5px sans-serif; }
    .bp-sym .note-label-bg { fill: ${pal.bgPanel}; stroke-width: 1.5; }
    .bp-sym .note-text { fill: ${pal.text}; stroke: none; font: 600 10.5px sans-serif; }
    .bp-sym .subcircuit-body { fill: ${pal.bgPanel}; stroke: ${pal.borderStrong}; stroke-width: 1.8; }
    .bp-sym .subcircuit-notch { fill: ${pal.bgCanvas}; stroke: ${pal.borderStrong}; stroke-width: 1.4; }
    .bp-sym .led-bar-seg { fill: rgba(128,128,128,0.18); stroke: ${pal.borderStrong}; stroke-width: 1; }
    .bp-sym .led-bar-seg.is-on { fill: ${pal.sigHigh}; stroke: ${pal.sigHigh}; }
    .bp-label { fill: ${pal.text}; font: 600 11px monospace; }
    .bp-value { fill: ${pal.muted}; font: 500 10.5px monospace; }
    .bp-readout { fill: ${pal.sigCurrent}; font: 600 10.5px monospace; }
    .bp-readout.is-voltage { fill: ${pal.sigVoltage}; }
    .bp-pin-dot { fill: ${pal.bgCanvas}; stroke: ${pal.accent}; stroke-width: 2; }
    .bp-pin.is-high .bp-pin-dot { fill: ${pal.sigHigh}; stroke: ${pal.sigHigh}; }
  `;
  clone.prepend(styleEl);

  const serializer = new XMLSerializer();
  return { svgMarkup: serializer.serializeToString(clone), width: box.width, height: box.height };
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function exportSchematicSvg(
  svgEl: SVGSVGElement,
  components: CircuitComponent[],
  isLight: boolean,
  filename = "skematik-elecircuits.svg"
): void {
  const { svgMarkup } = buildStandaloneSvg(svgEl, components, isLight);
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportSchematicPng(
  svgEl: SVGSVGElement,
  components: CircuitComponent[],
  isLight: boolean,
  filename = "skematik-elecircuits.png"
): Promise<void> {
  const { svgMarkup, width, height } = buildStandaloneSvg(svgEl, components, isLight);
  const scale = 2;
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(blob);

  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Gagal merender gambar PNG."));
      img.src = svgUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D tidak tersedia.");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);
    const pngUrl = canvas.toDataURL("image/png");
    triggerDownload(pngUrl, filename);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
