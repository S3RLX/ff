import { useState } from 'react';
import {
  CloudRain,
  Compass,
  Mountain,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Trees,
  Waves,
  X,
} from 'lucide-react';
import type {
  GameMode,
  RenderStyle,
  TerrainPreset,
  TimePreset,
  WeatherPreset,
  WorldSlot,
} from '../game/types';

interface CreateWorldModalProps {
  worlds: WorldSlot[];
  onCreateAndPlay: (slot: WorldSlot) => void;
  onSelectAndPlay: (slot: WorldSlot) => void;
  onDeleteWorld: (id: string) => void;
  onClose: () => void;
  onPlayClick: () => void;
}

const TERRAIN_OPTIONS: Array<{
  id: TerrainPreset;
  label: string;
  desc: string;
  icon: typeof Mountain;
}> = [
  { id: 'alpine', label: 'Alpine Peaks', desc: 'Steep ridges & glacial valleys', icon: Mountain },
  { id: 'valley', label: 'Pine Valley', desc: 'Dense timberlands & rolling hills', icon: Trees },
  { id: 'rivers', label: 'River Basins', desc: 'Wide winding rivers & islands', icon: Waves },
];

const WEATHER_OPTIONS: Array<{ id: WeatherPreset; label: string }> = [
  { id: 'auto', label: 'Dynamic Weather' },
  { id: 'clear', label: 'Clear Sky' },
  { id: 'rain', label: 'Mountain Rain' },
  { id: 'storm', label: 'Thunderstorm' },
  { id: 'snow', label: 'Snowfall' },
];

const DEFAULT_WORLD_NAMES = [
  'Northridge Timber',
  'Cedar Peak',
  'Silvercreek Pass',
  'Aurora Valley',
  'Frostwatch Basin',
];

