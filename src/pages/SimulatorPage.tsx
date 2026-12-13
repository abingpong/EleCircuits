import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { useSearchParams } from "react-router-dom";
import { AuthModal } from "../components/auth/AuthModal";
import { BlueprintCanvas } from "../components/simulator/BlueprintCanvas";
import { InspectorPanel } from "../components/simulator/InspectorPanel";
import { LabReportModal } from "../components/simulator/LabReportModal";
import { OscilloscopePanel } from "../components/simulator/OscilloscopePanel";
import { PalettePanel } from "../components/simulator/PalettePanel";
import { ProjectsModal } from "../components/simulator/ProjectsModal";
import { ShortcutsModal } from "../components/simulator/ShortcutsModal";
import { StatusBar } from "../components/simulator/StatusBar";
import { TopBar } from "../components/simulator/TopBar";
import { TruthTableModal } from "../components/simulator/TruthTableModal";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { isComponentUnlocked } from "../engine/accessTier";
import { useBoardHistory, type BoardSnapshot } from "../hooks/useBoardHistory";
import { loadLocalDraft, useDraftAutosave } from "../hooks/useDraftAutosave";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import {
  deleteCustomICFromCloud,
  listCustomICsFromCloud,
  saveCustomICToCloud,
} from "../lib/authService";
import {
  FLOW_DASH_PERIOD,
  computeFlowMetrics,
  computeTheveninNorton,
  solveElectronic,
} from "../engine/electronicSolver";
import {
  SEQUENTIAL_TYPES,
  createsLoop,
  simulateLogic,
  stepSequentialComponents,
} from "../engine/logicSolver";
import {
  buildSubcircuitFromSelection,
  deleteCustomIC,
  loadCustomICs,
  saveCustomIC,
  unpackSubcircuit,
} from "../engine/subcircuit";
import { exportSchematicPng, exportSchematicSvg } from "../lib/exportSchematic";
import {
  decodeSharedCircuit,
  decodeSharedCircuitAsync,
  encodeSharedCircuitCompressed,
  parseCircuitJson,
  serializeCircuitJson,
} from "../lib/shareCircuit";
import {
  ELECTRONIC_PRESETS,
  GRID,
  LOGIC_PRESETS,
  getCompPins,
  getDef,
  snapToGrid,
} from "../engine/symbols";
import type {
  CircuitComponent,
  CircuitMode,
  ComponentProps,
  ElectronicScopeSample,
  ElectronicSolution,
  LogicScopeSample,
  LogicSolution,
  PendingPin,
  SavedCircuit,
  SelectionState,
  SubcircuitDef,
  Wire,
} from "../types/circuit";

interface BoardState {
  mode: CircuitMode;
  components: CircuitComponent[];
  wires: Wire[];
  panX: number;
  panY: number;
  zoom: number;
  selection: SelectionState;
  multiSelection: string[];
  capVoltages: Map<string, number>;
  indCurrents: Map<string, number>;
  nextSeq: number;
  presetId: string;
  activeProjectId: string | null;
  activeProjectName: string | null;
  isDirty: boolean;
}

function createInitialBoard(mode: CircuitMode, presetId?: string | null): BoardState {
  const presets = mode === "electronic" ? ELECTRONIC_PRESETS : LOGIC_PRESETS;
  const preset =
    (presetId ? presets.find((p) => p.id === presetId) : presets[0]) || presets[0];
  return {
    mode,
    components: structuredClone(preset.components),
    wires: structuredClone(preset.wires),
    panX: 40,
    panY: 20,
    zoom: 1,
    selection: null,
    multiSelection: [],
    capVoltages: new Map(),
    indCurrents: new Map(),
    nextSeq: preset.components.length + 1,
    presetId: preset.id,
    activeProjectId: null,
    activeProjectName: null,
    isDirty: false,
  };
}

