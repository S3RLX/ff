import type { ChangeEvent } from 'react';
import {
  CloudRain,
  Compass,
  FolderPlus,
  Play,
  Settings,
  Sparkles,
  Sun,
  Upload,
  Users,
} from 'lucide-react';
import { BUILTIN_SKINS } from '../game/minecraftSkin';
import type { BuiltinSkinId, GameSettings, WeatherPreset } from '../game/types';

interface MainMenuProps {
  settings: GameSettings;
  onStart: () => void;
  onOpenCreateWorld: () => void;
  onOpenSettings: () => void;
  onCycleTime: () => void;
  onUpdateSettings: (next: GameSettings) => void;
  onPlayClick: () => void;
}

const QUICK_WEATHERS: WeatherPreset[] = ['auto', 'clear', 'rain', 'storm', 'snow'];

export function MainMenu({
  settings,
  onStart,
  onOpenCreateWorld,
  onOpenSettings,
  onCycleTime,
  onUpdateSettings,
  onPlayClick,
}: MainMenuProps) {
  const handleSkinUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        onPlayClick();
        onUpdateSettings({ ...settings, customSkinDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const cycleWeather = () => {
    onPlayClick();
    const idx = QUICK_WEATHERS.indexOf(settings.weatherPreset);
    const next = QUICK_WEATHERS[(idx + 1) % QUICK_WEATHERS.length];
    onUpdateSettings({ ...settings, weatherPreset: next });
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between bg-gradient-to-r from-[#070d0b]/86 via-[#070d0b]/45 to-transparent p-6 sm:p-10">
      {/* Top Advanced Status & Atmosphere Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs font-medium tracking-wide text-[#c5d6cc]">
          <Compass className="h-4 w-4 text-[#e2a03f]" />
          <span className="text-white">{settings.worldName}</span>
          <span className="text-white/25" aria-hidden="true">·</span>
          <span className="font-mono-tabular text-[#9cb0a5]">Seed {settings.worldSeed}</span>
          <span className="hidden text-white/25 sm:inline" aria-hidden="true">·</span>
          <span className="hidden capitalize text-[#9cb0a5] sm:inline">{settings.terrainPreset}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onPlayClick();
              onUpdateSettings({
                ...settings,
                renderStyle: settings.renderStyle === 'realistic' ? 'anime' : 'realistic',
              });
            }}
            className="flex items-center gap-2 rounded-lg border border-white/12 bg-[#0b1210]/86 px-3 py-2 text-xs font-medium text-[#e6ede9] transition-colors hover:bg-[#14201b] hover:text-white"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#e2a03f]" />
            <span>{settings.renderStyle === 'anime' ? 'Anime Cel' : 'Realistic PBR'}</span>
          </button>

          <button
            type="button"
            onClick={cycleWeather}
            className="flex items-center gap-2 rounded-lg border border-white/12 bg-[#0b1210]/86 px-3 py-2 text-xs font-medium capitalize text-[#e6ede9] transition-colors hover:bg-[#14201b] hover:text-white"
          >
            <CloudRain className="h-3.5 w-3.5 text-[#38bdf8]" />
            <span>{settings.weatherPreset} Weather</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onPlayClick();
              onCycleTime();
            }}
            className="flex items-center gap-2 rounded-lg border border-white/12 bg-[#0b1210]/86 px-3 py-2 text-xs font-medium capitalize text-[#e6ede9] transition-colors hover:bg-[#14201b] hover:text-white"
          >
            <Sun className="h-3.5 w-3.5 text-[#e2a03f]" />
            <span>{settings.timePreset} Sky</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onPlayClick();
              onUpdateSettings({
                ...settings,
                multiplayerEnabled: !settings.multiplayerEnabled,
              });
            }}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
              settings.multiplayerEnabled
                ? 'border-[#34d399]/40 bg-[#0b1210]/86 text-[#a7f3d0]'
                : 'border-white/12 bg-[#0b1210]/86 text-[#9cb0a5]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>{settings.multiplayerEnabled ? `Online · ${settings.roomId}` : 'Solo Mode'}</span>
          </button>
        </div>
      </div>

      {/* Main Title Lockup & Explorer Card */}
      <div className="my-auto max-w-xl">
        <div className="mb-3 flex items-center gap-3">
          <svg
            width="42"
            height="32"
            viewBox="0 0 42 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M2 28L13.5 7L21 19L27.5 10.5L40 28H2Z"
              stroke="#e2a03f"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M13.5 7L17.2 13.5L13.5 15.8L9.8 13.5L13.5 7Z"
              fill="#e2a03f"
              fillOpacity="0.25"
            />
            <circle cx="31" cy="6.5" r="2.5" fill="#34d399" />
          </svg>
          <span className="text-xs font-medium tracking-wider text-[#d4a359]">
            PBR &amp; Anime Frontier
          </span>
        </div>

        <h1 className="font-display text-balance text-5xl font-bold tracking-tight text-white sm:text-6xl">
          Rimbara
        </h1>

        <p className="mt-3 max-w-md text-sm leading-relaxed text-[#c9d6cf]">
          Procedural alpine wilderness with normal-mapped PBR shaders, volumetric god rays, dynamic
          storms with lightning wildfires, Foot IK locomotion, and multiplayer.
        </p>

        {/* Explorer Identity & Skin Selection */}
        <div className="mt-5 rounded-xl border border-white/12 bg-[#0b1210]/86 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="menu-name" className="mb-1 block text-[11px] font-medium text-[#9cb0a5]">
                Explorer Name
              </label>
              <input
                id="menu-name"
                type="text"
                maxLength={18}
                value={settings.playerName}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, playerName: e.target.value })
                }
                className="h-9 w-full rounded-lg border border-white/12 bg-[#070b09] px-3 text-xs text-white focus:border-[#e2a03f] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="menu-room" className="mb-1 block text-[11px] font-medium text-[#9cb0a5]">
                Multiplayer Room
              </label>
              <input
                id="menu-room"
                type="text"
                maxLength={24}
                value={settings.roomId}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, roomId: e.target.value })
                }
                className="font-mono-tabular h-9 w-full rounded-lg border border-white/12 bg-[#070b09] px-3 text-xs text-white focus:border-[#e2a03f] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {BUILTIN_SKINS.map((s) => {
              const active = !settings.customSkinDataUrl && settings.skinId === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onPlayClick();
                    onUpdateSettings({
                      ...settings,
                      skinId: s.id as BuiltinSkinId,
                      customSkinDataUrl: null,
                    });
                  }}
                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-[#e2a03f] bg-[#e2a03f]/18 text-[#f6c87a]'
                      : 'border-white/10 bg-white/4 text-[#b4c4bb] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-xs"
                    style={{ backgroundColor: s.shirt }}
                  />
                  <span>{s.label}</span>
                </button>
              );
            })}

            <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-dashed border-white/20 bg-white/4 px-2.5 py-1.5 text-[11px] font-medium text-[#d5e3db] hover:border-[#e2a03f] hover:text-white">
              <Upload className="h-3 w-3 text-[#e2a03f]" />
              <span>{settings.customSkinDataUrl ? 'Custom PNG Active' : 'Upload .PNG Skin'}</span>
              <input
                type="file"
                accept="image/png"
                onChange={handleSkinUpload}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {/* Primary & Secondary Menu Actions */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              onPlayClick();
              onStart();
            }}
            className="flex h-12 items-center gap-2.5 rounded-lg bg-[#e2a03f] px-6 text-sm font-semibold text-[#0b1210] transition-transform duration-150 hover:bg-[#ebb158] active:scale-[0.98]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Play World</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onPlayClick();
              onOpenCreateWorld();
            }}
            className="flex h-12 items-center gap-2 rounded-lg border border-[#e2a03f]/40 bg-[#0d1512]/90 px-5 text-sm font-medium text-[#f6c87a] transition-colors hover:bg-[#182621]"
          >
            <FolderPlus className="h-4 w-4 text-[#e2a03f]" />
            <span>Create / Select World</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onPlayClick();
              onOpenSettings();
            }}
            className="flex h-12 items-center gap-2 rounded-lg border border-white/15 bg-[#0d1512]/90 px-5 text-sm font-medium text-white transition-colors hover:bg-[#172520]"
          >
            <Settings className="h-4 w-4 text-[#c5d6cc]" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* Bottom Controls Hint Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4 text-xs text-[#a5b8ae]">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span>WASD Move</span>
          <span className="text-white/25" aria-hidden="true">·</span>
          <span>Shift Sprint</span>
          <span className="text-white/25" aria-hidden="true">·</span>
          <span>Space Jump / Swim</span>
          <span className="text-white/25" aria-hidden="true">·</span>
          <span>F Torch</span>
          <span className="text-white/25" aria-hidden="true">·</span>
          <span>V 1st/3rd Person</span>
          <span className="text-white/25" aria-hidden="true">·</span>
          <span>F3 Debug</span>
        </div>
        <span className="font-mono-tabular text-[11px] text-[#80948a]">
          Auto-Chunk {settings.chunkRadius * 2 + 1}×{settings.chunkRadius * 2 + 1} · Enter to Launch
        </span>
      </div>
    </div>
  );
}