export function CreateWorldModal({
  worlds,
  onCreateAndPlay,
  onSelectAndPlay,
  onDeleteWorld,
  onClose,
  onPlayClick,
}: CreateWorldModalProps) {
  const [tab, setTab] = useState<'create' | 'saved'>('create');
  const [name, setName] = useState(
    () => DEFAULT_WORLD_NAMES[Math.floor(Math.random() * DEFAULT_WORLD_NAMES.length)],
  );
  const [seedInput, setSeedInput] = useState(() =>
    String(Math.floor(10000 + Math.random() * 89999)),
  );
  const [terrainPreset, setTerrainPreset] = useState<TerrainPreset>('alpine');
  const [gameMode, setGameMode] = useState<GameMode>('expedition');
  const [weatherPreset, setWeatherPreset] = useState<WeatherPreset>('auto');
  const [renderStyle, setRenderStyle] = useState<RenderStyle>('realistic');
  const [timePreset, setTimePreset] = useState<TimePreset>('dusk');

  const handleRandomSeed = () => {
    onPlayClick();
    setSeedInput(String(Math.floor(10000 + Math.random() * 89999)));
  };

  const handleCreate = () => {
    onPlayClick();
    const parsed = parseInt(seedInput.replace(/[^0-9]/g, ''), 10);
    const seed =
      Number.isFinite(parsed) && parsed > 0
        ? parsed % 999999
        : Math.floor(10000 + Math.random() * 89999);
    const now = Date.now();
    const slot: WorldSlot = {
      id: `world-${now}`,
      name: name.trim() || 'New Alpine World',
      seed,
      terrainPreset,
      gameMode,
      weatherPreset,
      renderStyle,
      timePreset,
      createdAt: now,
      lastPlayedAt: now,
    };
    onCreateAndPlay(slot);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060a08]/82 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Create World"
    >
      <div className="w-full max-w-2xl rounded-xl border border-white/14 bg-[#0d1512] text-[#f2f5f3] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <Compass className="h-5 w-5 text-[#e2a03f]" />
            <div>
              <h2 className="font-display text-xl font-semibold tracking-tight text-white">
                World Generator
              </h2>
              <p className="text-xs text-[#9cb0a5]">
                Create a custom procedural seed or resume a saved frontier
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onPlayClick();
              onClose();
            }}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#c7d4cc] transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close World Generator"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="flex items-center gap-2 border-b border-white/10 bg-[#0a100e] px-6 py-2.5">
          <button
            type="button"
            onClick={() => {
              onPlayClick();
              setTab('create');
            }}
            className={`flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === 'create'
                ? 'bg-[#e2a03f] text-[#0b1210]'
                : 'text-[#9cb0a5] hover:bg-white/6 hover:text-white'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create New World</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onPlayClick();
              setTab('saved');
            }}
            className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === 'saved'
                ? 'bg-[#e2a03f] text-[#0b1210]'
                : 'text-[#9cb0a5] hover:bg-white/6 hover:text-white'
            }`}
          >
            Saved Worlds ({worlds.length})
          </button>
        </div>

        {/* Content */}
        <div className="max-h-[60vh] space-y-5 overflow-y-auto px-6 py-5">
          {tab === 'create' ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cw-name" className="mb-1.5 block text-xs font-medium text-[#c7d4cc]">
                    World Name
                  </label>
                  <input
                    id="cw-name"
                    type="text"
                    maxLength={28}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-10 w-full rounded-lg border border-white/12 bg-[#080e0c] px-3 text-sm text-white focus:border-[#e2a03f] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="cw-seed" className="mb-1.5 block text-xs font-medium text-[#c7d4cc]">
                    World Seed
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="cw-seed"
                      type="text"
                      value={seedInput}
                      onChange={(e) => setSeedInput(e.target.value)}
                      className="font-mono-tabular h-10 flex-1 rounded-lg border border-white/12 bg-[#080e0c] px-3 text-sm text-white focus:border-[#e2a03f] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleRandomSeed}
                      className="flex h-10 items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3 text-xs font-medium text-[#c7d4cc] hover:bg-white/12 hover:text-white"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Random</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Terrain Generation Preset */}
              <div>
                <div className="mb-2 text-xs font-medium text-[#c7d4cc]">Terrain Biome Generator</div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {TERRAIN_OPTIONS.map((t) => {
                    const Icon = t.icon;
                    const active = terrainPreset === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          setTerrainPreset(t.id);
                        }}
                        className={`rounded-lg border p-3 text-left transition-colors ${
                          active
                            ? 'border-[#e2a03f] bg-[#e2a03f]/15'
                            : 'border-white/10 bg-white/4 hover:bg-white/8'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-white">
                          <Icon className={`h-4 w-4 ${active ? 'text-[#e2a03f]' : 'text-[#9cb0a5]'}`} />
                          <span>{t.label}</span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#9cb0a5]">{t.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Game Mode & Render Style */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-2 text-xs font-medium text-[#c7d4cc]">Game Mode</div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'expedition', label: 'Expedition' },
                        { id: 'creative', label: 'Creative Roam' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          setGameMode(m.id);
                        }}
                        className={`rounded-lg border py-2.5 text-xs font-medium transition-colors ${
                          gameMode === m.id
                            ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                            : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#c7d4cc]">
                    <Sparkles className="h-3.5 w-3.5 text-[#e2a03f]" />
                    <span>Visual Shader Style</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'realistic', label: 'Realistic PBR' },
                        { id: 'anime', label: 'Anime Cel' },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          setRenderStyle(r.id);
                        }}
                        className={`rounded-lg border py-2.5 text-xs font-medium transition-colors ${
                          renderStyle === r.id
                            ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                            : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Weather & Starting Time */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#c7d4cc]">
                    <CloudRain className="h-3.5 w-3.5 text-[#38bdf8]" />
                    <span>Weather System</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {WEATHER_OPTIONS.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          setWeatherPreset(w.id);
                        }}
                        className={`rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                          weatherPreset === w.id
                            ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                            : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8'
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-medium text-[#c7d4cc]">Starting Sky</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['dawn', 'noon', 'golden', 'dusk', 'night'] as const).map((tp) => (
                      <button
                        key={tp}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          setTimePreset(tp);
                        }}
                        className={`rounded-md border px-2.5 py-1.5 text-[11px] font-medium capitalize transition-colors ${
                          timePreset === tp
                            ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                            : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8'
                        }`}
                      >
                        {tp}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-2.5">
              {worlds.length === 0 ? (
                <div className="rounded-lg border border-white/10 bg-[#080e0c] p-6 text-center text-xs text-[#8da196]">
                  No saved worlds yet. Create one in the "Create New World" tab.
                </div>
              ) : (
                worlds.map((slot) => (
                  <div
                    key={slot.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#080e0c] p-3.5"
                  >
                    <div>
                      <div className="text-sm font-semibold text-white">{slot.name}</div>
                      <div className="font-mono-tabular mt-0.5 text-[11px] text-[#9cb0a5]">
                        Seed {slot.seed} · {slot.terrainPreset} · {slot.gameMode} · {slot.renderStyle}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          onSelectAndPlay(slot);
                        }}
                        className="flex h-9 items-center gap-1.5 rounded-lg bg-[#e2a03f] px-3.5 text-xs font-semibold text-[#0b1210] hover:bg-[#ebb158]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Play</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          onDeleteWorld(slot.id);
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#9cb0a5] hover:bg-red-500/20 hover:text-red-300"
                        aria-label={`Delete ${slot.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {tab === 'create' && (
          <div className="flex items-center justify-end gap-3 border-t border-white/10 bg-[#0a100e] px-6 py-3.5">
            <button
              type="button"
              onClick={() => {
                onPlayClick();
                onClose();
              }}
              className="rounded-lg border border-white/12 px-4 py-2 text-xs font-medium text-[#c7d4cc] hover:bg-white/6 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCreate}
              className="flex items-center gap-2 rounded-lg bg-[#e2a03f] px-5 py-2 text-xs font-semibold text-[#0b1210] transition-colors hover:bg-[#ebb158]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Create &amp; Play World</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
