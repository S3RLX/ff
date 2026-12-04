import { useState, type ChangeEvent } from 'react';
import { RefreshCw, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { BUILTIN_SKINS } from '../game/minecraftSkin';
import {
  DEFAULT_SETTINGS,
  type BuiltinSkinId,
  type CameraPerspective,
  type CloudQuality,
  type GameSettings,
  type GraphicsQuality,
  type HudSnapshot,
  type RenderStyle,
  type ShadowQuality,
  type TimePreset,
  type WeatherPreset,
} from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  hud: HudSnapshot;
  onChange: (next: GameSettings) => void;
  onPurgeCache: () => number;
  onClose: () => void;
  onPlayClick: () => void;
}

type SettingsTab = 'graphics' | 'shaders' | 'atmosphere' | 'character' | 'controls';

const QUALITY_PRESETS: Array<{ id: GraphicsQuality; label: string; chunks: number; clouds: CloudQuality }> = [
  { id: 'low', label: 'Low', chunks: 2, clouds: 'standard' },
  { id: 'medium', label: 'Medium', chunks: 3, clouds: 'standard' },
  { id: 'high', label: 'High', chunks: 3, clouds: 'high' },
  { id: 'ultra', label: 'Ultra', chunks: 4, clouds: 'high' },
];

const TIME_PRESETS: Array<{ id: TimePreset; label: string }> = [
  { id: 'dawn', label: 'Dawn' },
  { id: 'morning', label: 'Morning' },
  { id: 'noon', label: 'Noon' },
  { id: 'golden', label: 'Golden Hour' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'night', label: 'Night' },
];

const WEATHER_MODES: Array<{ id: WeatherPreset; label: string }> = [
  { id: 'auto', label: 'Dynamic Auto' },
  { id: 'clear', label: 'Clear Sky' },
  { id: 'rain', label: 'Rain' },
  { id: 'storm', label: 'Lightning Storm' },
  { id: 'snow', label: 'Snowfall' },
];

