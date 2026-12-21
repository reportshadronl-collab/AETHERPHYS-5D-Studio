import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { SolsticioEngine } from './game/SolsticioEngine';
import type { GameSnapshot } from './game/types';

const INITIAL_SNAPSHOT: GameSnapshot = {
  phase: 'menu',
  mode: 'adventure',
  speedKmh: 0,
  altitudeM: 2,
  headingDeg: 0,
  boostPct: 100,
  boosting: false,
  airborne: false,
  surface: 'water',
  zoneName: 'Bahía del Alba',
  score: 0,
  combo: 1,
  comboTimerPct: 0,
  maxCombo: 1,
  beaconsLit: 0,
  totalBeacons: 3,
  ringsCleared: 0,
  totalRings: 12,
  relicsFound: 0,
  totalRelics: 12,
  elapsedSec: 0,
  bestScore: 0,
  bestTimeSec: null,
  newRecord: false,
  muted: false,
  hasMoved: false,
  compassTargets: [],
  toast: null,
  webglError: null,
};

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SolsticioEngine | null>(null);
  const [snap, setSnap] = useState<GameSnapshot>(INITIAL_SNAPSHOT);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new SolsticioEngine(container, (next) => {
      setSnap(next);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0c1a2a]">
      <div ref={mountRef} className="h-full w-full" />
      <GameHud
        snap={snap}
        onStart={(mode) => engineRef.current?.startMode(mode)}
        onPause={() => engineRef.current?.togglePause()}
        onMenu={() => engineRef.current?.returnToMenu()}
        onToggleMute={() => engineRef.current?.toggleMute()}
        onTouchKey={(code, active) => engineRef.current?.setTouchInput(code, active)}
      />
    </main>
  );
}

export default App;
