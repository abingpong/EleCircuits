import {
  computeLdrResistance,
  computeThermistorResistance,
  formatSI,
} from "../../engine/electronicSolver";
import type {
  CircuitComponent,
  CircuitMode,
  ElectronicCompState,
  TheveninNortonResult,
} from "../../types/circuit";

interface FormulaCardProps {
  activeMode: CircuitMode;
  comp: CircuitComponent;
  elecState?: ElectronicCompState;
  components: CircuitComponent[];
}

interface FormulaContent {
  formula: string;
  calc: string;
  tip?: string;
  warn?: string;
}

function recommendPowerRating(watts: number): string {
  const req = watts * 1.5;
  if (req <= 0.25) return "¼ W (0,25 W)";
  if (req <= 0.5) return "½ W (0,5 W)";
  if (req <= 1) return "1 W";
  if (req <= 2) return "2 W";
  if (req <= 5) return "5 W (keramik/semen)";
  return "≥ 10 W (daya besar)";
}

function getActiveAcFreq(components: CircuitComponent[]): number {
  const ac = components.find((c) => c.type === "ac-source");
  return ac ? Math.max(0.1, Number(ac.props.freq) || 1) : 50;
}

function buildElectronicFormula(
  comp: CircuitComponent,
  st: ElectronicCompState | undefined,
  components: CircuitComponent[]
): FormulaContent | null {
  const p = comp.props || {};
  const v = st?.voltageDrop ?? 0;
  const i = st?.current ?? 0;
  const pow = st?.power ?? 0;

  switch (comp.type) {
    case "resistor":
    case "lamp": {
      const r = Math.max(0.01, Number(p.resistance ?? 330));
      return {
        formula: "V = I × R  ·  P = V × I = I² × R",
        calc: `${formatSI(v, "V")} / ${formatSI(r, "Ω")} = ${formatSI(Math.abs(i), "A")} · P = ${formatSI(pow, "W")}`,
        tip: `Saran rating komponen (margin 1,5×): ${recommendPowerRating(pow)}.`,
        warn: st?.overpower
          ? `Disipasi ${formatSI(pow, "W")} melebihi rating ${formatSI(st.ratedPower ?? 0.25, "W")}!`
          : undefined,
      };
    }
    case "potentiometer": {
      const r = Number(p.resistance ?? 1000);
      const w = Number(p.wiper ?? 50);
      return {
        formula: "R₁ = R × (w%), R₂ = R × (1 − w%)  ·  V_w ≈ V_in × R₂ / (R₁ + R₂)",
        calc: `R = ${formatSI(r, "Ω")}, wiper = ${w}% → V_wiper = ${formatSI(st?.wiperVoltage ?? 0, "V")}`,
      };
    }
    case "capacitor": {
      const c = Math.max(1e-12, Number(p.capacitance ?? 100e-6));
      const vc = st?.capVoltage ?? v;
      const eJ = 0.5 * c * vc * vc;
      const f = getActiveAcFreq(components);
      const xc = 1 / (2 * Math.PI * f * c);
      return {
        formula: "E = ½ × C × V²  ·  Xc = 1 / (2π f C)",
        calc: `E = ${formatSI(eJ, "J")} pada ${formatSI(vc, "V")} · Xc(@${f} Hz) = ${formatSI(xc, "Ω")}`,
      };
    }
    case "inductor": {
      const l = Math.max(1e-9, Number(p.inductance ?? 0.1));
      const il = st?.indCurrent ?? i;
      const eJ = 0.5 * l * il * il;
      const f = getActiveAcFreq(components);
      const xl = 2 * Math.PI * f * l;
      return {
        formula: "E = ½ × L × I²  ·  XL = 2π f L",
        calc: `E = ${formatSI(eJ, "J")} pada ${formatSI(il, "A")} · XL(@${f} Hz) = ${formatSI(xl, "Ω")}`,
      };
    }
    case "led": {
      const vf = Number(p.forwardVoltage ?? 2.0);
      const iMax = Number(p.maxCurrent ?? 0.03);
      return {
        formula: "R_seri = (V_s − V_f) / I_LED",
        calc: `V_f = ${formatSI(vf, "V")} · I_saat_ini = ${formatSI(Math.abs(i), "A")} (maks ${formatSI(iMax, "A")})`,
        warn: st?.overcurrent
          ? "Arus LED berlebih! Tambahkan atau perbesar resistor seri pembatas arus."
          : undefined,
      };
    }
    case "diode":
      return {
        formula: "Konduksi saat V_AK ≥ V_f (bias maju); menahan arus saat V_AK < V_f",
        calc: `V_f = ${formatSI(Number(p.forwardVoltage ?? 0.7), "V")} · Arus = ${formatSI(Math.abs(i), "A")}`,
      };
    case "zener":
      return {
        formula: "Bias maju di V_f (~0,7 V); regulasi breakdown balik stabil di V_z",
        calc: `V_z = ${formatSI(Number(p.zenerVoltage ?? 5.1), "V")} · Kondisi: ${st?.region || "—"}`,
      };
    case "dc-source":
      return {
        formula: "P_suplai = V_sumber × I_keluar",
        calc: `${formatSI(Number(p.voltage ?? 9), "V")} × ${formatSI(Math.abs(i), "A")} = ${formatSI(pow, "W")}`,
      };
    case "ac-source": {
      const amp = Number(p.amplitude ?? 9);
      const wf = p.waveform || "sine";
      const vrms = wf === "square" ? amp : wf === "triangle" ? amp / Math.sqrt(3) : amp / Math.SQRT2;
      return {
        formula: "V_rms = V_p / √2 (sinus)  ·  V_pp = 2 × V_p",
        calc: `V_p = ${formatSI(amp, "V")} · V_rms ≈ ${formatSI(vrms, "V")} · V_pp = ${formatSI(2 * amp, "V")}`,
      };
    }
    case "npn":
      return {
        formula: "Aktif: I_C = β × I_B (saat V_BE ≥ V_BE(on))  ·  I_E = I_C + I_B",
        calc: `β = ${p.beta ?? 100} · Region: ${st?.region || "—"} · I_C = ${formatSI(Math.abs(i), "A")}`,
      };
    case "nmos":
      return {
        formula: "Aktif saat V_GS > V_th; R_DS(on) menentukan jatuh tegangan Drain–Source",
        calc: `V_th = ${p.vth ?? 2} V · R_DS(on) = ${formatSI(p.rdsOn ?? 0.5, "Ω")} · ${st?.region || "—"}`,
      };
    case "opamp":
      return {
        formula: "V_out = clamp(A_v × (V+ − V−), ±V_sat)",
        calc: `A_v = ${p.gain ?? 1000} · V_sat = ±${p.vSat ?? 12} V · V_out = ${formatSI(v, "V")}`,
      };
    case "fuse":
      return {
        formula: "Memutus rangkaian jika |I| > I_maks",
        calc: `Batas = ${formatSI(p.maxCurrent ?? 0.5, "A")} · Arus = ${formatSI(Math.abs(i), "A")}`,
        warn: p.blown || st?.blown ? "Sekering telah putus! Klik Pulihkan Sekering setelah memperbaiki beban." : undefined,
      };
    case "ldr": {
      const rLdr = computeLdrResistance(p.lightLevel);
      return {
        formula: "R_LDR menurun eksponensial saat intensitas cahaya (%) naik",
        calc: `Cahaya ${p.lightLevel ?? 50}% → R_LDR ≈ ${formatSI(rLdr, "Ω")}`,
      };
    }
    case "thermistor": {
      const rNtc = computeThermistorResistance(p.temperature, p.resistance);
      return {
        formula: "R(T) = R₂₅ × exp(β × (1/T − 1/298,15 K))  (β = 3950 K)",
        calc: `Suhu ${p.temperature ?? 25}°C → R_NTC ≈ ${formatSI(rNtc, "Ω")}`,
      };
    }
    case "regulator-7805":
      return {
        formula: "V_out stabil jika V_in ≥ V_out + V_dropout",
        calc: `Target ${formatSI(p.vOut ?? 5, "V")} · Dropout ${formatSI(p.dropout ?? 2, "V")} · ${st?.region || "—"}`,
      };
    case "transformer": {
      const n = Number(p.turnsRatio ?? 0.5);
      return {
        formula: "V_s / V_p = N_s / N_p = n",
        calc: `Rasio n = ${n} → V_sekunder ≈ ${formatSI(v, "V")}`,
      };
    }
    case "timer-555":
      return {
        formula: "Astable: f = 1 / T  ·  Duty = t_HIGH / T",
        calc: `Mode ${p.timerMode === "monostable" ? "Monostable" : `Astable ${p.freq ?? 2} Hz (${p.duty ?? 50}%)`}`,
      };
    case "dc-motor":
      return {
        formula: "Kecepatan sudut ω ∝ V_armatur · Arah putar mengikuti polaritas tegangan",
        calc: `RPM ≈ ${Math.round(st?.rpm ?? 0)} RPM · Kondisi: ${st?.region || "Berhenti"}`,
      };
    default:
      return null;
  }
}

