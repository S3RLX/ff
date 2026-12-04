import { useState, type FormEvent } from 'react';
import {
  Compass,
  Flashlight,
  MessageSquare,
  Pause,
  Send,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TerrainSampler } from '../game/noise';
import type { ChatMessageItem, HudSnapshot } from '../game/types';
import { MinimapGta6 } from './MinimapGta6';

interface GameHudProps {
  hud: HudSnapshot;
  sampler: TerrainSampler | null;
  showMinimap: boolean;
  muted: boolean;
  multiplayerEnabled: boolean;
  mpConnected: boolean;
  mpPlayerCount: number;
  chatMessages: ChatMessageItem[];
  onSendChat: (text: string) => void;
  onToggleMute: () => void;
  onPause: () => void;
  onLockPointer: () => void;
}

export function GameHud({
  hud,
  sampler,
  showMinimap,
  muted,
  multiplayerEnabled,
  mpConnected,
  mpPlayerCount,
  chatMessages,
  onSendChat,
  onToggleMute,
  onPause,
  onLockPointer,
}: GameHudProps) {
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState('');

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatText('');
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Perimeter Cluster */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Compass & Elevation Telemetry */}
        <div className="rounded-lg border border-white/10 bg-[#0b1210]/82 px-3.5 py-2 text-xs text-[#e6ede9]">
          <div className="flex items-center gap-2.5">
            <Compass className="h-4 w-4 text-[#e2a03f]" />
            <span className="font-mono-tabular font-semibold tracking-tight text-white">
              {hud.headingCardinal} {String(hud.headingDeg).padStart(3, '0')}°
            </span>
            <span className="text-white/30" aria-hidden="true">·</span>
            <span className="font-mono-tabular text-[#c6d6cd]">
              {hud.altitudeMeters.toLocaleString()}m
            </span>
            <span className="hidden text-white/30 sm:inline" aria-hidden="true">·</span>
            <span className="hidden text-[#9cb0a5] sm:inline">{hud.biomeLabel}</span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-[#8ea398]">
            <span className="font-mono-tabular">
              X {hud.posX} · Z {hud.posZ}
            </span>
            <span className="text-white/25" aria-hidden="true">·</span>
            <span className="font-mono-tabular">{hud.activeChunks} chunks</span>
            {hud.inWater && (
              <>
                <span className="text-white/25" aria-hidden="true">·</span>
                <span className="text-[#38bdf8]">Swimming</span>
              </>
            )}
          </div>
        </div>

        {/* Top-Right: Beacon Objective, Multiplayer & Quick Actions */}
        <div className="flex items-center gap-2">
          {multiplayerEnabled && (
            <div className="hidden items-center gap-2 rounded-lg border border-white/10 bg-[#0b1210]/82 px-3 py-2 text-xs sm:flex">
              <Users className={`h-3.5 w-3.5 ${mpConnected ? 'text-[#34d399]' : 'text-[#9cb0a5]'}`} />
              <span className="font-mono-tabular text-[#dbe6df]">
                {mpConnected ? `${mpPlayerCount} Online` : 'Connecting'}
              </span>
            </div>
          )}

          <div className="rounded-lg border border-white/10 bg-[#0b1210]/82 px-3.5 py-2 text-right text-xs">
            <div className="flex items-center justify-end gap-2">
              <span className="text-[#9cb0a5]">Ridge Beacons</span>
              <span className="font-mono-tabular font-semibold text-[#e2a03f]">
                {hud.beaconsLit} / {hud.beaconsTarget}
              </span>
            </div>
            {hud.nearestBeaconDist !== null && hud.nearestBeaconBearing !== null && (
              <div className="mt-0.5 font-mono-tabular text-[11px] text-[#b4c4bb]">
                Nearest {hud.nearestBeaconDist}m · {String(hud.nearestBeaconBearing).padStart(3, '0')}°
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-[#0b1210]/84 text-[#dbe6df] transition-colors hover:bg-[#16231e] hover:text-white"
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            className="pointer-events-auto flex h-10 items-center gap-1.5 rounded-lg border border-white/12 bg-[#0b1210]/84 px-3 text-xs font-medium text-[#dbe6df] transition-colors hover:bg-[#16231e] hover:text-white"
            aria-label="Pause Menu"
          >
            <Pause className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Menu</span>
          </button>
        </div>
      </div>

      {/* Subtle Center Reticle */}
      <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div
          className={`rounded-full transition-transform duration-150 ${
            hud.canActivateBeacon
              ? 'h-3 w-3 border-2 border-[#e2a03f] bg-[#e2a03f]/30 scale-125'
              : 'h-1.5 w-1.5 bg-white/75'
          }`}
        />
      </div>

      {/* Bottom Perimeter: GTA-6 Minimap (Left), Prompts (Center), Multiplayer Chat (Right) */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: GTA-6 Tactical Radar Minimap */}
        <div className="shrink-0">
          {showMinimap && <MinimapGta6 hud={hud} sampler={sampler} />}
        </div>

        {/* Bottom-Center: Action Prompts & Compact Controls */}
        <div className="hidden flex-col items-center gap-2 md:flex">
          {hud.canActivateBeacon && (
            <div className="rounded-lg border border-[#e2a03f]/45 bg-[#0b1210]/92 px-4 py-2 text-xs font-medium text-[#f8d08b]">
              Press <span className="font-mono-tabular font-semibold text-white">E</span> to Activate Ridge Beacon
            </div>
          )}

          <div className="flex items-center gap-2.5 rounded-lg bg-[#0b1210]/74 px-3.5 py-1.5 text-[11px] text-[#b4c4bb]">
            {!hud.pointerLocked && (
              <>
                <button
                  type="button"
                  onClick={onLockPointer}
                  className="pointer-events-auto font-medium text-[#e2a03f] underline-offset-2 hover:underline"
                >
                  Lock Mouse
                </button>
                <span className="text-white/25" aria-hidden="true">·</span>
              </>
            )}
            <span className="flex items-center gap-1">
              <Flashlight className={`h-3 w-3 ${hud.flashlightOn ? 'text-[#fde047]' : 'text-[#8ea398]'}`} />
              <span>F Torch</span>
            </span>
            <span className="text-white/25" aria-hidden="true">·</span>
            <span>V View</span>
            <span className="text-white/25" aria-hidden="true">·</span>
            <span>Esc Menu</span>
          </div>
        </div>

        {/* Bottom-Right: Live Multiplayer Chat */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          {multiplayerEnabled && chatOpen && (
            <div className="w-64 overflow-hidden rounded-lg border border-white/12 bg-[#0b1210]/90 shadow-xl sm:w-72">
              <div className="max-h-36 space-y-1.5 overflow-y-auto px-3 py-2 text-xs">
                {chatMessages.length === 0 ? (
                  <p className="text-[#80948a]">No messages in room yet.</p>
                ) : (
                  chatMessages.map((m) => (
                    <div key={m.id} className="leading-snug">
                      <span className="font-semibold text-[#e2a03f]">{m.senderName}: </span>
                      <span className="text-[#e6ede9]">{m.text}</span>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={handleChatSubmit} className="flex border-t border-white/10 bg-[#070c0a]">
                <input
                  type="text"
                  maxLength={180}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Say something..."
                  className="h-8 flex-1 bg-transparent px-2.5 text-xs text-white placeholder:text-[#6f8379] focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex h-8 w-8 items-center justify-center text-[#e2a03f] hover:text-[#f6c87a]"
                  aria-label="Send Message"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}

          {multiplayerEnabled && (
            <button
              type="button"
              onClick={() => setChatOpen((v) => !v)}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-[#0b1210]/84 px-3 text-xs font-medium text-[#dbe6df] transition-colors hover:bg-[#16231e] hover:text-white"
            >
              <MessageSquare className="h-3.5 w-3.5 text-[#e2a03f]" />
              <span>Chat {chatMessages.length > 0 ? `(${chatMessages.length})` : ''}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
