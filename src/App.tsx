import { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Home, Play, RotateCcw, Settings } from 'lucide-react';
import { GameHud } from './components/GameHud';
import { MainMenu } from './components/MainMenu';
import { SettingsModal } from './components/SettingsModal';
import { GameEngine } from './game/GameEngine';
import {
  DEFAULT_SETTINGS,
  type ChatMessageItem,
  type GamePhase,
  type GameSettings,
  type HudSnapshot,
  type TimePreset,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  altitudeMeters: 1040,
  headingDeg: 0,
  headingCardinal: 'N',
  posX: 0,
  posZ: 0,
  yawRad: 0,
  speedKmh: 0,
  inWater: false,
  activeChunks: 49,
  cachedDisposedChunks: 0,
  gpuGeometries: 0,
  gpuTextures: 0,
  beaconsLit: 0,
  beaconsTarget: 6,
  nearestBeaconDist: null,
  nearestBeaconBearing: null,
  canActivateBeacon: false,
  stamina: 100,
  isSprinting: false,
  flashlightOn: false,
  batteryPct: 100,
  timeOfDayNormalized: 0.785,
  biomeLabel: 'Pine Valley',
  pointerLocked: false,
  beacons: [],
  villages: [],
  remotePlayers: [],
};

const TIME_ORDER: TimePreset[] = ['dawn', 'morning', 'noon', 'golden', 'dusk', 'night'];

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [phase, setPhase] = useState<GamePhase>('menu');
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [webglLost, setWebglLost] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [mpConnected, setMpConnected] = useState(false);
  const [mpPlayerCount, setMpPlayerCount] = useState(1);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);

  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;

  const settingsOpenRef = useRef<boolean>(settingsOpen);
  settingsOpenRef.current = settingsOpen;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, DEFAULT_SETTINGS, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onPhaseChange: (nextPhase) => setPhase(nextPhase),
      onBeaconActivated: (lit, target, byName) => {
        setToast(
          byName
            ? `${byName} ignited a Ridge Beacon (${lit}/${target})`
            : `Ridge Beacon Ignited (${lit}/${target})`,
        );
      },
      onWebGlStatus: (lost) => setWebglLost(lost),
      onMultiplayerStatus: (connected, _selfId, count) => {
        setMpConnected(connected);
        setMpPlayerCount(Math.max(1, count));
      },
      onChatHistory: (msgs) => setChatMessages(msgs),
      onChatMessage: (msg) =>
        setChatMessages((prev) => [...prev.slice(-24), msg]),
      onSeedSync: (seed) =>
        setSettings((prev) => ({ ...prev, worldSeed: seed })),
    });

    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(id);
  }, [toast]);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    engineRef.current?.applySettings(next);
  }, []);

  const startGame = useCallback(() => {
    setSettingsOpen(false);
    setPhase('playing');
    engineRef.current?.setPhase('playing');
    engineRef.current?.requestPointerLock();
  }, []);

  const pauseGame = useCallback(() => {
    setPhase('paused');
    engineRef.current?.setPhase('paused');
  }, []);

  const resumeGame = useCallback(() => {
    setSettingsOpen(false);
    setPhase('playing');
    engineRef.current?.setPhase('playing');
    engineRef.current?.requestPointerLock();
  }, []);

  const returnToMenu = useCallback(() => {
    setSettingsOpen(false);
    setPhase('menu');
    engineRef.current?.setPhase('menu');
  }, []);

  const cycleTimePreset = useCallback(() => {
    setSettings((prev) => {
      const idx = TIME_ORDER.indexOf(prev.timePreset);
      const nextPreset = TIME_ORDER[(idx + 1) % TIME_ORDER.length];
      const next = { ...prev, timePreset: nextPreset };
      engineRef.current?.applySettings(next);
      return next;
    });
  }, []);

  const toggleMute = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, muted: !prev.muted };
      engineRef.current?.applySettings(next);
      return next;
    });
  }, []);

  const playUiClick = useCallback(() => {
    engineRef.current?.playUiSound();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === 'Escape') {
        if (settingsOpenRef.current) {
          setSettingsOpen(false);
          return;
        }
        if (phaseRef.current === 'playing') {
          pauseGame();
        } else if (phaseRef.current === 'paused') {
          resumeGame();
        }
      } else if (
        (e.code === 'Enter' || e.code === 'Space') &&
        phaseRef.current === 'menu' &&
        !settingsOpenRef.current
      ) {
        e.preventDefault();
        startGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pauseGame, resumeGame, startGame]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b1210]">
      <div
        ref={mountRef}
        onClick={() => {
          if (phase === 'playing' && !settingsOpen) {
            engineRef.current?.requestPointerLock();
          }
        }}
        className="absolute inset-0 h-full w-full"
      />

      {webglLost && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0b1210] p-6 text-center">
          <h2 className="font-display text-2xl font-semibold text-white">
            Graphics Context Interrupted
          </h2>
          <p className="mt-2 max-w-md text-sm text-[#9cb0a5]">
            Your browser paused the 3D WebGL renderer. Reload or wait a moment for restoration.
          </p>
        </div>
      )}

      {phase === 'menu' && (
        <MainMenu
          settings={settings}
          onStart={startGame}
          onOpenSettings={() => setSettingsOpen(true)}
          onCycleTime={cycleTimePreset}
          onUpdateSettings={handleSettingsChange}
          onPlayClick={playUiClick}
        />
      )}

      {phase === 'playing' && (
        <GameHud
          hud={hud}
          sampler={engineRef.current?.sampler ?? null}
          showMinimap={settings.showMinimap}
          muted={settings.muted}
          multiplayerEnabled={settings.multiplayerEnabled}
          mpConnected={mpConnected}
          mpPlayerCount={mpPlayerCount}
          chatMessages={chatMessages}
          onSendChat={(text) => engineRef.current?.sendChat(text)}
          onToggleMute={toggleMute}
          onPause={pauseGame}
          onLockPointer={() => engineRef.current?.requestPointerLock()}
        />
      )}

      {toast && phase === 'playing' && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-30 -translate-x-1/2 rounded-lg border border-[#e2a03f]/45 bg-[#0b1210]/90 px-4 py-2 text-xs font-medium text-[#f8d08b] shadow-lg">
          {toast}
        </div>
      )}

      {phase === 'paused' && !settingsOpen && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#060a08]/78 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Paused"
        >
          <div className="w-full max-w-sm rounded-xl border border-white/12 bg-[#0d1512] p-6 shadow-2xl">
            <h2 className="font-display text-2xl font-semibold text-white">Expedition Paused</h2>
            <p className="mt-1 text-xs text-[#9cb0a5]">
              {hud.biomeLabel} · {hud.beaconsLit} of {hud.beaconsTarget} beacons ignited
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  playUiClick();
                  resumeGame();
                }}
                className="flex h-11 items-center justify-center gap-2 rounded-lg bg-[#e2a03f] text-sm font-semibold text-[#0b1210] transition-colors hover:bg-[#ebb158]"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Resume Exploration</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiClick();
                  setSettingsOpen(true);
                }}
                className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/12 bg-white/6 text-sm font-medium text-white transition-colors hover:bg-white/12"
              >
                <Settings className="h-4 w-4 text-[#c5d6cc]" />
                <span>Settings</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiClick();
                  engineRef.current?.respawnAtOrigin();
                  resumeGame();
                }}
                className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/4 text-sm font-medium text-[#c5d6cc] transition-colors hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Return to Base Camp</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiClick();
                  returnToMenu();
                }}
                className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/10 bg-transparent text-sm font-medium text-[#9cb0a5] transition-colors hover:bg-white/6 hover:text-white"
              >
                <Home className="h-4 w-4" />
                <span>Main Menu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === 'victory' && !settingsOpen && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#060a08]/78 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Expedition Complete"
        >
          <div className="w-full max-w-md rounded-xl border border-[#e2a03f]/35 bg-[#0d1512] p-7 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#e2a03f]/15 text-[#e2a03f]">
              <Award className="h-6 w-6" />
            </div>
            <h2 className="font-display text-2xl font-bold text-white">
              Ridge Network Restored
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#b4c4bb]">
              All {hud.beaconsTarget} alpine survey beacons are lit across the mountain frontier.
              Continue roaming the endless procedural peaks and villages or start a fresh seed.
            </p>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  playUiClick();
                  resumeGame();
                }}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#e2a03f] px-4 text-sm font-semibold text-[#0b1210] transition-colors hover:bg-[#ebb158]"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Keep Exploring</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playUiClick();
                  returnToMenu();
                }}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-white/12 bg-white/6 px-4 text-sm font-medium text-white transition-colors hover:bg-white/12"
              >
                <Home className="h-4 w-4" />
                <span>Main Menu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          hud={hud}
          onChange={handleSettingsChange}
          onPurgeCache={() => engineRef.current?.purgeCacheNow() ?? 0}
          onClose={() => setSettingsOpen(false)}
          onPlayClick={playUiClick}
        />
      )}
    </main>
  );
}