const LOGIC_FORMULAS: Record<string, { formula: string; note: string }> = {
  and: { formula: "Y = A · B", note: "Bernilai 1 hanya jika semua input 1." },
  and3: { formula: "Y = A · B · C", note: "Bernilai 1 jika A, B, dan C semuanya 1." },
  or: { formula: "Y = A + B", note: "Bernilai 1 jika minimal satu input 1." },
  or3: { formula: "Y = A + B + C", note: "Bernilai 1 jika minimal satu dari tiga input 1." },
  not: { formula: "Y = A'", note: "Membalikkan logika input (0 ↔ 1)." },
  nand: { formula: "Y = (A · B)' = A' + B'", note: "Gerbang universal; 0 hanya saat A=1 dan B=1." },
  nor: { formula: "Y = (A + B)' = A' · B'", note: "Gerbang universal; 1 hanya saat semua input 0." },
  xor: { formula: "Y = A ⊕ B = A'B + AB'", note: "Bernilai 1 jika kedua input berbeda." },
  xnor: { formula: "Y = (A ⊕ B)' = AB + A'B'", note: "Bernilai 1 jika kedua input sama (ekuivalensi)." },
  buffer: { formula: "Y = A", note: "Penguat / penyangga level logika tanpa membalik nilai." },
  mux2: { formula: "Y = S'·D0 + S·D1", note: "Memilih D0 saat S=0 atau D1 saat S=1." },
  mux4: { formula: "Y = D[2·S1 + S0]", note: "Memilih salah satu dari 4 kanal data (D0..D3)." },
  "half-adder-ic": { formula: "Sum = A ⊕ B  ·  Cout = A · B", note: "Penjumlahan 2 bit tanpa carry masuk." },
  "full-adder-ic": {
    formula: "Sum = A ⊕ B ⊕ Cin  ·  Cout = AB + Cin(A ⊕ B)",
    note: "Penjumlahan penuh 3 bit (A, B, Cin).",
  },
  "sr-latch": { formula: "Q_next = S + R'·Q  (S=R=1 ditahan)", note: "Memori 1-bit Set/Reset level-triggered." },
  dff: { formula: "Q(t+1) = D  saat sisi naik (↑) CLK", note: "Menyimpan bit D pada setiap rising edge clock." },
  jkff: { formula: "Q(t+1) = J·Q' + K'·Q  saat ↑CLK", note: "J=K=1 melakukan toggle (Q ↔ Q')." },
  counter4: { formula: "Q(t+1) = (Q + 1) mod 16  saat ↑CLK", note: "Pencacah biner sinkron 4-bit (0..15)." },
  "shift-reg4": { formula: "Q3..Q0 geser kanan setiap ↑CLK; Q3 ← D_in", note: "Register geser serial-in 4-bit." },
  "bcd-decoder": { formula: "Segmen a..g aktif untuk digit BCD 0–9", note: "Konversi biner 4-bit ke pola 7-segmen." },
  decoder3to8: { formula: "Y[k] = 1 jika (A2A1A0)₂ = k", note: "Mengaktifkan tepat 1 dari 8 saluran output." },
  comparator4: { formula: "Bandingkan A[3..0] vs B[3..0] → GT, EQ, LT", note: "Menentukan A > B, A = B, atau A < B." },
  alu4: { formula: "OP 0..7: ADD, SUB, AND, OR, XOR, NOT A, SHL, SHR", note: "Unit aritmatika & logika 4-bit dengan Carry/Zero." },
};