function computeFitTransform(
  components: CircuitComponent[],
  rect: DOMRect | undefined
): { panX: number; panY: number; zoom: number } | null {
  if (!rect || rect.width === 0) return null;
  if (components.length === 0) {
    return { panX: 0, panY: 0, zoom: 1 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of components) {
    minX = Math.min(minX, c.x - 60);
    maxX = Math.max(maxX, c.x + 60);
    minY = Math.min(minY, c.y - 50);
    maxY = Math.max(maxY, c.y + 55);
  }
  const bw = Math.max(200, maxX - minX);
  const bh = Math.max(160, maxY - minY);
  const zoom = Math.max(
    0.55,
    Math.min(1.25, Math.min((rect.width - 80) / bw, (rect.height - 80) / bh))
  );
  const panX = rect.width / 2 - ((minX + maxX) / 2) * zoom;
  const panY = rect.height / 2 - ((minY + maxY) / 2) * zoom;
  return { panX, panY, zoom };
}

export default function SimulatorPage() {
  const [searchParams] = useSearchParams();
  const { theme } = useTheme();
  const { user, displayName } = useAuth();
  const isAuthenticated = Boolean(user);

  const shareToken = searchParams.get("share");
  const initialShared = useMemo(() => {
    return shareToken && !shareToken.trim().startsWith("z1.")
      ? decodeSharedCircuit(shareToken)
      : null;
  }, [shareToken]);
  const initialPreset = searchParams.get("preset");
  const initialMode: CircuitMode =
    initialShared?.mode ?? (searchParams.get("mode") === "logic" ? "logic" : "electronic");

  const [restoredFromDraft] = useState<boolean>(() =>
    Boolean(!shareToken && !initialPreset && loadLocalDraft())
  );

  const [activeMode, setActiveMode] = useState<CircuitMode>(initialMode);
  const [boards, setBoards] = useState<Record<CircuitMode, BoardState>>(() => {
    const elec = createInitialBoard(
      "electronic",
      initialMode === "electronic" && !initialShared ? initialPreset : "led-basic"
    );
    const logic = createInitialBoard(
      "logic",
      initialMode === "logic" && !initialShared ? initialPreset : "half-adder"
    );
    if (initialShared) {
      const target = initialShared.mode === "logic" ? logic : elec;
      target.components = structuredClone(initialShared.components);
      target.wires = structuredClone(initialShared.wires);
      target.nextSeq = target.components.length + 1;
      target.presetId = "shared";
      target.activeProjectName = initialShared.name || "Skematik Bersama";
    } else if (!shareToken && !initialPreset) {
      const draft = loadLocalDraft();
      if (draft?.electronic) {
        elec.components = structuredClone(draft.electronic.components);
        elec.wires = structuredClone(draft.electronic.wires);
        elec.nextSeq = elec.components.length + 1;
        elec.presetId = draft.electronic.presetId;
        elec.activeProjectId = draft.electronic.activeProjectId;
        elec.activeProjectName = draft.electronic.activeProjectName;
      }
      if (draft?.logic) {
        logic.components = structuredClone(draft.logic.components);
        logic.wires = structuredClone(draft.logic.wires);
        logic.nextSeq = logic.components.length + 1;
        logic.presetId = draft.logic.presetId;
        logic.activeProjectId = draft.logic.activeProjectId;
        logic.activeProjectName = draft.logic.activeProjectName;
      }
    }
    return { electronic: elec, logic };
  });
  const { histories, setHistories, pushUndoSnapshot } = useBoardHistory();

  const [playing, setPlaying] = useState(true);
  const [electronFlow, setElectronFlow] = useState(false);
  const [flowSpeed, setFlowSpeed] = useState(1);
  const [pendingPin, setPendingPin] = useState<PendingPin | null>(null);
  const [previewPoint, setPreviewPoint] = useState<{ x: number; y: number } | null>(null);
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const [statusText, setStatusText] = useState("Siap.");
  const [isPanning, setIsPanning] = useState(false);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalContext, setAuthModalContext] = useState("");
  const [scopeOpen, setScopeOpen] = useState(false);
  const [scopeFrozen, setScopeFrozen] = useState(false);
  const [scopeCh2Id, setScopeCh2Id] = useState("");
  const [truthTableOpen, setTruthTableOpen] = useState(false);
  const [labReportOpen, setLabReportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [showNodeVoltages, setShowNodeVoltages] = useState(false);
  const [probeMode, setProbeMode] = useState(false);
  const [probePins, setProbePins] = useState<PendingPin[]>([]);
  const [customICs, setCustomICs] = useState<SubcircuitDef[]>(() => loadCustomICs());
  const [marqueeRect, setMarqueeRect] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const paletteSearchRef = useRef<HTMLInputElement | null>(null);

  const [elecEval, setElecEval] = useState<ElectronicSolution | null>(() => {
    const b = boards.electronic;
    return solveElectronic(b.components, b.wires, {
      dt: 0,
      simTime: 0,
      capVoltages: b.capVoltages,
      indCurrents: b.indCurrents,
    });
  });
  const [logicEval, setLogicEval] = useState<LogicSolution | null>(() => {
    const b = boards.logic;
    return simulateLogic(b.components, b.wires);
  });

  const svgRef = useRef<SVGSVGElement | null>(null);
  const wireFlowRefs = useRef<Map<string, SVGPathElement>>(new Map());
  const wirePhaseRef = useRef<Map<string, number>>(new Map());
  const motorRotorRefs = useRef<Map<string, SVGGElement>>(new Map());
  const motorAngleRef = useRef<Map<string, number>>(new Map());
  const clockAccumRef = useRef<number>(0);
  const simTimeRef = useRef<number>(0);
  const fitPendingRef = useRef<boolean>(true);
  const elecSamplesRef = useRef<ElectronicScopeSample[]>([]);
  const logicSamplesRef = useRef<LogicScopeSample[]>([]);
  const scopeSampleAccumRef = useRef<number>(0);
  const clipboardRef = useRef<{
    mode: CircuitMode;
    components: CircuitComponent[];
    wires: Wire[];
  } | null>(null);
  const momentaryIdRef = useRef<string | null>(null);
  const audioRef = useRef<{ ctx: AudioContext; osc: OscillatorNode; gain: GainNode } | null>(null);

  const dragRef = useRef<{
    pointerId: number;
    compId: string;
    startClientX: number;
    startClientY: number;
    basePositions: Map<string, { x: number; y: number }>;
    moved: boolean;
    hitSwitch: boolean;
    hitMomentary: boolean;
    preDragSnapshot: BoardSnapshot;
  } | null>(null);

  const panRef = useRef<{
    kind: "pan" | "marquee";
    pointerId: number;
    startX: number;
    startY: number;
    startWorldX: number;
    startWorldY: number;
    panX: number;
    panY: number;
  } | null>(null);

  const currentBoard = boards[activeMode];

  const evalRef = useRef<{
    activeMode: CircuitMode;
    playing: boolean;
    electronFlow: boolean;
    flowSpeed: number;
    scopeFrozen: boolean;
    scopeCh2Id: string;
    board: BoardState;
    elecEval: ElectronicSolution | null;
    logicEval: LogicSolution | null;
  }>({
    activeMode,
    playing,
    electronFlow,
    flowSpeed,
    scopeFrozen,
    scopeCh2Id,
    board: currentBoard,
    elecEval,
    logicEval,
  });

  evalRef.current = {
    activeMode,
    playing,
    electronFlow,
    flowSpeed,
    scopeFrozen,
    scopeCh2Id,
    board: currentBoard,
    elecEval,
    logicEval,
  };

  useDraftAutosave({
    boards,
    hasUnsavedChanges: boards.electronic.isDirty || boards.logic.isDirty,
    enabled: !shareToken,
  });

  useEffect(() => {
    document.body.className = "sim-page";
    document.title = "Papan Blueprint Simulator — EleCircuits";
    if (initialShared) {
      setStatusText(`Skematik bersama dimuat: ${initialShared.name || "Rangkaian"}`);
    } else if (restoredFromDraft) {
      setStatusText("Draft lokal terakhir dipulihkan.");
    }
  }, [initialShared, restoredFromDraft]);

  // Dekode tautan berbagi terkompresi (`z1.`) secara asinkron
  useEffect(() => {
    if (!shareToken || !shareToken.trim().startsWith("z1.")) return;
    let cancelled = false;
    void decodeSharedCircuitAsync(shareToken).then((shared) => {
      if (cancelled || !shared) return;
      const targetMode: CircuitMode = shared.mode === "logic" ? "logic" : "electronic";
      const comps = structuredClone(shared.components);
      const wires = structuredClone(shared.wires);
      const rect = svgRef.current?.getBoundingClientRect();
      const fit = computeFitTransform(comps, rect) || { panX: 40, panY: 20, zoom: 1 };
      const nextBoard: BoardState = {
        mode: targetMode,
        components: comps,
        wires,
        ...fit,
        selection: null,
        multiSelection: [],
        capVoltages: new Map(),
        indCurrents: new Map(),
        nextSeq: comps.length + 1,
        presetId: "shared",
        activeProjectId: null,
        activeProjectName: shared.name || "Skematik Bersama",
        isDirty: false,
      };
      setBoards((prev) => ({ ...prev, [targetMode]: nextBoard }));
      setActiveMode(targetMode);
      if (targetMode === "electronic") {
        setElecEval(solveElectronic(comps, wires, { dt: 0, simTime: 0 }));
      } else {
        setLogicEval(simulateLogic(comps, wires));
      }
      setStatusText(`Skematik bersama dimuat: ${shared.name || "Rangkaian"}`);
    });
    return () => {
      cancelled = true;
    };
  }, [shareToken]);

  // Sinkronkan Custom IC dari Cloud Firestore ketika user masuk akun
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void listCustomICsFromCloud(user.uid)
      .then((cloudICs) => {
        if (cancelled) return;
        const local = loadCustomICs();
        const mergedMap = new Map<string, SubcircuitDef>();
        for (const ic of cloudICs) mergedMap.set(ic.id, ic);
        for (const ic of local) {
          if (!mergedMap.has(ic.id)) mergedMap.set(ic.id, ic);
        }
        const merged = [...mergedMap.values()].slice(0, 24);
        setCustomICs(merged);
        for (const ic of merged) saveCustomIC(ic);
      })
      .catch(() => {
        // Abaikan kegagalan offline; tetap gunakan cache lokal
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Nada Web Audio untuk Buzzer aktif yang tidak dibisukan
  useEffect(() => {
    const activeBuzzer =
      playing && activeMode === "electronic"
        ? currentBoard.components.find(
            (c) =>
              c.type === "buzzer" &&
              !c.props.muted &&
              elecEval?.compStates.get(c.id)?.energized
          )
        : null;

    if (!activeBuzzer) {
      if (audioRef.current) {
        audioRef.current.gain.gain.setTargetAtTime(0, audioRef.current.ctx.currentTime, 0.02);
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext;
      if (!AudioCtx) return;
      if (!audioRef.current) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.value = activeBuzzer.props.freq ?? 880;
        gain.gain.value = 0;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        audioRef.current = { ctx, osc, gain };
      }
      const { ctx, osc, gain } = audioRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      osc.frequency.setValueAtTime(activeBuzzer.props.freq ?? 880, ctx.currentTime);
      gain.gain.setTargetAtTime(0.035, ctx.currentTime, 0.02);
    } catch {
      // Abaikan jika browser memblokir AudioContext
    }
  }, [playing, activeMode, currentBoard.components, elecEval]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        try {
          audioRef.current.osc.stop();
          void audioRef.current.ctx.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const openAuthForFeature = useCallback((featureLabel: string) => {
    setAuthModalContext(
      `Masuk akun EleCircuits untuk mengakses ${featureLabel}. Mode Tamu tetap bisa dipakai untuk komponen dasar & ekspor lokal.`
    );
    setAuthModalOpen(true);
  }, []);

  const reEvaluateBoard = useCallback((mode: CircuitMode, targetBoard: BoardState, dt = 0) => {
    if (mode === "electronic") {
      const res = solveElectronic(targetBoard.components, targetBoard.wires, {
        dt,
        simTime: simTimeRef.current,
        capVoltages: targetBoard.capVoltages,
        indCurrents: targetBoard.indCurrents,
      });
      setElecEval(res);
      return res;
    }
    const res = simulateLogic(targetBoard.components, targetBoard.wires);
    setLogicEval(res);
    return res;
  }, []);

  const fitToView = useCallback(() => {
    const rect = svgRef.current?.getBoundingClientRect();
    setBoards((prev) => {
      const b = prev[activeMode];
      const next = computeFitTransform(b.components, rect);
      if (!next) return prev;
      return { ...prev, [activeMode]: { ...b, ...next } };
    });
  }, [activeMode]);

  useLayoutEffect(() => {
    if (fitPendingRef.current) {
      fitPendingRef.current = false;
      fitToView();
    }
  }, [activeMode, fitToView]);

  useEffect(() => {
    window.addEventListener("resize", fitToView);
    return () => window.removeEventListener("resize", fitToView);
  }, [fitToView]);

  // Loop simulasi utama (requestAnimationFrame) — animasi dash via SVG ref tanpa React re-render
  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let prevTime = performance.now();
    let rafId = 0;

    const frame = (now: number) => {
      const dt = Math.min((now - prevTime) / 1000, 0.05);
      prevTime = now;

      const cur = evalRef.current;
      if (cur.playing) {
        if (cur.activeMode === "electronic") {
          const simDt = Math.min(dt * cur.flowSpeed, 0.12);
          const hasDynamic = cur.board.components.some(
            (c) =>
              c.type === "capacitor" ||
              c.type === "inductor" ||
              c.type === "ac-source" ||
              c.type === "timer-555" ||
              c.type === "subcircuit"
          );
          let activeEval = cur.elecEval;
          if (hasDynamic && dt > 0) {
            simTimeRef.current += simDt;
            const res = solveElectronic(cur.board.components, cur.board.wires, {
              dt: simDt,
              simTime: simTimeRef.current,
              capVoltages: cur.board.capVoltages,
              indCurrents: cur.board.indCurrents,
            });
            cur.board.capVoltages = res.nextCapVoltages;
            cur.board.indCurrents = res.nextIndCurrents;
            activeEval = res;
            setElecEval(res);
          }

          if (!cur.scopeFrozen && dt > 0) {
            scopeSampleAccumRef.current += dt;
            if (scopeSampleAccumRef.current >= 0.03) {
              scopeSampleAccumRef.current = 0;
              const selId = cur.board.selection?.kind === "comp" ? cur.board.selection.id : null;
              const targetComp =
                (selId
                  ? cur.board.components.find((c) => c.id === selId && c.type !== "ground")
                  : null) ||
                cur.board.components.find((c) =>
                  ["capacitor", "inductor", "voltmeter", "ac-source", "resistor", "led", "dc-source"].includes(
                    c.type
                  )
                );
              if (targetComp && activeEval) {
                const st = activeEval.compStates.get(targetComp.id);
                if (st) {
                  const ch2Comp = cur.scopeCh2Id
                    ? cur.board.components.find((c) => c.id === cur.scopeCh2Id)
                    : undefined;
                  const st2 = ch2Comp ? activeEval.compStates.get(ch2Comp.id) : undefined;
                  const arr = elecSamplesRef.current;
                  arr.push({
                    t: simTimeRef.current,
                    v: st.capVoltage ?? st.voltageDrop,
                    i: st.current,
                    label: targetComp.label || targetComp.type,
                    v2: st2 ? st2.capVoltage ?? st2.voltageDrop : undefined,
                    label2: ch2Comp ? ch2Comp.label || ch2Comp.type : undefined,
                  });
                  if (arr.length > 220) arr.shift();
                }
              }
            }
          }

          const blownIds = cur.board.components
            .filter(
              (c) =>
                c.type === "fuse" &&
                !c.props.blown &&
                activeEval?.compStates.get(c.id)?.overcurrent
            )
            .map((c) => c.id);
          if (blownIds.length > 0) {
            const blownSet = new Set(blownIds);
            setBoards((prev) => {
              const b = prev.electronic;
              const nextComps = b.components.map((c) =>
                blownSet.has(c.id) ? { ...c, props: { ...c.props, blown: true } } : c
              );
              const nextBoard = { ...b, components: nextComps };
              setElecEval(
                solveElectronic(nextComps, b.wires, {
                  dt: 0,
                  simTime: simTimeRef.current,
                  capVoltages: b.capVoltages,
                  indCurrents: b.indCurrents,
                })
              );
              return { ...prev, electronic: nextBoard };
            });
            setStatusText("Sekering putus karena arus berlebih! Klik Reset untuk mengganti.");
          }

          const dirSign = cur.electronFlow ? -1 : 1;
          for (const wire of cur.board.wires) {
            const wc = activeEval?.wireCurrents.get(wire.id);
            const absI = wc?.absCurrent || 0;
            if (absI >= 1e-6 && !reducedMotion) {
              const fm = computeFlowMetrics(absI, cur.flowSpeed);
              const phase = wirePhaseRef.current.get(wire.id) || 0;
              const next = (phase - wc!.direction * dirSign * fm.speed * dt) % FLOW_DASH_PERIOD;
              wirePhaseRef.current.set(wire.id, next);
              const flowEl = wireFlowRefs.current.get(wire.id);
              if (flowEl) flowEl.style.strokeDashoffset = next.toFixed(2);
            }
          }

          if (!reducedMotion && activeEval) {
            for (const comp of cur.board.components) {
              if (comp.type !== "dc-motor") continue;
              const st = activeEval.compStates.get(comp.id);
              const rpm = st?.rpm || 0;
              if (Math.abs(rpm) < 1) continue;
              const rotor = motorRotorRefs.current.get(comp.id);
              if (!rotor) continue;
              const prevAngle = motorAngleRef.current.get(comp.id) || 0;
              const nextAngle = (prevAngle + rpm * 0.45 * dt * cur.flowSpeed) % 360;
              motorAngleRef.current.set(comp.id, nextAngle);
              rotor.setAttribute("transform", `rotate(${nextAngle.toFixed(1)})`);
            }
          }
        } else {
          const clocks = cur.board.components.filter((c) => c.type === "clock");
          let latestLogicEval = cur.logicEval;
          if (clocks.length > 0) {
            clockAccumRef.current += dt * cur.flowSpeed;
            const changedIds = new Map<string, number>();
            for (const clk of clocks) {
              const period = 1 / (2 * Math.max(0.2, clk.props.freq || 1));
              const nextVal = Math.floor(clockAccumRef.current / period) % 2;
              if (clk.props.value !== nextVal) {
                changedIds.set(clk.id, nextVal);
              }
            }
            if (changedIds.size > 0) {
              setBoards((prev) => {
                const b = prev.logic;
                let nextComps = b.components.map((c) =>
                  changedIds.has(c.id)
                    ? { ...c, props: { ...c.props, value: changedIds.get(c.id) } }
                    : c
                );
                const stepped = stepSequentialComponents(nextComps, b.wires);
                nextComps = stepped.components;
                const nextBoard = { ...b, components: nextComps };
                const ev = simulateLogic(nextComps, b.wires);
                latestLogicEval = ev;
                setLogicEval(ev);
                return { ...prev, logic: nextBoard };
              });
            }
          }

          if (!cur.scopeFrozen && dt > 0 && latestLogicEval) {
            scopeSampleAccumRef.current += dt;
            if (scopeSampleAccumRef.current >= 0.04) {
              scopeSampleAccumRef.current = 0;
              const channels = [...latestLogicEval.inputs, ...latestLogicEval.outputs]
                .slice(0, 4)
                .map((ch) => ({ id: ch.id, label: ch.label, value: ch.value }));
              if (channels.length > 0) {
                const arr = logicSamplesRef.current;
                arr.push({ t: clockAccumRef.current, channels });
                if (arr.length > 180) arr.shift();
              }
            }
          }

          if (!reducedMotion) {
            const logicSpeed = 56 * cur.flowSpeed;
            for (const wire of cur.board.wires) {
              if (latestLogicEval?.wireValues.get(wire.id) === 1) {
                const phase = wirePhaseRef.current.get(wire.id) || 0;
                const next = (phase - logicSpeed * dt) % FLOW_DASH_PERIOD;
                wirePhaseRef.current.set(wire.id, next);
                const flowEl = wireFlowRefs.current.get(wire.id);
                if (flowEl) flowEl.style.strokeDashoffset = next.toFixed(2);
              }
            }
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const updateCurrentBoard = useCallback(
    (updater: (b: BoardState) => BoardState, evaluateAfter = false, markDirty = false) => {
      setBoards((prev) => {
        let nextBoard = updater(prev[activeMode]);
        if (markDirty && !nextBoard.isDirty) {
          nextBoard = { ...nextBoard, isDirty: true };
        }
        if (evaluateAfter) {
          if (activeMode === "logic") {
            const stepped = stepSequentialComponents(nextBoard.components, nextBoard.wires);
            if (stepped.changed) {
              nextBoard = { ...nextBoard, components: stepped.components };
            }
          }
          reEvaluateBoard(activeMode, nextBoard, 0);
        }
        return { ...prev, [activeMode]: nextBoard };
      });
    },
    [activeMode, reEvaluateBoard]
  );

  const rotateSelection = useCallback(() => {
    const bCur = evalRef.current.board;
    const sel = bCur.selection;
    if (sel?.kind !== "comp") return;
    const comp = bCur.components.find((c) => c.id === sel.id);
    if (!comp) return;
    pushUndoSnapshot(evalRef.current.activeMode, bCur.components, bCur.wires);
    updateCurrentBoard(
      (b) => ({
        ...b,
        components: b.components.map((c) =>
          c.id === sel.id ? { ...c, rotation: ((c.rotation || 0) + 90) % 360 } : c
        ),
      }),
      false,
      true
    );
    setStatusText((comp.label || "Komponen") + " diputar 90°.");
  }, [pushUndoSnapshot, updateCurrentBoard]);

  const deleteSelection = useCallback(() => {
    const bCur = evalRef.current.board;
    const multiIds = bCur.multiSelection;
    if (multiIds.length > 0) {
      const idSet = new Set(multiIds);
      pushUndoSnapshot(evalRef.current.activeMode, bCur.components, bCur.wires);
      updateCurrentBoard(
        (b) => ({
          ...b,
          components: b.components.filter((c) => !idSet.has(c.id)),
          wires: b.wires.filter((w) => !idSet.has(w.fromComp) && !idSet.has(w.toComp)),
          selection: null,
          multiSelection: [],
        }),
        true,
        true
      );
      setStatusText(`${multiIds.length} komponen dihapus.`);
      setPendingPin(null);
      setPreviewPoint(null);
      return;
    }
    const sel = bCur.selection;
    if (!sel) return;
    pushUndoSnapshot(evalRef.current.activeMode, bCur.components, bCur.wires);
    if (sel.kind === "wire") {
      updateCurrentBoard(
        (b) => ({
          ...b,
          wires: b.wires.filter((w) => w.id !== sel.id),
          selection: null,
        }),
        true,
        true
      );
      setStatusText("Kabel dihapus.");
    } else {
      const comp = bCur.components.find((c) => c.id === sel.id);
      updateCurrentBoard(
        (b) => ({
          ...b,
          components: b.components.filter((c) => c.id !== sel.id),
          wires: b.wires.filter((w) => w.fromComp !== sel.id && w.toComp !== sel.id),
          selection: null,
        }),
        true,
        true
      );
      setStatusText((comp?.label || "Komponen") + " dihapus.");
    }
    setPendingPin(null);
    setPreviewPoint(null);
  }, [pushUndoSnapshot, updateCurrentBoard]);

  const handleUndo = useCallback(() => {
    const mode = evalRef.current.activeMode;
    setHistories((prev) => {
      const h = prev[mode];
      if (h.undo.length === 0) return prev;
      const target = h.undo[h.undo.length - 1];
      const current = evalRef.current.board;
      const redoSnap: BoardSnapshot = {
        components: structuredClone(current.components),
        wires: structuredClone(current.wires),
      };
      const restoredComps = structuredClone(target.components);
      const restoredWires = structuredClone(target.wires);
      setBoards((bp) => {
        const nextBoard: BoardState = {
          ...bp[mode],
          components: restoredComps,
          wires: restoredWires,
          selection: null,
        };
        reEvaluateBoard(mode, nextBoard, 0);
        return { ...bp, [mode]: nextBoard };
      });
      setStatusText("Undo diterapkan.");
      return {
        ...prev,
        [mode]: {
          undo: h.undo.slice(0, -1),
          redo: [...h.redo.slice(-39), redoSnap],
        },
      };
    });
  }, [reEvaluateBoard]);

  const handleRedo = useCallback(() => {
    const mode = evalRef.current.activeMode;
    setHistories((prev) => {
      const h = prev[mode];
      if (h.redo.length === 0) return prev;
      const target = h.redo[h.redo.length - 1];
      const current = evalRef.current.board;
      const undoSnap: BoardSnapshot = {
        components: structuredClone(current.components),
        wires: structuredClone(current.wires),
      };
      const restoredComps = structuredClone(target.components);
      const restoredWires = structuredClone(target.wires);
      setBoards((bp) => {
        const nextBoard: BoardState = {
          ...bp[mode],
          components: restoredComps,
          wires: restoredWires,
          selection: null,
        };
        reEvaluateBoard(mode, nextBoard, 0);
        return { ...bp, [mode]: nextBoard };
      });
      setStatusText("Redo diterapkan.");
      return {
        ...prev,
        [mode]: {
          undo: [...h.undo.slice(-39), undoSnap],
          redo: h.redo.slice(0, -1),
        },
      };
    });
  }, [reEvaluateBoard]);

  const handleCopySelection = useCallback(() => {
    const bCur = evalRef.current.board;
    const ids =
      bCur.multiSelection.length > 0
        ? bCur.multiSelection
        : bCur.selection?.kind === "comp"
          ? [bCur.selection.id]
          : [];
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const copiedComps = bCur.components.filter((c) => idSet.has(c.id));
    const copiedWires = bCur.wires.filter(
      (w) => idSet.has(w.fromComp) && idSet.has(w.toComp)
    );
    clipboardRef.current = {
      mode: evalRef.current.activeMode,
      components: structuredClone(copiedComps),
      wires: structuredClone(copiedWires),
    };
    setStatusText(
      copiedComps.length > 1
        ? `${copiedComps.length} komponen & ${copiedWires.length} kabel disalin.`
        : (copiedComps[0].label || "Komponen") + " disalin (Ctrl+V untuk tempel)."
    );
  }, []);

  const handlePasteClipboard = useCallback(
    (explicitComps?: CircuitComponent[], explicitWires?: Wire[]) => {
      const mode = evalRef.current.activeMode;
      const srcComps =
        explicitComps ||
        (clipboardRef.current?.mode === mode ? clipboardRef.current.components : null);
      const srcWires =
        explicitWires ||
        (clipboardRef.current?.mode === mode ? clipboardRef.current.wires : []);
      if (!srcComps || srcComps.length === 0) return;
      const bCur = evalRef.current.board;
      pushUndoSnapshot(mode, bCur.components, bCur.wires);

      updateCurrentBoard((b) => {
        let seq = b.nextSeq;
        const idMap = new Map<string, string>();
        const stampedComps: CircuitComponent[] = [];
        for (const src of srcComps) {
          const def = getDef(mode, src.type);
          const newId = mode[0] + seq + "_" + Date.now().toString(36).slice(-3);
          idMap.set(src.id, newId);
          stampedComps.push({
            ...structuredClone(src),
            id: newId,
            label: (def?.prefix || "U") + seq,
            x: snapToGrid(src.x + 40),
            y: snapToGrid(src.y + 40),
          });
          seq++;
        }
        const stampedWires: Wire[] = [];
        for (const w of srcWires) {
          const fc = idMap.get(w.fromComp);
          const tc = idMap.get(w.toComp);
          if (!fc || !tc) continue;
          stampedWires.push({
            id: "w" + seq + "_" + Date.now().toString(36).slice(-3),
            fromComp: fc,
            fromPin: w.fromPin,
            toComp: tc,
            toPin: w.toPin,
            color: w.color,
          });
          seq++;
        }
        if (!explicitComps && clipboardRef.current) {
          clipboardRef.current = {
            mode,
            components: structuredClone(stampedComps),
            wires: structuredClone(stampedWires),
          };
        }
        const newIds = stampedComps.map((c) => c.id);
        return {
          ...b,
          nextSeq: seq,
          components: [...b.components, ...stampedComps],
          wires: [...b.wires, ...stampedWires],
          selection: newIds.length === 1 ? { kind: "comp", id: newIds[0] } : null,
          multiSelection: newIds.length > 1 ? newIds : [],
        };
      }, true, true);
      setStatusText(`${srcComps.length} komponen ditempel ke papan.`);
    },
    [pushUndoSnapshot, updateCurrentBoard]
  );

  const handleDuplicateCurrentSelection = useCallback(() => {
    const bCur = evalRef.current.board;
    const ids =
      bCur.multiSelection.length > 0
        ? bCur.multiSelection
        : bCur.selection?.kind === "comp"
          ? [bCur.selection.id]
          : [];
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    handlePasteClipboard(
      bCur.components.filter((c) => idSet.has(c.id)),
      bCur.wires.filter((w) => idSet.has(w.fromComp) && idSet.has(w.toComp))
    );
  }, [handlePasteClipboard]);

  useKeyboardShortcuts({
    activeMode,
    hasSelection: Boolean(currentBoard.selection || currentBoard.multiSelection.length > 0),
    onUndo: handleUndo,
    onRedo: handleRedo,
    onCopy: handleCopySelection,
    onPaste: () => handlePasteClipboard(),
    onDuplicate: handleDuplicateCurrentSelection,
    onSave: () => {
      if (isAuthenticated) setProjectsOpen(true);
      else openAuthForFeature("penyimpanan cloud");
    },
    onTogglePlay: () => {
      setPlaying((p) => {
        const next = !p;
        setStatusText(next ? "Simulasi berjalan." : "Simulasi dijeda.");
        return next;
      });
    },
    onRotate: rotateSelection,
    onToggleProbe: () => {
      setProbeMode((v) => {
        const next = !v;
        setStatusText(
          next
            ? "Mode Probe aktif: klik 2 pin untuk mengukur ΔV & Thevenin/Norton."
            : "Mode Probe dimatikan."
        );
        return next;
      });
    },
    onDelete: deleteSelection,
    onEscape: () => {
      setPendingPin(null);
      setPreviewPoint(null);
      setMarqueeRect(null);
      setProbeMode(false);
      setProbePins([]);
      updateCurrentBoard((b) => ({ ...b, selection: null, multiSelection: [] }));
    },
    onFocusPaletteSearch: () => {
      setPaletteOpen(true);
      window.setTimeout(() => paletteSearchRef.current?.focus(), 0);
    },
    onToggleShortcuts: () => setShortcutsOpen((v) => !v),
  });

  function screenToWorld(clientX: number, clientY: number) {
    const rect = svgRef.current?.getBoundingClientRect();
    const b = evalRef.current.board;
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - b.panX) / b.zoom,
      y: (clientY - rect.top - b.panY) / b.zoom,
    };
  }

  function handleAddComponent(type: string, targetWorldPos?: { x: number; y: number }) {
    const def = getDef(activeMode, type);
    if (!def) return;
    if (!isComponentUnlocked(activeMode, type, isAuthenticated)) {
      openAuthForFeature(def.name);
      return;
    }
    const rect = svgRef.current?.getBoundingClientRect() || { width: 640, height: 480 };
    pushUndoSnapshot(activeMode, currentBoard.components, currentBoard.wires);

    let addedLabel = "";
    updateCurrentBoard(
      (b) => {
        const cx = targetWorldPos
          ? snapToGrid(targetWorldPos.x)
          : snapToGrid((rect.width / 2 - b.panX) / b.zoom);
        const cy = targetWorldPos
          ? snapToGrid(targetWorldPos.y)
          : snapToGrid((rect.height / 2 - b.panY) / b.zoom);
        let x = cx;
        let y = cy;
        if (!targetWorldPos) {
          let step = 0;
          while (
            b.components.some((c) => Math.abs(c.x - x) < 70 && Math.abs(c.y - y) < 55) &&
            step < 30
          ) {
            step++;
            x = snapToGrid(cx + ((step % 4) - 1.5) * 80);
            y = snapToGrid(cy + Math.floor(step / 4) * 80);
          }
        }
        const seq = b.nextSeq;
        const comp: CircuitComponent = {
          id: activeMode[0] + seq + "_" + Date.now().toString(36).slice(-3),
          mode: activeMode,
          type,
          label: def.prefix + seq,
          x,
          y,
          rotation: 0,
          props: structuredClone(def.defaults),
        };
        addedLabel = comp.label || def.name;
        return {
          ...b,
          nextSeq: seq + 1,
          components: [...b.components, comp],
          selection: { kind: "comp", id: comp.id },
        };
      },
      true,
      true
    );

    setPendingPin(null);
    setPreviewPoint(null);
    setPaletteOpen(false);
    setStatusText(
      addedLabel + " ditambahkan. Seret untuk atur posisi atau klik pin untuk menyambung."
    );
  }

  function handleDropComponent(
    payload: { kind: "builtin"; type: string } | { kind: "subcircuit"; id: string },
    clientX: number,
    clientY: number
  ) {
    const world = screenToWorld(clientX, clientY);
    if (payload.kind === "builtin") {
      handleAddComponent(payload.type, world);
      return;
    }
    const ic = modeCustomICs.find((item) => item.id === payload.id);
    if (ic) {
      handleAddCustomIC(ic, world);
    }
  }

  function connectPins(a: PendingPin, bPin: PendingPin) {
    if (a.compId === bPin.compId && a.pinName === bPin.pinName) return;
    const b = evalRef.current.board;

    if (activeMode === "logic") {
      const cA = b.components.find((c) => c.id === a.compId);
      const cB = b.components.find((c) => c.id === bPin.compId);
      const dA = cA ? getCompPins(cA).find((p) => p.name === a.pinName) : null;
      const dB = cB ? getCompPins(cB).find((p) => p.name === bPin.pinName) : null;
      if (!dA || !dB) {
        setStatusText("Pin komponen tidak ditemukan.");
        return;
      }
      let from: PendingPin;
      let to: PendingPin;
      if (dA.dir === "out" && (dB.dir === "in" || dB.dir === "bi")) {
        from = a;
        to = bPin;
      } else if (dB.dir === "out" && (dA.dir === "in" || dA.dir === "bi")) {
        from = bPin;
        to = a;
      } else if (dA.dir === "bi" && dB.dir === "in") {
        from = a;
        to = bPin;
      } else if (dB.dir === "bi" && dA.dir === "in") {
        from = bPin;
        to = a;
      } else {
        setStatusText("Sambungkan pin Output (kanan) ke pin Input (kiri) atau Net Label.");
        return;
      }
      if (createsLoop(b.wires, from.compId, to.compId, b.components)) {
        setStatusText("Sambungan dibatalkan karena membentuk umpan balik kombinasional (loop).");
        return;
      }
      pushUndoSnapshot(activeMode, b.components, b.wires);
      updateCurrentBoard((prev) => {
        const wireId = "w" + prev.nextSeq + "_" + Date.now().toString(36).slice(-3);
        const filtered = prev.wires.filter(
          (w) => !(w.toComp === to.compId && w.toPin === to.pinName)
        );
        const wire: Wire = {
          id: wireId,
          fromComp: from.compId,
          fromPin: from.pinName,
          toComp: to.compId,
          toPin: to.pinName,
        };
        return {
          ...prev,
          nextSeq: prev.nextSeq + 1,
          wires: [...filtered, wire],
          selection: { kind: "wire", id: wire.id },
        };
      }, true, true);
    } else {
      if (a.compId === bPin.compId) {
        setStatusText("Pilih pin dari komponen yang berbeda.");
        return;
      }
      const exists = b.wires.some(
        (w) =>
          (w.fromComp === a.compId &&
            w.fromPin === a.pinName &&
            w.toComp === bPin.compId &&
            w.toPin === bPin.pinName) ||
          (w.toComp === a.compId &&
            w.toPin === a.pinName &&
            w.fromComp === bPin.compId &&
            w.fromPin === bPin.pinName)
      );
      if (exists) {
        setStatusText("Kedua pin tersebut sudah terhubung.");
        return;
      }
      pushUndoSnapshot(activeMode, b.components, b.wires);
      updateCurrentBoard((prev) => {
        const wireId = "w" + prev.nextSeq + "_" + Date.now().toString(36).slice(-3);
        const wire: Wire = {
          id: wireId,
          fromComp: a.compId,
          fromPin: a.pinName,
          toComp: bPin.compId,
          toPin: bPin.pinName,
        };
        return {
          ...prev,
          nextSeq: prev.nextSeq + 1,
          wires: [...prev.wires, wire],
          selection: { kind: "wire", id: wire.id },
        };
      }, true, true);
    }

    setPendingPin(null);
    setPreviewPoint(null);
    setStatusText("Kabel tersambung.");
  }

  function handlePointerDown(event: PointerEvent<SVGSVGElement>) {
    const target = event.target as Element;
    const pinEl = target.closest(".bp-pin") as HTMLElement | null;
    if (pinEl) {
      event.stopPropagation();
      const targetPin: PendingPin = {
        compId: pinEl.dataset.compId || "",
        pinName: pinEl.dataset.pinName || "",
      };
      if (probeMode && activeMode === "electronic") {
        setProbePins((prev) => {
          if (prev.length >= 2) return [targetPin];
          if (prev.length === 1 && prev[0].compId === targetPin.compId && prev[0].pinName === targetPin.pinName) {
            return prev;
          }
          const next = [...prev, targetPin];
          setStatusText(
            next.length === 2
              ? "Probe 2-titik siap: lihat ΔV, Vth, Rth & IN di papan/panel kanan."
              : "Pin Probe A (+) dipilih. Klik pin ke-2 untuk Probe B (−)."
          );
          return next;
        });
        return;
      }
      if (!pendingPin) {
        setPendingPin(targetPin);
        setStatusText("Pilih pin tujuan untuk menyambung kabel (Esc untuk batal).");
      } else if (
        pendingPin.compId === targetPin.compId &&
        pendingPin.pinName === targetPin.pinName
      ) {
        setPendingPin(null);
        setPreviewPoint(null);
        setStatusText("Penyambungan dibatalkan.");
      } else {
        connectPins(pendingPin, targetPin);
      }
      return;
    }

    const wireEl = target.closest(".wire-group") as HTMLElement | null;
    if (wireEl) {
      const wireId = wireEl.dataset.wireId || "";
      updateCurrentBoard((b) => ({ ...b, selection: { kind: "wire", id: wireId } }));
      setPendingPin(null);
      setPreviewPoint(null);
      setStatusText("Kabel dipilih.");
      return;
    }

    const compEl = target.closest(".bp-comp") as HTMLElement | null;
    if (compEl) {
      const compId = compEl.dataset.compId || "";
      const bCur = evalRef.current.board;
      const comp = bCur.components.find((c) => c.id === compId);
      if (!comp) return;

      const hitMomentary = Boolean(target.closest(".bp-momentary-hit"));
      if (hitMomentary && comp.type === "push-button") {
        momentaryIdRef.current = comp.id;
        updateCurrentBoard(
          (b) => ({
            ...b,
            selection: { kind: "comp", id: comp.id },
            multiSelection: [],
            components: b.components.map((c) =>
              c.id === comp.id ? { ...c, props: { ...c.props, closed: true } } : c
            ),
          }),
          true
        );
        setStatusText((comp.label || "Push Button") + " ditekan.");
        svgRef.current?.setPointerCapture(event.pointerId);
        return;
      }

      if (event.shiftKey) {
        updateCurrentBoard((b) => {
          const prevSet = new Set(
            b.multiSelection.length > 0
              ? b.multiSelection
              : b.selection?.kind === "comp"
                ? [b.selection.id]
                : []
          );
          if (prevSet.has(comp.id)) prevSet.delete(comp.id);
          else prevSet.add(comp.id);
          const nextMulti = [...prevSet];
          return {
            ...b,
            multiSelection: nextMulti,
            selection: nextMulti.length === 1 ? { kind: "comp", id: nextMulti[0] } : null,
          };
        });
        return;
      }

      const activeGroupIds = bCur.multiSelection.includes(comp.id)
        ? bCur.multiSelection
        : [comp.id];
      const basePositions = new Map<string, { x: number; y: number }>();
      for (const id of activeGroupIds) {
        const c = bCur.components.find((x) => x.id === id);
        if (c) basePositions.set(id, { x: c.x, y: c.y });
      }

      updateCurrentBoard((b) => ({
        ...b,
        selection: activeGroupIds.length === 1 ? { kind: "comp", id: comp.id } : null,
        multiSelection: activeGroupIds.length > 1 ? activeGroupIds : [],
      }));
      setPendingPin(null);
      setPreviewPoint(null);
      dragRef.current = {
        pointerId: event.pointerId,
        compId: comp.id,
        startClientX: event.clientX,
        startClientY: event.clientY,
        basePositions,
        moved: false,
        hitSwitch: Boolean(target.closest(".bp-switch-hit")),
        hitMomentary: false,
        preDragSnapshot: {
          components: structuredClone(bCur.components),
          wires: structuredClone(bCur.wires),
        },
      };
      svgRef.current?.setPointerCapture(event.pointerId);
      return;
    }

    if (pendingPin) {
      setPendingPin(null);
      setPreviewPoint(null);
    }
    updateCurrentBoard((b) => ({ ...b, selection: null, multiSelection: [] }));
    const wpStart = screenToWorld(event.clientX, event.clientY);
    panRef.current = {
      kind: event.shiftKey ? "marquee" : "pan",
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startWorldX: wpStart.x,
      startWorldY: wpStart.y,
      panX: evalRef.current.board.panX,
      panY: evalRef.current.board.panY,
    };
    if (!event.shiftKey) setIsPanning(true);
    svgRef.current?.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    const wp = screenToWorld(event.clientX, event.clientY);
    const gx = snapToGrid(wp.x);
    const gy = snapToGrid(wp.y);
    setCoords({ x: gx, y: gy });

    if (pendingPin) {
      setPreviewPoint({ x: gx, y: gy });
    }

    const drag = dragRef.current;
    if (drag && event.pointerId === drag.pointerId) {
      const dist = Math.hypot(
        event.clientX - drag.startClientX,
        event.clientY - drag.startClientY
      );
      if (dist > 4) drag.moved = true;
      if (drag.moved) {
        const bCur = evalRef.current.board;
        const dx = snapToGrid((event.clientX - drag.startClientX) / bCur.zoom);
        const dy = snapToGrid((event.clientY - drag.startClientY) / bCur.zoom);
        updateCurrentBoard((b) => ({
          ...b,
          components: b.components.map((c) => {
            const base = drag.basePositions.get(c.id);
            return base ? { ...c, x: base.x + dx, y: base.y + dy } : c;
          }),
        }));
      }
      return;
    }

    const pan = panRef.current;
    if (pan && event.pointerId === pan.pointerId) {
      if (pan.kind === "marquee") {
        setMarqueeRect({
          x: Math.min(pan.startWorldX, wp.x),
          y: Math.min(pan.startWorldY, wp.y),
          w: Math.abs(wp.x - pan.startWorldX),
          h: Math.abs(wp.y - pan.startWorldY),
        });
      } else {
        const nextPanX = pan.panX + (event.clientX - pan.startX);
        const nextPanY = pan.panY + (event.clientY - pan.startY);
        updateCurrentBoard((b) => ({ ...b, panX: nextPanX, panY: nextPanY }));
      }
    }
  }

  function handlePointerUp(event: PointerEvent<SVGSVGElement>) {
    if (momentaryIdRef.current) {
      const mId = momentaryIdRef.current;
      momentaryIdRef.current = null;
      updateCurrentBoard(
        (b) => ({
          ...b,
          components: b.components.map((c) =>
            c.id === mId ? { ...c, props: { ...c.props, closed: false } } : c
          ),
        }),
        true
      );
      setStatusText("Push Button dilepas.");
    }

    const drag = dragRef.current;
    if (drag && event.pointerId === drag.pointerId) {
      if (drag.moved) {
        pushUndoSnapshot(
          activeMode,
          drag.preDragSnapshot.components,
          drag.preDragSnapshot.wires
        );
        updateCurrentBoard((b) => ({ ...b, isDirty: true }), false, true);
      }
      if (!drag.moved && drag.hitSwitch) {
        const comp = evalRef.current.board.components.find((c) => c.id === drag.compId);
        if (comp && comp.type === "switch") {
          if (activeMode === "electronic") {
            const nextClosed = !(comp.props.closed !== false);
            updateCurrentBoard(
              (b) => ({
                ...b,
                components: b.components.map((c) =>
                  c.id === comp.id ? { ...c, props: { ...c.props, closed: nextClosed } } : c
                ),
              }),
              true
            );
            setStatusText((comp.label || "Saklar") + (nextClosed ? " ditutup." : " dibuka."));
          } else {
            const nextVal = comp.props.value ? 0 : 1;
            updateCurrentBoard(
              (b) => ({
                ...b,
                components: b.components.map((c) =>
                  c.id === comp.id ? { ...c, props: { ...c.props, value: nextVal } } : c
                ),
              }),
              true
            );
            setStatusText((comp.label || "Input") + " diubah ke " + nextVal + ".");
          }
        }
      }
      dragRef.current = null;
    }
    const pan = panRef.current;
    if (pan && event.pointerId === pan.pointerId) {
      if (pan.kind === "marquee" && marqueeRect) {
        const x1 = marqueeRect.x;
        const y1 = marqueeRect.y;
        const x2 = marqueeRect.x + marqueeRect.w;
        const y2 = marqueeRect.y + marqueeRect.h;
        updateCurrentBoard((b) => {
          const picked = b.components
            .filter((c) => c.x >= x1 && c.x <= x2 && c.y >= y1 && c.y <= y2)
            .map((c) => c.id);
          return {
            ...b,
            multiSelection: picked,
            selection: picked.length === 1 ? { kind: "comp", id: picked[0] } : null,
          };
        });
        setMarqueeRect(null);
      }
      panRef.current = null;
      setIsPanning(false);
    }
  }

  const handleWheelZoom = useCallback(
    (clientX: number, clientY: number, deltaY: number) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      const factor = deltaY < 0 ? 1.12 : 0.89;
      updateCurrentBoard((b) => {
        const nextZoom = Math.max(0.45, Math.min(2.2, b.zoom * factor));
        const panX = mx - ((mx - b.panX) / b.zoom) * nextZoom;
        const panY = my - ((my - b.panY) / b.zoom) * nextZoom;
        return { ...b, zoom: nextZoom, panX, panY };
      });
    },
    [updateCurrentBoard]
  );

  const handlePinchZoom = useCallback(
    (clientX: number, clientY: number, scaleRatio: number, panDx: number, panDy: number) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      updateCurrentBoard((b) => {
        const nextZoom = Math.max(0.45, Math.min(2.2, b.zoom * scaleRatio));
        const panX = mx - ((mx - b.panX) / b.zoom) * nextZoom + panDx;
        const panY = my - ((my - b.panY) / b.zoom) * nextZoom + panDy;
        return { ...b, zoom: nextZoom, panX, panY };
      });
    },
    [updateCurrentBoard]
  );

  function zoomStep(factor: number) {
    const rect = svgRef.current?.getBoundingClientRect() || { width: 640, height: 480 };
    const mx = rect.width / 2;
    const my = rect.height / 2;
    updateCurrentBoard((b) => {
      const nextZoom = Math.max(0.45, Math.min(2.2, b.zoom * factor));
      const panX = mx - ((mx - b.panX) / b.zoom) * nextZoom;
      const panY = my - ((my - b.panY) / b.zoom) * nextZoom;
      return { ...b, zoom: nextZoom, panX, panY };
    });
  }

  function handleModeChange(mode: CircuitMode) {
    setActiveMode(mode);
    setPendingPin(null);
    setPreviewPoint(null);
    setProbeMode(false);
    setProbePins([]);
    fitPendingRef.current = true;
    reEvaluateBoard(mode, boards[mode], 0);
    setStatusText(mode === "electronic" ? "Mode: Electronic Circuit." : "Mode: Logic Circuit.");
  }

  function handleSelectPreset(presetId: string) {
    const presets = activeMode === "electronic" ? ELECTRONIC_PRESETS : LOGIC_PRESETS;
    const preset = presets.find((p) => p.id === presetId) || presets[0];
    pushUndoSnapshot(activeMode, currentBoard.components, currentBoard.wires);
    wirePhaseRef.current.clear();
    simTimeRef.current = 0;
    clockAccumRef.current = 0;
    elecSamplesRef.current = [];
    logicSamplesRef.current = [];
    setPendingPin(null);
    setPreviewPoint(null);
    setProbePins([]);
    const rect = svgRef.current?.getBoundingClientRect();
    const comps = structuredClone(preset.components);
    const wires = structuredClone(preset.wires);
    const fit = computeFitTransform(comps, rect) || { panX: 40, panY: 20, zoom: 1 };
    const nextBoard: BoardState = {
      mode: activeMode,
      components: comps,
      wires,
      ...fit,
      selection: null,
      multiSelection: [],
      capVoltages: new Map(),
      indCurrents: new Map(),
      nextSeq: comps.length + 1,
      presetId: preset.id,
      activeProjectId: null,
      activeProjectName: null,
      isDirty: false,
    };
    setBoards((prev) => ({ ...prev, [activeMode]: nextBoard }));
    reEvaluateBoard(activeMode, nextBoard, 0);
    setStatusText("Contoh dimuat: " + preset.name);
  }

  function handleReset() {
    clockAccumRef.current = 0;
    simTimeRef.current = 0;
    elecSamplesRef.current = [];
    logicSamplesRef.current = [];
    updateCurrentBoard((b) => {
      const resetComps = b.components.map((c) => {
        if (c.type === "clock") return { ...c, props: { ...c.props, value: 0 } };
        if (c.type === "fuse") return { ...c, props: { ...c.props, blown: false } };
        if (SEQUENTIAL_TYPES.has(c.type)) {
          return {
            ...c,
            props: { ...c.props, q: 0 as const, prevClk: 0 as const, count: 0 },
          };
        }
        return c;
      });
      return {
        ...b,
        capVoltages: new Map(),
        indCurrents: new Map(),
        components: resetComps,
      };
    }, true);
    setStatusText("Simulasi direset ke kondisi awal.");
  }

  function handleClearBoard() {
    if (
      currentBoard.components.length > 0 &&
      !window.confirm("Kosongkan papan " + activeMode + " saat ini?")
    ) {
      return;
    }
    pushUndoSnapshot(activeMode, currentBoard.components, currentBoard.wires);
    simTimeRef.current = 0;
    elecSamplesRef.current = [];
    logicSamplesRef.current = [];
    setPendingPin(null);
    setPreviewPoint(null);
    setProbeMode(false);
    setProbePins([]);
    updateCurrentBoard(
      (b) => ({
        ...b,
        components: [],
        wires: [],
        capVoltages: new Map(),
        indCurrents: new Map(),
        selection: null,
        multiSelection: [],
        activeProjectId: null,
        activeProjectName: null,
      }),
      true,
      true
    );
    setStatusText("Papan dikosongkan.");
  }

  async function handleShareLink() {
    const token = await encodeSharedCircuitCompressed({
      name: currentBoard.activeProjectName || currentBoard.presetId || "Rangkaian EleCircuits",
      mode: activeMode,
      components: currentBoard.components,
      wires: currentBoard.wires,
    });
    const url = `${window.location.origin}/simulator?share=${token}`;
    void navigator.clipboard?.writeText(url);
    setStatusText("Tautan bagikan terkompresi disalin ke clipboard.");
  }

  function handleExportJson() {
    const json = serializeCircuitJson({
      name: currentBoard.activeProjectName || currentBoard.presetId || "Rangkaian EleCircuits",
      mode: activeMode,
      components: currentBoard.components,
      wires: currentBoard.wires,
    });
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `elecircuits-${activeMode}-${currentBoard.presetId || "rangkaian"}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusText("Skematik diekspor sebagai file JSON.");
  }

  function handleImportJson(rawText: string) {
    const parsed = parseCircuitJson(rawText);
    if (!parsed) {
      setStatusText("File JSON tidak valid atau melebihi batas komponen.");
      return;
    }
    const targetMode: CircuitMode = parsed.mode === "logic" ? "logic" : "electronic";
    pushUndoSnapshot(targetMode, boards[targetMode].components, boards[targetMode].wires);
    const comps = structuredClone(parsed.components);
    const wires = structuredClone(parsed.wires);
    const rect = svgRef.current?.getBoundingClientRect();
    const fit = computeFitTransform(comps, rect) || { panX: 40, panY: 20, zoom: 1 };
    const nextBoard: BoardState = {
      mode: targetMode,
      components: comps,
      wires,
      ...fit,
      selection: null,
      multiSelection: [],
      capVoltages: new Map(),
      indCurrents: new Map(),
      nextSeq: comps.length + 1,
      presetId: "json-import",
      activeProjectId: null,
      activeProjectName: parsed.name || "Impor JSON",
      isDirty: true,
    };
    setBoards((prev) => ({ ...prev, [targetMode]: nextBoard }));
    setActiveMode(targetMode);
    reEvaluateBoard(targetMode, nextBoard, 0);
    setStatusText(`Skematik JSON dimuat: ${parsed.name || "Rangkaian"}`);
  }

  function handleSynthesizeLogic(
    comps: CircuitComponent[],
    wires: Wire[],
    exprLabel: string
  ) {
    pushUndoSnapshot("logic", boards.logic.components, boards.logic.wires);
    const rect = svgRef.current?.getBoundingClientRect();
    const fit = computeFitTransform(comps, rect) || { panX: 40, panY: 20, zoom: 1 };
    const nextBoard: BoardState = {
      mode: "logic",
      components: structuredClone(comps),
      wires: structuredClone(wires),
      ...fit,
      selection: null,
      multiSelection: [],
      capVoltages: new Map(),
      indCurrents: new Map(),
      nextSeq: comps.length + 1,
      presetId: "synth",
      activeProjectId: null,
      activeProjectName: `Sintesis: ${exprLabel}`,
      isDirty: true,
    };
    setBoards((prev) => ({ ...prev, logic: nextBoard }));
    setActiveMode("logic");
    reEvaluateBoard("logic", nextBoard, 0);
    setStatusText(`Rangkaian disintesis dari ekspresi: ${exprLabel}`);
  }

  function handleAutoAlign() {
    if (currentBoard.components.length === 0) return;
    pushUndoSnapshot(activeMode, currentBoard.components, currentBoard.wires);
    updateCurrentBoard((b) => {
      const placed: Array<{ x: number; y: number }> = [];
      const sorted = [...b.components].sort((a, c) => a.y - c.y || a.x - c.x);
      const posById = new Map<string, { x: number; y: number }>();
      for (const c of sorted) {
        let nx = snapToGrid(c.x);
        let ny = snapToGrid(c.y);
        while (placed.some((p) => Math.abs(p.x - nx) < GRID * 5 && Math.abs(p.y - ny) < GRID * 4)) {
          nx += GRID * 5;
        }
        placed.push({ x: nx, y: ny });
        posById.set(c.id, { x: nx, y: ny });
      }
      return {
        ...b,
        components: b.components.map((c) => {
          const p = posById.get(c.id);
          return p ? { ...c, x: p.x, y: p.y } : c;
        }),
      };
    }, false, true);
    setStatusText("Komponen dirapikan ke grid 20 px.");
  }

  function handleExport(format: "png" | "svg") {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const isLight = theme === "light";
    const baseName = `elecircuits-${activeMode}-${currentBoard.presetId || "rangkaian"}`;
    if (format === "svg") {
      exportSchematicSvg(svgEl, currentBoard.components, isLight, `${baseName}.svg`);
      setStatusText("Skematik diekspor sebagai SVG.");
    } else {
      void exportSchematicPng(svgEl, currentBoard.components, isLight, `${baseName}.png`)
        .then(() => setStatusText("Skematik diekspor sebagai PNG (2×)."))
        .catch(() => setStatusText("Gagal mengekspor PNG."));
    }
  }

  function handleLoadCloudCircuit(item: SavedCircuit) {
    const targetMode: CircuitMode = item.mode === "logic" ? "logic" : "electronic";
    const comps = structuredClone(item.components || []);
    const wires = structuredClone(item.wires || []);
    const rect = svgRef.current?.getBoundingClientRect();
    const fit = computeFitTransform(comps, rect) || { panX: 40, panY: 20, zoom: 1 };
    const nextBoard: BoardState = {
      mode: targetMode,
      components: comps,
      wires,
      ...fit,
      selection: null,
      multiSelection: [],
      capVoltages: new Map(),
      indCurrents: new Map(),
      nextSeq: comps.length + 1,
      presetId: item.id,
      activeProjectId: item.id,
      activeProjectName: item.name,
      isDirty: false,
    };
    setBoards((prev) => ({ ...prev, [targetMode]: nextBoard }));
    setActiveMode(targetMode);
    reEvaluateBoard(targetMode, nextBoard, 0);
    setStatusText("Rangkaian dimuat: " + item.name);
  }

  const activePresets = useMemo(
    () => (activeMode === "electronic" ? ELECTRONIC_PRESETS : LOGIC_PRESETS),
    [activeMode]
  );

  const modeCustomICs = useMemo(
    () => customICs.filter((ic) => ic.mode === activeMode),
    [customICs, activeMode]
  );

  const theveninResult = useMemo(() => {
    if (activeMode !== "electronic" || probePins.length !== 2) return null;
    return computeTheveninNorton(
      boards.electronic.components,
      boards.electronic.wires,
      probePins[0],
      probePins[1]
    );
  }, [activeMode, probePins, boards.electronic.components, boards.electronic.wires]);

  function handleUpdateWireColor(wireId: string, color: string) {
    pushUndoSnapshot(activeMode, currentBoard.components, currentBoard.wires);
    updateCurrentBoard(
      (b) => ({
        ...b,
        wires: b.wires.map((w) =>
          w.id === wireId ? { ...w, color: color || undefined } : w
        ),
      }),
      false,
      true
    );
    setStatusText("Warna kabel diperbarui.");
  }

  function handleCreateSubcircuit(name: string) {
    if (!isAuthenticated) {
      openAuthForFeature("pembuatan & sinkronisasi Custom IC");
      return;
    }
    const ids =
      currentBoard.multiSelection.length > 1
        ? currentBoard.multiSelection
        : [];
    const res = buildSubcircuitFromSelection(
      activeMode,
      name,
      ids,
      currentBoard.components,
      currentBoard.wires
    );
    if (!res) {
      setStatusText("Pilih minimal 2 komponen dengan pin I/O untuk dibungkus menjadi Custom IC.");
      return;
    }
    pushUndoSnapshot(activeMode, currentBoard.components, currentBoard.wires);
    const updatedLibrary = saveCustomIC(res.subcircuitDef);
    setCustomICs(updatedLibrary);
    if (user) {
      void saveCustomICToCloud(user, res.subcircuitDef).catch(() => {});
    }
    updateCurrentBoard(
      (b) => ({
        ...b,
        nextSeq: b.nextSeq + 1,
        components: res.nextComponents,
        wires: res.nextWires,
        selection: { kind: "comp", id: res.instanceComp.id },
        multiSelection: [],
      }),
      true,
      true
    );
    setStatusText(`Custom IC "${res.subcircuitDef.name}" dibuat & disinkronkan.`);
  }

  function handleAddCustomIC(def: SubcircuitDef, targetWorldPos?: { x: number; y: number }) {
    if (!isAuthenticated) {
      openAuthForFeature(`Custom IC "${def.name}"`);
      return;
    }
    const rect = svgRef.current?.getBoundingClientRect() || { width: 640, height: 480 };
    pushUndoSnapshot(activeMode, currentBoard.components, currentBoard.wires);
    updateCurrentBoard(
      (b) => {
        const cx = targetWorldPos
          ? snapToGrid(targetWorldPos.x)
          : snapToGrid((rect.width / 2 - b.panX) / b.zoom);
        const cy = targetWorldPos
          ? snapToGrid(targetWorldPos.y)
          : snapToGrid((rect.height / 2 - b.panY) / b.zoom);
        const seq = b.nextSeq;
        const comp: CircuitComponent = {
          id: "ic_" + seq + "_" + Date.now().toString(36).slice(-3),
          mode: activeMode,
          type: "subcircuit",
          label: def.name.slice(0, 12),
          x: cx,
          y: cy,
          rotation: 0,
          props: { subcircuit: structuredClone(def) },
        };
        return {
          ...b,
          nextSeq: seq + 1,
          components: [...b.components, comp],
          selection: { kind: "comp", id: comp.id },
          multiSelection: [],
        };
      },
      true,
      true
    );
    setPaletteOpen(false);
    setStatusText(`Custom IC "${def.name}" ditambahkan ke papan.`);
  }

  function handleDeleteCustomIC(id: string) {
    setCustomICs(deleteCustomIC(id));
    if (user) {
      void deleteCustomICFromCloud(user.uid, id).catch(() => {});
    }
    setStatusText("Custom IC dihapus.");
  }

  function handleUnpackSubcircuit(id: string) {
    const comp = currentBoard.components.find((c) => c.id === id);
    if (!comp) return;
    const res = unpackSubcircuit(comp, currentBoard.components, currentBoard.wires);
    if (!res) return;
    pushUndoSnapshot(activeMode, currentBoard.components, currentBoard.wires);
    updateCurrentBoard(
      (b) => ({
        ...b,
        components: res.nextComponents,
        wires: res.nextWires,
        selection: null,
        multiSelection: [],
      }),
      true,
      true
    );
    setStatusText("Custom IC dibongkar kembali ke kanvas.");
  }

  const warnings = activeMode === "electronic" ? elecEval?.warnings || [] : [];

  const scopeTargetLabel = useMemo(() => {
    if (activeMode === "logic") return "Switch / Clock / Output (maks 4 kanal)";
    const selId = currentBoard.selection?.kind === "comp" ? currentBoard.selection.id : null;
    const comp =
      (selId
        ? currentBoard.components.find((c) => c.id === selId && c.type !== "ground")
        : null) ||
      currentBoard.components.find((c) =>
        ["capacitor", "inductor", "voltmeter", "ac-source", "resistor", "led", "dc-source"].includes(
          c.type
        )
      );
    return comp ? comp.label || comp.type : "Pilih komponen";
  }, [activeMode, currentBoard.components, currentBoard.selection]);

  return (
    <div className="sim-shell">
      <a className="skip-link" href="#blueprint-svg">
        Lewati ke papan blueprint
      </a>

      <TopBar
        activeMode={activeMode}
        playing={playing}
        electronFlow={electronFlow}
        flowSpeed={flowSpeed}
        canUndo={histories[activeMode].undo.length > 0}
        canRedo={histories[activeMode].redo.length > 0}
        scopeOpen={scopeOpen}
        showNodeVoltages={showNodeVoltages}
        isDirty={currentBoard.isDirty}
        isAuthenticated={isAuthenticated}
        presets={activePresets}
        presetId={currentBoard.presetId}
        zoom={currentBoard.zoom}
        onModeChange={handleModeChange}
        onTogglePlay={() => {
          setPlaying((p) => {
            const next = !p;
            setStatusText(next ? "Simulasi berjalan." : "Simulasi dijeda.");
            return next;
          });
        }}
        onReset={handleReset}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onToggleScope={() => setScopeOpen((v) => !v)}
        onToggleNodeVoltages={() => setShowNodeVoltages((v) => !v)}
        onOpenTruthTable={() => setTruthTableOpen(true)}
        onShareLink={() => void handleShareLink()}
        onAutoAlign={handleAutoAlign}
        onExport={handleExport}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onOpenLabReport={() => setLabReportOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onSelectPreset={handleSelectPreset}
        onToggleFlowDir={() => {
          setElectronFlow((e) => {
            const next = !e;
            setStatusText(
              next
                ? "Menampilkan arah aliran elektron (− ke +)."
                : "Menampilkan arus konvensional (+ ke −)."
            );
            return next;
          });
        }}
        onFlowSpeedChange={(nextSpeed) => {
          setFlowSpeed(nextSpeed);
          setStatusText(`Laju animasi arus diatur ke ${nextSpeed}×.`);
        }}
        onOpenProjects={() => {
          if (isAuthenticated) setProjectsOpen(true);
          else openAuthForFeature("penyimpanan rangkaian di cloud");
        }}
        onClearBoard={handleClearBoard}
        onZoomIn={() => zoomStep(1.18)}
        onZoomOut={() => zoomStep(0.85)}
        onZoomReset={() => {
          updateCurrentBoard((b) => ({ ...b, zoom: 1 }));
          fitToView();
        }}
        onZoomFit={fitToView}
        onTogglePalette={() => {
          setInspectorOpen(false);
          setPaletteOpen((v) => !v);
        }}
        onToggleInspector={() => {
          setPaletteOpen(false);
          setInspectorOpen((v) => !v);
        }}
        onOpenAuthModal={() => {
          setAuthModalContext("");
          setAuthModalOpen(true);
        }}
      />

      <main className="sim-workbench">
        <PalettePanel
          activeMode={activeMode}
          isOpen={paletteOpen}
          isAuthenticated={isAuthenticated}
          customICs={modeCustomICs}
          searchInputRef={paletteSearchRef}
          onAddComponent={(type) => handleAddComponent(type)}
          onAddCustomIC={(ic) => handleAddCustomIC(ic)}
          onDeleteCustomIC={handleDeleteCustomIC}
          onRequestUnlock={(label) => openAuthForFeature(label)}
          onClose={() => setPaletteOpen(false)}
        />

        <BlueprintCanvas
          svgRef={svgRef}
          wireFlowRefs={wireFlowRefs}
          motorRotorRefs={motorRotorRefs}
          activeMode={activeMode}
          components={currentBoard.components}
          wires={currentBoard.wires}
          panX={currentBoard.panX}
          panY={currentBoard.panY}
          zoom={currentBoard.zoom}
          selection={currentBoard.selection}
          multiSelection={currentBoard.multiSelection}
          marqueeRect={marqueeRect}
          showNodeVoltages={showNodeVoltages}
          probeMode={probeMode}
          probePins={probePins}
          theveninResult={theveninResult}
          pendingPin={pendingPin}
          previewPoint={previewPoint}
          electronFlow={electronFlow}
          flowSpeed={flowSpeed}
          elecEval={elecEval}
          logicEval={logicEval}
          warnings={warnings}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheelZoom={handleWheelZoom}
          onPinchZoom={handlePinchZoom}
          onDropComponent={handleDropComponent}
          onToggleProbeMode={() => {
            setProbeMode((v) => {
              const next = !v;
              setStatusText(
                next
                  ? "Mode Probe aktif: klik 2 pin untuk mengukur ΔV & Thevenin/Norton."
                  : "Mode Probe dimatikan."
              );
              return next;
            });
          }}
          onClearProbe={() => {
            setProbePins([]);
            setProbeMode(false);
            setStatusText("Tanda Probe dihapus.");
          }}
          isPanning={isPanning}
        >
          <OscilloscopePanel
            open={scopeOpen}
            activeMode={activeMode}
            targetLabel={scopeTargetLabel}
            frozen={scopeFrozen}
            components={currentBoard.components}
            wires={currentBoard.wires}
            selectedCompId={currentBoard.selection?.kind === "comp" ? currentBoard.selection.id : null}
            ch2CompId={scopeCh2Id}
            onChangeCh2CompId={setScopeCh2Id}
            elecSamplesRef={elecSamplesRef}
            logicSamplesRef={logicSamplesRef}
            onToggleFreeze={() => setScopeFrozen((f) => !f)}
            onClear={() => {
              elecSamplesRef.current = [];
              logicSamplesRef.current = [];
            }}
            onClose={() => setScopeOpen(false)}
          />
        </BlueprintCanvas>

        <InspectorPanel
          activeMode={activeMode}
          isOpen={inspectorOpen}
          components={currentBoard.components}
          wires={currentBoard.wires}
          selection={currentBoard.selection}
          multiSelection={currentBoard.multiSelection}
          elecEval={elecEval}
          logicEval={logicEval}
          probeMode={probeMode}
          probePins={probePins}
          theveninResult={theveninResult}
          onToggleProbeMode={() => setProbeMode((v) => !v)}
          onClearProbe={() => {
            setProbePins([]);
            setProbeMode(false);
          }}
          onUpdateWireColor={handleUpdateWireColor}
          onCreateSubcircuit={handleCreateSubcircuit}
          onUnpackSubcircuit={handleUnpackSubcircuit}
          onOpenTruthTable={() => setTruthTableOpen(true)}
          onDuplicateSelection={() => {
            const ids =
              currentBoard.multiSelection.length > 0
                ? currentBoard.multiSelection
                : currentBoard.selection?.kind === "comp"
                  ? [currentBoard.selection.id]
                  : [];
            if (ids.length === 0) return;
            const idSet = new Set(ids);
            handlePasteClipboard(
              currentBoard.components.filter((c) => idSet.has(c.id)),
              currentBoard.wires.filter((w) => idSet.has(w.fromComp) && idSet.has(w.toComp))
            );
          }}
          onAutoAlign={handleAutoAlign}
          onUpdateCompLabel={(id, label) => {
            pushUndoSnapshot(activeMode, currentBoard.components, currentBoard.wires);
            updateCurrentBoard(
              (b) => ({
                ...b,
                components: b.components.map((c) => (c.id === id ? { ...c, label } : c)),
              }),
              false,
              true
            );
          }}
          onUpdateCompProps={(id, patch: Partial<ComponentProps>, reEval = true) => {
            updateCurrentBoard(
              (b) => ({
                ...b,
                components: b.components.map((c) =>
                  c.id === id ? { ...c, props: { ...c.props, ...patch } } : c
                ),
              }),
              reEval,
              true
            );
          }}
          onRotateSelection={rotateSelection}
          onDeleteSelection={deleteSelection}
          onClose={() => setInspectorOpen(false)}
        />
      </main>

      <StatusBar statusText={statusText} coords={coords} playing={playing} />

      <TruthTableModal
        open={truthTableOpen}
        components={boards.logic.components}
        wires={boards.logic.wires}
        onApplyInputs={(inputStates) => {
          const mapVal = new Map(inputStates.map((s) => [s.id, s.value]));
          pushUndoSnapshot("logic", boards.logic.components, boards.logic.wires);
          setBoards((prev) => {
            const b = prev.logic;
            let nextComps = b.components.map((c) =>
              mapVal.has(c.id) ? { ...c, props: { ...c.props, value: mapVal.get(c.id) } } : c
            );
            const stepped = stepSequentialComponents(nextComps, b.wires);
            if (stepped.changed) nextComps = stepped.components;
            const nextBoard = { ...b, components: nextComps, isDirty: true };
            setLogicEval(simulateLogic(nextComps, b.wires));
            return { ...prev, logic: nextBoard };
          });
          setStatusText("Kombinasi input diterapkan dari Tabel Kebenaran.");
        }}
        onSynthesizeCircuit={handleSynthesizeLogic}
        onClose={() => setTruthTableOpen(false)}
      />

      <ProjectsModal
        open={projectsOpen}
        activeMode={activeMode}
        activeProjectId={currentBoard.activeProjectId}
        activeProjectName={currentBoard.activeProjectName}
        components={currentBoard.components}
        wires={currentBoard.wires}
        onLoadCircuit={handleLoadCloudCircuit}
        onSavedProject={(saved) => {
          setBoards((prev) => ({
            ...prev,
            [activeMode]: {
              ...prev[activeMode],
              activeProjectId: saved.id,
              activeProjectName: saved.name,
              isDirty: false,
            },
          }));
        }}
        onStatus={setStatusText}
        onClose={() => setProjectsOpen(false)}
      />

      <LabReportModal
        open={labReportOpen}
        activeMode={activeMode}
        projectName={currentBoard.activeProjectName || currentBoard.presetId || "Rangkaian"}
        svgRef={svgRef}
        components={currentBoard.components}
        wires={currentBoard.wires}
        elecEval={elecEval}
        logicEval={logicEval}
        defaultAuthor={displayName}
        onClose={() => setLabReportOpen(false)}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <AuthModal
        open={authModalOpen}
        contextText={authModalContext}
        onClose={() => {
          setAuthModalContext("");
          setAuthModalOpen(false);
        }}
      />
    </div>
  );
}
