interface StatusBarProps {
  statusText: string;
  coords: { x: number; y: number };
  playing: boolean;
}

export function StatusBar({ statusText, coords, playing }: StatusBarProps) {
  return (
    <footer className="sim-statusbar">
      <span id="status-text" role="status">
        {statusText}
      </span>
      <div className="status-legend" id="status-legend">
        <span className="legend-dot legend-v">Tegangan (V)</span>
        <span className="legend-dot legend-i">Arus (+ → −)</span>
        <span className="legend-dot legend-h">Logika 1 (HIGH)</span>
      </div>
      <span id="status-coords" data-state={playing ? "play" : "pause"}>
        Grid: {coords.x}, {coords.y} · {playing ? "Simulasi Berjalan" : "Dijeda"}
      </span>
    </footer>
  );
}
