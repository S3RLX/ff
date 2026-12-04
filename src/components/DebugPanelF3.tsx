import type { GameSettings, HudSnapshot } from '../game/types';

interface DebugPanelF3Props {
  hud: HudSnapshot;
  settings: GameSettings;
}

export function DebugPanelF3({ hud, settings }: DebugPanelF3Props) {
  const { debug } = hud;
  const activeShaders = [
    'PBR',
    'NormalMap',
    'SEUSWater',
    settings.causticsEnabled ? 'Caustics' : null,
    settings.underwaterFxEnabled ? 'UnderwaterFX' : null,
    settings.renderStyle === 'anime' ? 'AnimeCel' : null,
    settings.ssaoEnabled ? 'SSAO' : null,
    settings.bloomEnabled ? 'NeoBloom' : null,
    settings.godRaysEnabled ? 'GodRays' : null,
    settings.lensFlareEnabled ? 'LensFlare' : null,
    settings.volumetricLightEnabled ? 'Volumetric' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="pointer-events-none fixed inset-x-3 top-16 z-25 flex flex-col justify-between gap-2 sm:flex-row">
      {/* Left Minecraft-style F3 Column */}
      <div className="font-mono-tabular max-w-md space-y-0.5 rounded bg-black/60 px-2.5 py-2 text-[11px] leading-tight text-[#f1f5f9]">
        <div className="font-semibold text-[#fbbf24]">
          Rimbara Engine (F3 Debug) · {settings.worldName} [{settings.gameMode}]
        </div>
        <div>
          {debug.fps} fps ({debug.frameTimeMs} ms) · Style: {debug.renderStyle.toUpperCase()}
        </div>
        <div>
          XYZ: {hud.posX}.00 / {debug.posY.toFixed(2)} / {hud.posZ}.00 {hud.underwater ? `(UW ${hud.underwaterDepth.toFixed(1)}m)` : ''}
        </div>
        <div>
          Chunk: {debug.chunkX}, {debug.chunkZ} (local {debug.chunkLocalX}, {debug.chunkLocalZ}) · Active {hud.activeChunks} (Purged {hud.cachedDisposedChunks})
        </div>
        <div>
          Facing: {hud.headingCardinal} ({hud.headingDeg}° yaw, {debug.pitchDeg}° pitch) · Speed {hud.speedKmh} km/h
        </div>
        <div>
          Biome: {hud.biomeLabel} ({hud.biomeAtmosphereTag}) · Dist {debug.distanceTraveledM}m
        </div>
        <div>
          Foot IK ({settings.footIkEnabled ? 'ON' : 'OFF'}): L={debug.footIkLeft.toFixed(3)}m R={debug.footIkRight.toFixed(3)}m · Villagers: {hud.villagerCount}
        </div>
      </div>

      {/* Right Minecraft-style F3 Column */}
      <div className="font-mono-tabular max-w-md space-y-0.5 rounded bg-black/60 px-2.5 py-2 text-left text-[11px] leading-tight text-[#f1f5f9] sm:text-right">
        <div className="font-semibold text-[#38bdf8]">
          GPU: {debug.rendererMode}
        </div>
        <div>
          Pipeline: {activeShaders}
        </div>
        <div>
          Mem: {hud.gpuGeometries} geo · {hud.gpuTextures} tex · Shadow {settings.shadowsEnabled ? settings.shadowQuality : 'off'}
        </div>
        <div>
          Sky Sun Elev: {debug.sunElevationDeg}° · Weather: {debug.weatherLabel}
        </div>
        <div>
          Particles: {debug.particleCount} · Lightning Strikes: {debug.lightningCount}
        </div>
        <div className={debug.activeFires > 0 ? 'text-[#fb923c]' : 'text-[#9cb0a5]'}>
          Wildfires: {debug.activeFires} burning · {debug.burnedTrees} charred trees · Seed {settings.worldSeed}
        </div>
      </div>
    </div>
  );
}
