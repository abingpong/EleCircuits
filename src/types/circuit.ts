export type CircuitMode = "electronic" | "logic";

export type ElectronicComponentType =
  | "dc-source"
  | "ac-source"
  | "current-source"
  | "resistor"
  | "capacitor"
  | "inductor"
  | "potentiometer"
  | "led"
  | "diode"
  | "zener"
  | "npn"
  | "nmos"
  | "opamp"
  | "lamp"
  | "buzzer"
  | "switch"
  | "push-button"
  | "relay"
  | "fuse"
  | "voltmeter"
  | "ammeter"
  | "dc-motor"
  | "ldr"
  | "thermistor"
  | "regulator-7805"
  | "bridge-rectifier"
  | "transformer"
  | "timer-555"
  | "net-label"
  | "note"
  | "subcircuit"
  | "ground";

export type LogicComponentType =
  | "switch"
  | "clock"
  | "high"
  | "low"
  | "and"
  | "and3"
  | "or"
  | "or3"
  | "not"
  | "nand"
  | "nor"
  | "xor"
  | "xnor"
  | "buffer"
  | "mux2"
  | "mux4"
  | "half-adder-ic"
  | "full-adder-ic"
  | "bcd-decoder"
  | "sr-latch"
  | "dff"
  | "jkff"
  | "counter4"
  | "shift-reg4"
  | "lamp"
  | "probe"
  | "decoder3to8"
  | "comparator4"
  | "alu4"
  | "led-bar"
  | "net-label"
  | "note"
  | "subcircuit"
  | "hex-display";

export type ComponentType = ElectronicComponentType | LogicComponentType;

export type LedColorKey = "amber" | "red" | "green" | "blue";
export type AcWaveform = "sine" | "square" | "triangle";

export interface ComponentProps {
  voltage?: number;
  amplitude?: number;
  waveform?: AcWaveform;
  dcOffset?: number;
  current?: number;
  resistance?: number;
  capacitance?: number;
  inductance?: number;
  wiper?: number;
  forwardVoltage?: number;
  zenerVoltage?: number;
  maxCurrent?: number;
  color?: LedColorKey;
  closed?: boolean;
  blown?: boolean;
  muted?: boolean;
  coilResistance?: number;
  pullInVoltage?: number;
  beta?: number;
  vbeOn?: number;
  vth?: number;
  rdsOn?: number;
  gain?: number;
  vSat?: number;
  value?: number;
  freq?: number;
  q?: 0 | 1;
  prevClk?: 0 | 1;
  count?: number;
  maxPower?: number;
  nominalVoltage?: number;
  lightLevel?: number;
  temperature?: number;
  vOut?: number;
  dropout?: number;
  turnsRatio?: number;
  timerMode?: "astable" | "monostable";
  duty?: number;
  netName?: string;
  text?: string;
  noteStyle?: "label" | "box";
  noteWidth?: number;
  noteHeight?: number;
  noteColor?: string;
  subcircuit?: SubcircuitDef;
}

export interface SubcircuitPinMap {
  name: string;
  label: string;
  dir?: "in" | "out" | "bi";
  internalCompId: string;
  internalPinName: string;
}

export interface SubcircuitDef {
  id: string;
  name: string;
  mode: CircuitMode;
  pins: PinDef[];
  pinMap: SubcircuitPinMap[];
  components: CircuitComponent[];
  wires: Wire[];
}

export interface DcSweepPoint {
  x: number;
  vOut: number;
  iOut: number;
  power: number;
}

export interface DcSweepResult {
  sourceId: string;
  sourceLabel: string;
  paramKind: "voltage" | "wiper";
  xUnit: string;
  targetId: string;
  targetLabel: string;
  points: DcSweepPoint[];
}

export interface TheveninNortonResult {
  vTh: number;
  rTh: number | null;
  iNorton: number | null;
  deltaV: number;
  isIdealSource: boolean;
  isOpenCircuit: boolean;
  pinALabel: string;
  pinBLabel: string;
}

export interface PinDef {
  name: string;
  x: number;
  y: number;
  label: string;
  dir?: "in" | "out" | "bi";
  pinIndex?: number;
}

export interface ComponentDef<T extends string = string> {
  type: T;
  mode: CircuitMode;
  category: string;
  name: string;
  prefix: string;
  defaults: ComponentProps;
  pins: PinDef[];
}

export interface CircuitComponent {
  id: string;
  mode: CircuitMode;
  type: string;
  label?: string;
  x: number;
  y: number;
  rotation?: number;
  props: ComponentProps;
}

export interface Wire {
  id: string;
  fromComp: string;
  fromPin: string;
  toComp: string;
  toPin: string;
  color?: string;
}

export type SelectionState =
  | { kind: "comp"; id: string }
  | { kind: "wire"; id: string }
  | null;

export interface PendingPin {
  compId: string;
  pinName: string;
}

export interface WireCurrentInfo {
  current: number;
  absCurrent: number;
  direction: 1 | -1;
}

export interface ElectronicCompState {
  voltageDrop: number;
  current: number;
  power: number;
  conducting: boolean;
  brightness?: number;
  overcurrent?: boolean;
  capVoltage?: number;
  indCurrent?: number;
  wiperVoltage?: number;
  blown?: boolean;
  region?: string;
  extraVoltage?: number;
  energized?: boolean;
  overpower?: boolean;
  ratedPower?: number;
  thermalRatio?: number;
  rpm?: number;
  spinDir?: -1 | 0 | 1;
}

export interface ElectronicSolution {
  nodeVoltages: Map<string, number>;
  wireCurrents: Map<string, WireCurrentInfo>;
  compStates: Map<string, ElectronicCompState>;
  nextCapVoltages: Map<string, number>;
  nextIndCurrents: Map<string, number>;
  warnings: string[];
  totalPower: number;
  suppliedPower: number;
  absorbedPower: number;
  maxCurrent: number;
  shortCircuit: boolean;
  autoGround: boolean;
}

export type LogicBit = 0 | 1 | null;

export interface LogicIOItem {
  id: string;
  label: string;
  type: string;
  value: LogicBit;
  displayText?: string;
}

export interface LogicSolution {
  compValues: Map<string, LogicBit>;
  wireValues: Map<string, LogicBit>;
  pinValues: Map<string, LogicBit>;
  inputs: LogicIOItem[];
  outputs: LogicIOItem[];
}

export interface CircuitPreset {
  id: string;
  name: string;
  components: CircuitComponent[];
  wires: Wire[];
}

export interface SavedCircuit {
  id: string;
  name: string;
  mode: CircuitMode;
  components: CircuitComponent[];
  wires: Wire[];
  ownerName?: string;
  updatedAt?: unknown;
}

export interface ElectronicScopeSample {
  t: number;
  v: number;
  i: number;
  label: string;
  v2?: number;
  label2?: string;
}

export interface LogicScopeSample {
  t: number;
  channels: Array<{ id: string; label: string; value: LogicBit }>;
}

export interface BodePoint {
  freq: number;
  gainDb: number;
  phaseDeg: number;
  magRatio: number;
}

export interface BodeAnalysisResult {
  points: BodePoint[];
  cutoffHz: number | null;
  sourceLabel: string;
  targetLabel: string;
  maxGainDb: number;
}
