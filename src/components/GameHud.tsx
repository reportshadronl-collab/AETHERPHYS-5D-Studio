import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from 'lucide-react';
import type { GameMode, GameSnapshot } from '../game/types';

interface GameHudProps {
  snap: GameSnapshot;
  onStart: (mode: GameMode) => void;
  onPause: () => void;
  onMenu: () => void;
  onToggleMute: () => void;
  onTouchKey: (code: string, active: boolean) => void;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec - Math.floor(sec)) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

const SURFACE_LABEL: Record<GameSnapshot['surface'], string> = {
  water: 'Mar',
  sand: 'Arena',
  land: 'Tierra',
  air: 'Vuelo',
};

const CARDINALS: ReadonlyArray<{ label: string; deg: number }> = [
  { label: 'N', deg: 0 },
  { label: 'E', deg: 90 },
  { label: 'S', deg: 180 },
  { label: 'O', deg: 270 },
];

export function GameHud({
  snap,
  onStart,
  onPause,
  onMenu,
  onToggleMute,
  onTouchKey,
}: GameHudProps) {
  const bindTouch = (code: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      onTouchKey(code, true);
    },
    onPointerUp: () => onTouchKey(code, false),
    onPointerLeave: () => onTouchKey(code, false),
    onPointerCancel: () => onTouchKey(code, false),
  });

  if (snap.webglError) {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0c1a2a] p-6">
        <div className="max-w-sm w-full rounded-xl border border-slate-700 bg-[#102236] p-6 text-center space-y-4">
          <h2 className="font-display text-xl font-semibold text-white">Visor 3D no disponible</h2>
          <p className="text-sm text-slate-300">{snap.webglError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            Recargar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* MENU OVERLAY — Clean gallery-grade title over live sunlit 3D flyover */}
      {snap.phase === 'menu' && (
        <div className="pointer-events-auto flex h-full w-full flex-col justify-between bg-gradient-to-b from-[#081628]/55 via-transparent to-[#081628]/78 px-6 py-8 md:px-14 md:py-12">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium tracking-[0.22em] text-amber-100/90">
              Archipiélago Costero
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={snap.muted ? 'Activar sonido' : 'Silenciar'}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/25 bg-[#091727]/72 text-slate-100 hover:bg-[#0f243d] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
              {snap.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>

          <div className="mx-auto flex w-full max-w-2xl flex-col items-center text-center gap-6">
            <div className="space-y-2.5">
              <h1 className="font-display text-6xl font-bold tracking-tight text-white md:text-8xl drop-shadow-[0_6px_28px_rgba(6,18,32,0.6)]">
                Solsticio
              </h1>
              <p className="mx-auto max-w-md text-sm md:text-base text-slate-100/92 leading-relaxed drop-shadow-[0_2px_10px_rgba(6,18,32,0.8)]">
                Deslízate sobre las olas, planea entre arcos de piedra y enciende los tres faros del archipiélago.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onStart('adventure')}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-7 py-3 text-sm font-semibold text-slate-950 shadow-xl hover:bg-amber-300 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <Play className="h-4 w-4 fill-current" />
                Jugar Aventura
              </button>
              <button
                type="button"
                onClick={() => onStart('timetrial')}
                className="inline-flex items-center gap-2 rounded-lg border border-white/35 bg-[#0a1b2e]/82 px-6 py-3 text-sm font-semibold text-white shadow-xl hover:bg-[#132d4a] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                <Wind className="h-4 w-4 text-teal-300" />
                Contrarreloj
              </button>
            </div>

            {(snap.bestScore > 0 || snap.bestTimeSec !== null) && (
              <div className="flex items-center gap-3 text-xs text-slate-200/90 font-mono-num">
                {snap.bestScore > 0 && <span>Récord {snap.bestScore.toLocaleString('es-ES')} pts</span>}
                {snap.bestScore > 0 && snap.bestTimeSec !== null && <span aria-hidden="true">·</span>}
                {snap.bestTimeSec !== null && <span>Mejor tiempo {formatClock(snap.bestTimeSec)}</span>}
              </div>
            )}
          </div>

          <div className="text-center text-xs text-slate-200/80">
            WASD mover · Espacio saltar y planear · Shift turbo · R reiniciar
          </div>
        </div>
      )}

      {/* ACTIVE GAMEPLAY HUD — Minimal, crisp, zero pill clutter, zero backdrop-blur */}
      {(snap.phase === 'playing' || snap.phase === 'paused') && (
        <>
          {/* Top Bar */}
          <div className="flex items-start justify-between gap-4 p-4 md:p-5">
            {/* Left: Quiet unboxed score & objective */}
            <div className="rounded-lg border border-white/15 bg-[#081524]/78 px-3.5 py-2.5 shadow-lg space-y-1">
              <div className="flex items-baseline gap-2.5 text-xs text-slate-300">
                {snap.mode === 'adventure' ? (
                  <span className="font-semibold text-amber-200 font-mono-num">
                    Faros {snap.beaconsLit}/{snap.totalBeacons}
                  </span>
                ) : (
                  <span className="font-semibold text-teal-200 font-mono-num">
                    Aros {snap.ringsCleared}/{snap.totalRings}
                  </span>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  Reliquias {snap.relicsFound}/{snap.totalRelics}
                </span>
              </div>
              <div className="flex items-baseline gap-3">
                <span className="font-mono-num text-2xl font-semibold leading-none text-white">
                  {snap.score.toLocaleString('es-ES')}
                </span>
                {snap.combo > 1 && (
                  <span className="font-mono-num text-sm font-semibold text-amber-300">
                    ×{snap.combo}
                  </span>
                )}
                {snap.mode === 'timetrial' && (
                  <span className="font-mono-num text-sm text-teal-200">
                    {formatClock(snap.elapsedSec)}
                  </span>
                )}
              </div>
              {snap.combo > 1 && (
                <div className="h-0.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full bg-amber-400 transition-[width] duration-75"
                    style={{ width: `${snap.comboTimerPct}%` }}
                  />
                </div>
              )}
            </div>

            {/* Center: Clean Hairline Compass Ribbon */}
            <div className="hidden sm:flex flex-col items-center gap-1 pt-0.5">
              <div className="relative h-7 w-72 overflow-hidden rounded-md border border-white/15 bg-[#081524]/72">
                <div className="absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-amber-300/70" />
                {CARDINALS.map((c) => {
                  let rel = c.deg - snap.headingDeg;
                  while (rel > 180) rel -= 360;
                  while (rel < -180) rel += 360;
                  if (Math.abs(rel) > 95) return null;
                  const pct = 50 + (rel / 95) * 46;
                  return (
                    <span
                      key={c.label}
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-300"
                      style={{ left: `${pct}%` }}
                    >
                      {c.label}
                    </span>
                  );
                })}
                {snap.compassTargets.map((t) => {
                  const clamped = Math.max(-88, Math.min(88, t.angleDeg));
                  const pct = 50 + (clamped / 95) * 46;
                  return (
                    <span
                      key={t.id}
                      title={`${t.label} (${t.distanceM} m)`}
                      className={`absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 ${
                        t.kind === 'beacon' ? 'bg-amber-400' : 'bg-teal-300'
                      }`}
                      style={{ left: `${pct}%` }}
                    />
                  );
                })}
              </div>
              <span className="text-[11px] font-medium text-slate-100/88 drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]">
                {snap.zoneName}
              </span>
            </div>

            {/* Right: Minimal Utility Icons */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={snap.muted ? 'Activar sonido' : 'Silenciar'}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#081524]/78 text-slate-100 hover:bg-[#102640] transition-colors cursor-pointer"
              >
                {snap.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => onStart(snap.mode)}
                aria-label="Reiniciar partida"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#081524]/78 text-slate-100 hover:bg-[#102640] transition-colors cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onPause}
                aria-label="Pausa"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#081524]/78 text-slate-100 hover:bg-[#102640] transition-colors cursor-pointer"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Center Event Toast */}
          <div className="flex justify-center px-4">
            {snap.toast && (
              <div
                key={snap.toast.id}
                className={`rounded-lg border px-5 py-2.5 text-center shadow-2xl ${
                  snap.toast.accent === 'gold'
                    ? 'border-amber-300/45 bg-[#121622]/86'
                    : snap.toast.accent === 'coral'
                      ? 'border-orange-300/50 bg-[#1c131c]/88'
                      : 'border-teal-300/45 bg-[#0a1b26]/86'
                }`}
              >
                <div className="font-display text-lg font-semibold text-white leading-tight">
                  {snap.toast.title}
                </div>
                <div className="text-xs text-slate-200/90 mt-0.5">{snap.toast.detail}</div>
              </div>
            )}
          </div>

          {/* Bottom Telemetry + Touch Controls */}
          <div className="flex flex-col items-center gap-2 pb-4 px-4 md:pb-5">
            <div className="flex w-full max-w-4xl items-end justify-between gap-4">
              {/* Mobile/Touch Steering Pad */}
              <div className="pointer-events-auto flex md:hidden items-center gap-2">
                <button
                  type="button"
                  aria-label="Girar izquierda"
                  className="flex h-12 w-12 items-center justify-center rounded-lg border border-white/25 bg-[#081524]/82 text-white active:bg-amber-400 active:text-slate-950"
                  {...bindTouch('KeyA')}
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Acelerar"
                  className="flex h-12 w-12 items-center justify-center rounded-lg border border-white/25 bg-[#081524]/82 text-white active:bg-amber-400 active:text-slate-950"
                  {...bindTouch('KeyW')}
                >
                  <ChevronUp className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Girar derecha"
                  className="flex h-12 w-12 items-center justify-center rounded-lg border border-white/25 bg-[#081524]/82 text-white active:bg-amber-400 active:text-slate-950"
                  {...bindTouch('KeyD')}
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>

              {/* Center Minimal Speedometer & Solar Boost Bar */}
              <div className="mx-auto flex flex-col items-center gap-1.5 rounded-lg border border-white/15 bg-[#081524]/78 px-4 py-2 shadow-xl">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono-num text-3xl font-semibold leading-none text-white">
                    {snap.speedKmh}
                  </span>
                  <span className="text-[11px] font-medium text-amber-200">km/h</span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-xs font-medium text-slate-200">
                    {SURFACE_LABEL[snap.surface]}
                  </span>
                  {snap.airborne && (
                    <>
                      <span aria-hidden="true" className="text-slate-500">·</span>
                      <span className="font-mono-num text-xs text-teal-200">{snap.altitudeM} m</span>
                    </>
                  )}
                </div>
                <div className="flex w-44 items-center gap-2">
                  <Zap
                    className={`h-3.5 w-3.5 shrink-0 ${
                      snap.boosting ? 'text-amber-300' : 'text-teal-300'
                    }`}
                  />
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                    <div
                      className={`h-full transition-[width] duration-75 ${
                        snap.boosting ? 'bg-amber-400' : 'bg-teal-300'
                      }`}
                      style={{ width: `${snap.boostPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Mobile/Touch Jump & Boost */}
              <div className="pointer-events-auto flex md:hidden items-center gap-2">
                <button
                  type="button"
                  aria-label="Saltar y planear"
                  className="flex h-12 w-12 items-center justify-center rounded-lg border border-teal-300/40 bg-[#081524]/82 text-teal-200 active:bg-teal-300 active:text-slate-950"
                  {...bindTouch('Space')}
                >
                  <Wind className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Turbo solar"
                  className="flex h-12 w-12 items-center justify-center rounded-lg border border-amber-300/40 bg-[#081524]/82 text-amber-200 active:bg-amber-400 active:text-slate-950"
                  {...bindTouch('ShiftLeft')}
                >
                  <Flame className="h-5 w-5" />
                </button>
              </div>
            </div>

            {!snap.hasMoved && (
              <div className="hidden md:block text-xs text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.75)]">
                WASD / Flechas mover · Espacio saltar y planear · Shift turbo · Esc pausa
              </div>
            )}
          </div>
        </>
      )}

      {/* PAUSE OVERLAY */}
      {snap.phase === 'paused' && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-[#06101c]/68 p-6">
          <div className="w-full max-w-xs rounded-xl border border-white/20 bg-[#0b1b2d] p-6 text-center shadow-2xl space-y-5">
            <h2 className="font-display text-3xl font-semibold text-white">Pausa</h2>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onPause}
                className="w-full rounded-lg bg-amber-400 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer"
              >
                Continuar
              </button>
              <button
                type="button"
                onClick={() => onStart(snap.mode)}
                className="w-full rounded-lg border border-white/20 bg-[#122842] py-2.5 text-sm font-medium text-white hover:bg-[#1a3759] transition-colors cursor-pointer"
              >
                Reiniciar
              </button>
              <button
                type="button"
                onClick={onMenu}
                className="w-full rounded-lg py-2 text-sm text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                Volver al menú
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY OVERLAY */}
      {snap.phase === 'victory' && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-gradient-to-b from-[#0b1328]/35 via-[#0b1328]/55 to-[#0b1328]/78 p-6">
          <div className="w-full max-w-md rounded-xl border border-amber-300/35 bg-[#0c1a2d]/92 p-7 text-center shadow-2xl space-y-6">
            <div className="space-y-1.5">
              <div className="text-xs font-medium tracking-[0.2em] text-amber-300">
                {snap.newRecord ? 'Nuevo récord' : snap.mode === 'adventure' ? 'Solsticio completado' : 'Circuito completado'}
              </div>
              <h2 className="font-display text-4xl font-bold text-white">
                {snap.mode === 'adventure' ? 'Faros encendidos' : formatClock(snap.elapsedSec)}
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-4 border-y border-white/12 py-4 text-center">
              <div>
                <div className="text-xs text-slate-400">Puntos</div>
                <div className="font-mono-num text-xl font-semibold text-white">
                  {snap.score.toLocaleString('es-ES')}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Combo máx</div>
                <div className="font-mono-num text-xl font-semibold text-amber-300">
                  ×{snap.maxCombo}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Reliquias</div>
                <div className="font-mono-num text-xl font-semibold text-teal-300">
                  {snap.relicsFound}/{snap.totalRelics}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onStart(snap.mode)}
                className="rounded-lg bg-amber-400 px-6 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer"
              >
                Jugar de nuevo
              </button>
              <button
                type="button"
                onClick={() => onStart(snap.mode === 'adventure' ? 'timetrial' : 'adventure')}
                className="rounded-lg border border-white/25 bg-[#122842] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1a3759] transition-colors cursor-pointer"
              >
                {snap.mode === 'adventure' ? 'Probar Contrarreloj' : 'Jugar Aventura'}
              </button>
            </div>

            <button
              type="button"
              onClick={onMenu}
              className="text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              Volver al menú principal
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