export function SettingsModal({
  settings,
  hud,
  onChange,
  onPurgeCache,
  onClose,
  onPlayClick,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('graphics');
  const [seedInput, setSeedInput] = useState(String(settings.worldSeed));
  const [purgeNotice, setPurgeNotice] = useState<string | null>(null);

  const update = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  const applyQualityPreset = (preset: (typeof QUALITY_PRESETS)[number]) => {
    onPlayClick();
    onChange({
      ...settings,
      quality: preset.id,
      chunkRadius: preset.chunks,
      cloudQuality: preset.clouds,
      shadowsEnabled: preset.id !== 'low',
      shadowQuality: preset.id === 'low' ? 'low' : preset.id === 'medium' ? 'medium' : 'high',
      ssaoEnabled: preset.id === 'high' || preset.id === 'ultra',
      bloomEnabled: preset.id !== 'low',
      godRaysEnabled: preset.id !== 'low',
    });
  };

  const applySeed = () => {
    onPlayClick();
    const parsed = parseInt(seedInput.replace(/[^0-9]/g, ''), 10);
    const validSeed =
      Number.isFinite(parsed) && parsed > 0
        ? parsed % 999999
        : Math.floor(10000 + Math.random() * 89999);
    setSeedInput(String(validSeed));
    update('worldSeed', validSeed);
  };

  const randomizeSeed = () => {
    onPlayClick();
    const nextSeed = Math.floor(10000 + Math.random() * 89999);
    setSeedInput(String(nextSeed));
    update('worldSeed', nextSeed);
  };

  const handleSkinUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        onPlayClick();
        update('customSkinDataUrl', reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePurge = () => {
    onPlayClick();
    const removed = onPurgeCache();
    setPurgeNotice(`Cleared ${removed} inactive chunks from memory`);
    window.setTimeout(() => setPurgeNotice(null), 2400);
  };

  const resetDefaults = () => {
    onPlayClick();
    setSeedInput(String(DEFAULT_SETTINGS.worldSeed));
    onChange({ ...DEFAULT_SETTINGS });
  };

  const renderToggle = (
    title: string,
    desc: string,
    active: boolean,
    onToggle: () => void,
  ) => (
    <div className="flex items-center justify-between border-t border-white/8 pt-4">
      <div>
        <div className="text-sm font-medium text-white">{title}</div>
        <div className="text-xs text-[#8da196]">{desc}</div>
      </div>
      <button
        type="button"
        onClick={() => {
          onPlayClick();
          onToggle();
        }}
        className={`min-w-[68px] rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
          active
            ? 'border-[#e2a03f] bg-[#e2a03f] text-[#0b1210]'
            : 'border-white/12 bg-white/5 text-[#b4c4bb]'
        }`}
      >
        {active ? 'On' : 'Off'}
      </button>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060a08]/80 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div className="w-full max-w-2xl rounded-xl border border-white/12 bg-[#0d1512] text-[#f2f5f3] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-tight text-white">
              Settings
            </h2>
            <p className="mt-0.5 text-xs text-[#9cb0a5]">
              PBR &amp; Anime shaders, SSAO, Neo Bloom, weather, Foot IK, skins, and multiplayer
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onPlayClick();
              onClose();
            }}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#c7d4cc] transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close Settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap items-center gap-1 border-b border-white/10 bg-[#0a100e] px-6 py-2.5">
          {(
            [
              { id: 'graphics', label: 'Graphics & Cache' },
              { id: 'shaders', label: 'Shaders & Post-FX' },
              { id: 'atmosphere', label: 'Weather & Sky' },
              { id: 'character', label: 'Skin & MP' },
              { id: 'controls', label: 'Controls & Audio' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onPlayClick();
                setTab(item.id);
              }}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                tab === item.id
                  ? 'bg-[#e2a03f] text-[#0b1210]'
                  : 'text-[#9cb0a5] hover:bg-white/6 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="max-h-[60vh] space-y-5 overflow-y-auto px-6 py-5">
          {tab === 'graphics' && (
            <>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-white">Graphics Preset</span>
                  <span className="font-mono-tabular text-xs text-[#9cb0a5]">
                    {settings.quality.toUpperCase()}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {QUALITY_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyQualityPreset(p)}
                      className={`whitespace-nowrap rounded-lg border py-2.5 text-xs font-medium transition-colors ${
                        settings.quality === p.id
                          ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                          : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="chunk-radius" className="text-sm font-medium text-white">
                    Chunk Render Distance
                  </label>
                  <span className="font-mono-tabular text-xs text-[#e2a03f]">
                    {settings.chunkRadius} radius ({(settings.chunkRadius * 2 + 1) ** 2} chunks)
                  </span>
                </div>
                <input
                  id="chunk-radius"
                  type="range"
                  min={2}
                  max={5}
                  step={1}
                  value={settings.chunkRadius}
                  onChange={(e) => update('chunkRadius', Number(e.target.value))}
                  className="alpine-slider"
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="fov-slider" className="text-sm font-medium text-white">
                    Field of View
                  </label>
                  <span className="font-mono-tabular text-xs text-[#e2a03f]">{settings.fov}°</span>
                </div>
                <input
                  id="fov-slider"
                  type="range"
                  min={60}
                  max={100}
                  step={2}
                  value={settings.fov}
                  onChange={(e) => update('fov', Number(e.target.value))}
                  className="alpine-slider"
                />
              </div>

              {renderToggle(
                'GTA-Style Minimap',
                'Show bottom-left rotating topographic radar',
                settings.showMinimap,
                () => update('showMinimap', !settings.showMinimap),
              )}

              {renderToggle(
                'F3 Debug Panel',
                'Minecraft-style live FPS, Chunk, Foot IK, and GPU telemetry',
                settings.showDebugPanel,
                () => update('showDebugPanel', !settings.showDebugPanel),
              )}

              {/* Auto Remove Cache & GPU Memory */}
              <div className="space-y-3 border-t border-white/8 pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-white">Auto Remove Cache</div>
                    <div className="text-xs text-[#8da196]">
                      Automatically frees distant chunk geometries &amp; GPU buffers
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onPlayClick();
                      update('autoCleanCache', !settings.autoCleanCache);
                    }}
                    className={`min-w-[68px] rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                      settings.autoCleanCache
                        ? 'border-[#e2a03f] bg-[#e2a03f] text-[#0b1210]'
                        : 'border-white/12 bg-white/5 text-[#b4c4bb]'
                    }`}
                  >
                    {settings.autoCleanCache ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/8 bg-[#080e0c] px-3.5 py-2.5 text-xs">
                  <div className="font-mono-tabular text-[#9cb0a5]">
                    {hud.gpuGeometries} geometries · {hud.gpuTextures} textures · {hud.cachedDisposedChunks} purged
                  </div>
                  <button
                    type="button"
                    onClick={handlePurge}
                    className="flex items-center gap-1.5 rounded-md border border-white/12 bg-white/6 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/12"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[#e2a03f]" />
                    <span>Purge Cache</span>
                  </button>
                </div>
                {purgeNotice && (
                  <p className="text-xs font-medium text-[#34d399]">{purgeNotice}</p>
                )}
              </div>

              {/* World Seed */}
              <div className="border-t border-white/8 pt-4">
                <div className="mb-2 text-sm font-medium text-white">Procedural World Seed</div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value)}
                    className="font-mono-tabular h-10 flex-1 rounded-lg border border-white/12 bg-[#080e0c] px-3 text-sm text-white focus:border-[#e2a03f] focus:outline-none"
                    aria-label="World Seed"
                  />
                  <button
                    type="button"
                    onClick={applySeed}
                    className="whitespace-nowrap h-10 rounded-lg border border-white/12 bg-white/8 px-4 text-xs font-medium text-white hover:bg-white/14"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={randomizeSeed}
                    className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/12 bg-white/5 px-3.5 text-xs font-medium text-[#c7d4cc] hover:bg-white/12 hover:text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    New Seed
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'shaders' && (
            <>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-white">Render Visual Style</span>
                  <span className="font-mono-tabular text-xs text-[#e2a03f]">
                    {settings.renderStyle === 'anime' ? 'ANIME CEL' : 'REALISTIC PBR'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'realistic', label: 'Realistic PBR + Normal Map' },
                      { id: 'anime', label: 'Anime Cel-Shaded Graphics' },
                    ] as Array<{ id: RenderStyle; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onPlayClick();
                        update('renderStyle', opt.id);
                      }}
                      className={`rounded-lg border py-2.5 text-xs font-medium transition-colors ${
                        settings.renderStyle === opt.id
                          ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                          : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {renderToggle(
                'SSAO (Ambient Occlusion)',
                'Contact crevice depth occlusion across terrain, cabins & trees',
                settings.ssaoEnabled,
                () => update('ssaoEnabled', !settings.ssaoEnabled),
              )}

              {renderToggle(
                'Neo Bloom Shader',
                'Luminous HDR bloom on sun disc, aurora, beacons, lightning & fire',
                settings.bloomEnabled,
                () => update('bloomEnabled', !settings.bloomEnabled),
              )}

              {renderToggle(
                'Screen-Space God Rays',
                'Radial sunlight scattering beams through mountain ridges',
                settings.godRaysEnabled,
                () => update('godRaysEnabled', !settings.godRaysEnabled),
              )}

              {renderToggle(
                'Optical Lens Flare',
                'Anamorphic sun streak and chromatic aperture ghosts',
                settings.lensFlareEnabled,
                () => update('lensFlareEnabled', !settings.lensFlareEnabled),
              )}

              {renderToggle(
                'Volumetric Light Cones',
                'Atmospheric sun shafts & volumetric tactical flashlight beam',
                settings.volumetricLightEnabled,
                () => update('volumetricLightEnabled', !settings.volumetricLightEnabled),
              )}

              {renderToggle(
                'SEUS Underwater Refraction & Absorption',
                'Liquid screen refraction, caustic sun shafts & Beer-Lambert depth tint when submerged',
                settings.underwaterFxEnabled,
                () => update('underwaterFxEnabled', !settings.underwaterFxEnabled),
              )}

              {renderToggle(
                'Submerged Riverbed Caustics',
                'Animated dual-layer water caustics & shoreline wetness on riverbeds',
                settings.causticsEnabled,
                () => update('causticsEnabled', !settings.causticsEnabled),
              )}

              <div className="space-y-3 border-t border-white/8 pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-white">Shadow Map &amp; Resolution</div>
                    <div className="text-xs text-[#8da196]">PCF Soft Shadow Map resolution</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onPlayClick();
                      update('shadowsEnabled', !settings.shadowsEnabled);
                    }}
                    className={`min-w-[68px] rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                      settings.shadowsEnabled
                        ? 'border-[#e2a03f] bg-[#e2a03f] text-[#0b1210]'
                        : 'border-white/12 bg-white/5 text-[#b4c4bb]'
                    }`}
                  >
                    {settings.shadowsEnabled ? 'On' : 'Off'}
                  </button>
                </div>

                {settings.shadowsEnabled && (
                  <div className="grid grid-cols-3 gap-2">
                    {(['low', 'medium', 'high'] as ShadowQuality[]).map((sq) => (
                      <button
                        key={sq}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          update('shadowQuality', sq);
                        }}
                        className={`rounded-lg border py-2 text-xs font-medium capitalize transition-colors ${
                          settings.shadowQuality === sq
                            ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                            : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8'
                        }`}
                      >
                        {sq} ({sq === 'low' ? '1024' : sq === 'medium' ? '1536' : '2048'})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'atmosphere' && (
            <>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-white">Weather Simulation</span>
                  <span className="font-mono-tabular text-xs text-[#38bdf8]">
                    {hud.weatherLabel}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {WEATHER_MODES.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        onPlayClick();
                        update('weatherPreset', w.id);
                      }}
                      className={`rounded-lg border py-2 text-xs font-medium transition-colors ${
                        settings.weatherPreset === w.id
                          ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                          : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-[#8da196]">
                  Thunderstorms spawn random 3D lightning bolts that can strike and ignite trees, spreading wildfire embers across nearby pine groves.
                </p>
              </div>

              <div className="border-t border-white/8 pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-white">Time of Day</span>
                  <span className="font-mono-tabular text-xs text-[#9cb0a5]">
                    {TIME_PRESETS.find((t) => t.id === settings.timePreset)?.label}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {TIME_PRESETS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        onPlayClick();
                        update('timePreset', t.id);
                      }}
                      className={`whitespace-nowrap rounded-lg border py-2 text-xs font-medium transition-colors ${
                        settings.timePreset === t.id
                          ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                          : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {renderToggle(
                'Dynamic Day-Night Cycle',
                'Continuously advance sun elevation and starlight',
                settings.autoDayCycle,
                () => update('autoDayCycle', !settings.autoDayCycle),
              )}

              <div className="space-y-3 border-t border-white/8 pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-white">Aurora Borealis Sky Shader</div>
                    <div className="text-xs text-[#8da196]">
                      Shimmering emerald and violet polar curtains at dusk &amp; night
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onPlayClick();
                      update('auroraEnabled', !settings.auroraEnabled);
                    }}
                    className={`min-w-[68px] rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                      settings.auroraEnabled
                        ? 'border-[#e2a03f] bg-[#e2a03f] text-[#0b1210]'
                        : 'border-white/12 bg-white/5 text-[#b4c4bb]'
                    }`}
                  >
                    {settings.auroraEnabled ? 'On' : 'Off'}
                  </button>
                </div>

                {settings.auroraEnabled && (
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <label htmlFor="aurora-int" className="text-xs font-medium text-[#c7d4cc]">
                        Aurora Intensity
                      </label>
                      <span className="font-mono-tabular text-xs text-[#e2a03f]">
                        {Math.round(settings.auroraIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      id="aurora-int"
                      type="range"
                      min={0.2}
                      max={2.0}
                      step={0.05}
                      value={settings.auroraIntensity}
                      onChange={(e) => update('auroraIntensity', Number(e.target.value))}
                      className="alpine-slider"
                    />
                  </div>
                )}
              </div>

              <div className="border-t border-white/8 pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-white">Volumetric Clouds</span>
                  <span className="font-mono-tabular text-xs text-[#9cb0a5]">
                    {settings.cloudQuality.toUpperCase()}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'off', label: 'Off' },
                      { id: 'standard', label: 'Standard' },
                      { id: 'high', label: 'High Detail' },
                    ] as Array<{ id: CloudQuality; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onPlayClick();
                        update('cloudQuality', opt.id);
                      }}
                      className={`whitespace-nowrap rounded-lg border py-2.5 text-xs font-medium transition-colors ${
                        settings.cloudQuality === opt.id
                          ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                          : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="cloud-cov" className="text-sm font-medium text-white">
                    Cloud Coverage
                  </label>
                  <span className="font-mono-tabular text-xs text-[#e2a03f]">
                    {Math.round(settings.cloudCoverage * 100)}%
                  </span>
                </div>
                <input
                  id="cloud-cov"
                  type="range"
                  min={0.15}
                  max={0.85}
                  step={0.05}
                  value={settings.cloudCoverage}
                  onChange={(e) => update('cloudCoverage', Number(e.target.value))}
                  className="alpine-slider"
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="fog-dens" className="text-sm font-medium text-white">
                    Atmospheric Mist &amp; Fog
                  </label>
                  <span className="font-mono-tabular text-xs text-[#e2a03f]">
                    {Math.round(settings.fogDensity * 100)}%
                  </span>
                </div>
                <input
                  id="fog-dens"
                  type="range"
                  min={0.3}
                  max={1.8}
                  step={0.05}
                  value={settings.fogDensity}
                  onChange={(e) => update('fogDensity', Number(e.target.value))}
                  className="alpine-slider"
                />
              </div>
            </>
          )}

          {tab === 'character' && (
            <>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-white">Minecraft Character Skin</span>
                  {settings.customSkinDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        onPlayClick();
                        update('customSkinDataUrl', null);
                      }}
                      className="text-xs text-[#e2a03f] hover:underline"
                    >
                      Clear Custom PNG
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {BUILTIN_SKINS.map((s) => {
                    const active = !settings.customSkinDataUrl && settings.skinId === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          onChange({
                            ...settings,
                            skinId: s.id as BuiltinSkinId,
                            customSkinDataUrl: null,
                          });
                        }}
                        className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                            : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8 hover:text-white'
                        }`}
                      >
                        <span
                          className="h-4 w-4 shrink-0 rounded-sm border border-white/25"
                          style={{ backgroundColor: s.shirt }}
                        />
                        <span className="truncate">{s.label}</span>
                      </button>
                    );
                  })}
                </div>

                <label className="mt-3 flex cursor-pointer items-center justify-between rounded-lg border border-dashed border-white/20 bg-[#080e0c] px-4 py-3 text-xs transition-colors hover:border-[#e2a03f]">
                  <div className="flex items-center gap-2.5">
                    <Upload className="h-4 w-4 text-[#e2a03f]" />
                    <div>
                      <div className="font-medium text-white">
                        {settings.customSkinDataUrl
                          ? 'Custom Minecraft PNG Loaded'
                          : 'Upload Minecraft Skin (.png 64×64 or 64×32)'}
                      </div>
                      <div className="text-[11px] text-[#8da196]">
                        Works offline &amp; syncs automatically in multiplayer
                      </div>
                    </div>
                  </div>
                  <input
                    type="file"
                    accept="image/png"
                    onChange={handleSkinUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              {renderToggle(
                'Ground-Adaptive Foot IK',
                'Dynamically adjusts pelvis & foot elevation on steep alpine slopes',
                settings.footIkEnabled,
                () => update('footIkEnabled', !settings.footIkEnabled),
              )}

              <div className="space-y-4 border-t border-white/8 pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-white">Real-Time Multiplayer</div>
                    <div className="text-xs text-[#8da196]">
                      Sync explorers, skins, beacons, and live chat over WebSockets
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onPlayClick();
                      update('multiplayerEnabled', !settings.multiplayerEnabled);
                    }}
                    className={`min-w-[68px] rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                      settings.multiplayerEnabled
                        ? 'border-[#e2a03f] bg-[#e2a03f] text-[#0b1210]'
                        : 'border-white/12 bg-white/5 text-[#b4c4bb]'
                    }`}
                  >
                    {settings.multiplayerEnabled ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="player-name" className="mb-1.5 block text-xs font-medium text-[#c7d4cc]">
                      Explorer Name
                    </label>
                    <input
                      id="player-name"
                      type="text"
                      maxLength={18}
                      value={settings.playerName}
                      onChange={(e) => update('playerName', e.target.value)}
                      className="h-10 w-full rounded-lg border border-white/12 bg-[#080e0c] px-3 text-sm text-white focus:border-[#e2a03f] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="room-id" className="mb-1.5 block text-xs font-medium text-[#c7d4cc]">
                      Room Channel
                    </label>
                    <input
                      id="room-id"
                      type="text"
                      maxLength={24}
                      value={settings.roomId}
                      onChange={(e) => update('roomId', e.target.value)}
                      className="font-mono-tabular h-10 w-full rounded-lg border border-white/12 bg-[#080e0c] px-3 text-sm text-white focus:border-[#e2a03f] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'controls' && (
            <>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-white">Camera Perspective (Key V)</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'first', label: 'First Person' },
                      { id: 'third', label: 'Third Person Character' },
                    ] as Array<{ id: CameraPerspective; label: string }>
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onPlayClick();
                        update('perspective', p.id);
                      }}
                      className={`whitespace-nowrap rounded-lg border py-2.5 text-xs font-medium transition-colors ${
                        settings.perspective === p.id
                          ? 'border-[#e2a03f] bg-[#e2a03f]/15 text-[#f6c87a]'
                          : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="mouse-sens" className="text-sm font-medium text-white">
                    Look Sensitivity
                  </label>
                  <span className="font-mono-tabular text-xs text-[#e2a03f]">
                    {settings.mouseSensitivity.toFixed(1)}x
                  </span>
                </div>
                <input
                  id="mouse-sens"
                  type="range"
                  min={0.3}
                  max={2.5}
                  step={0.1}
                  value={settings.mouseSensitivity}
                  onChange={(e) => update('mouseSensitivity', Number(e.target.value))}
                  className="alpine-slider"
                />
              </div>

              {renderToggle(
                'Invert Vertical Look',
                'Flip upward/downward camera pitch',
                settings.invertY,
                () => update('invertY', !settings.invertY),
              )}

              <div className="space-y-4 border-t border-white/8 pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-white">Master Audio</div>
                    <div className="text-xs text-[#8da196]">Wind, rain, thunder, footsteps &amp; chimes</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onPlayClick();
                      update('muted', !settings.muted);
                    }}
                    className={`min-w-[82px] rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                      !settings.muted
                        ? 'border-[#e2a03f] bg-[#e2a03f] text-[#0b1210]'
                        : 'border-white/12 bg-white/5 text-[#b4c4bb]'
                    }`}
                  >
                    {settings.muted ? 'Muted' : 'Active'}
                  </button>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label htmlFor="amb-vol" className="text-sm font-medium text-white">
                      Wind &amp; Rain Ambience
                    </label>
                    <span className="font-mono-tabular text-xs text-[#e2a03f]">
                      {Math.round(settings.ambientVolume * 100)}%
                    </span>
                  </div>
                  <input
                    id="amb-vol"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.ambientVolume}
                    onChange={(e) => update('ambientVolume', Number(e.target.value))}
                    className="alpine-slider"
                  />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label htmlFor="sfx-vol" className="text-sm font-medium text-white">
                      Thunder, Footsteps &amp; Chimes
                    </label>
                    <span className="font-mono-tabular text-xs text-[#e2a03f]">
                      {Math.round(settings.sfxVolume * 100)}%
                    </span>
                  </div>
                  <input
                    id="sfx-vol"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.sfxVolume}
                    onChange={(e) => update('sfxVolume', Number(e.target.value))}
                    className="alpine-slider"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 bg-[#0a100e] px-6 py-3.5">
          <button
            type="button"
            onClick={resetDefaults}
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-[#9cb0a5] transition-colors hover:bg-white/6 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={() => {
              onPlayClick();
              onClose();
            }}
            className="rounded-lg bg-[#e2a03f] px-5 py-2 text-xs font-semibold text-[#0b1210] transition-colors hover:bg-[#eab25b]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