export function FormulaCard({ activeMode, comp, elecState, components }: FormulaCardProps) {
  const content: FormulaContent | null =
    activeMode === "electronic"
      ? buildElectronicFormula(comp, elecState, components)
      : LOGIC_FORMULAS[comp.type]
        ? {
            formula: LOGIC_FORMULAS[comp.type].formula,
            calc: LOGIC_FORMULAS[comp.type].note,
          }
        : null;

  if (!content) return null;

  return (
    <div className="formula-card">
      <h4>Rumus &amp; Penjelasan</h4>
      <code className="formula-eq mono">{content.formula}</code>
      <p className="formula-calc">{content.calc}</p>
      {content.tip ? <p className="formula-tip">{content.tip}</p> : null}
      {content.warn ? <p className="formula-warn">{content.warn}</p> : null}
    </div>
  );
}

export function TheveninFormulaNote({ res }: { res: TheveninNortonResult }) {
  const pMax =
    res.rTh !== null && res.rTh > 1e-4 ? (res.vTh * res.vTh) / (4 * res.rTh) : null;
  return (
    <div className="formula-card" style={{ marginTop: "0.5rem" }}>
      <h4>Rumus Ekivalen &amp; Transfer Daya Maks</h4>
      <code className="formula-eq mono">
        I_N = V_Th / R_Th · P_maks = V_Th² / (4·R_Th)
      </code>
      <p className="formula-calc">
        {pMax !== null
          ? `Beban optimal R_L = R_Th (${formatSI(res.rTh!, "Ω")}) → P_maks = ${formatSI(pMax, "W")}`
          : "Hubungkan beban ke titik A–B untuk melihat pembagian daya."}
      </p>
    </div>
  );
}
