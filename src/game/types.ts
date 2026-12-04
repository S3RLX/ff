export type GamePhase = 'menu' | 'playing' | 'paused' | 'victory';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type CloudQuality = 'off' | 'standard' | 'high';

export type RenderStyle = 'realistic' | 'anime';

export type WeatherPreset = 'clear' | 'rain' | 'storm' | 'snow' | 'auto';

export type TerrainPreset = 'alpine' | 'valley' | 'rivers';

export type GameMode = 'expedition' | 'creative';

export type ShadowQuality = 'low' | 'medium' | 'high';

export type TimePreset =
  | 'dawn'
  | 'morning'
  | 'noon'
  | 'golden'
  | 'dusk'
  | 'night';

export type CameraPerspective = 'first' | 'third';

export type BuiltinSkinId =
  | 'ranger'
  | 'alpine_steve'
  | 'frost_scout'
  | 'emerald_knight'
  | 'shadow_walker';

export interface GameSettings {
  worldName: string;
  gameMode: GameMode;
  terrainPreset: TerrainPreset;
  quality: GraphicsQuality;
  renderStyle: RenderStyle;
  chunkRadius: number; // 2 to 5
  cloudQuality: CloudQuality;
  cloudCoverage: number; // 0.15 to 0.85
  auroraEnabled: boolean;
  auroraIntensity: number; // 0.2 to 2.0
  fogDensity: number; // 0.3 to 1.8 multiplier
  shadowsEnabled: boolean;
  shadowQuality: ShadowQuality;
  ssaoEnabled: boolean;
  bloomEnabled: boolean;
  godRaysEnabled: boolean;
  lensFlareEnabled: boolean;
  volumetricLightEnabled: boolean;
  underwaterFxEnabled: boolean;
  causticsEnabled: boolean;
  weatherPreset: WeatherPreset;
  footIkEnabled: boolean;
  showDebugPanel: boolean;
  fov: number; // 60 to 100
  timePreset: TimePreset;
  autoDayCycle: boolean;
  dayCycleSpeed: number; // 0.2 to 3.0
  perspective: CameraPerspective;
  mouseSensitivity: number; // 0.3 to 2.5
  invertY: boolean;
  muted: boolean;
  ambientVolume: number; // 0 to 1
  sfxVolume: number; // 0 to 1
  worldSeed: number;
  autoCleanCache: boolean;
  showMinimap: boolean;
  skinId: BuiltinSkinId;
  customSkinDataUrl: string | null;
  playerName: string;
  roomId: string;
  multiplayerEnabled: boolean;
}

export interface WorldSlot {
  id: string;
  name: string;
  seed: number;
  terrainPreset: TerrainPreset;
  gameMode: GameMode;
  weatherPreset: WeatherPreset;
  renderStyle: RenderStyle;
  timePreset: TimePreset;
  createdAt: number;
  lastPlayedAt: number;
}

export interface CharacterLogEntry {
  id: string;
  timeLabel: string;
  category: 'biome' | 'beacon' | 'weather' | 'fire' | 'move' | 'villager' | 'system';
  message: string;
}

export interface RemotePlayerSummary {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  skinId: string;
}

export interface MapBeaconPin {
  id: string;
  x: number;
  z: number;
  activated: boolean;
}

export interface MapVillagePin {
  x: number;
  z: number;
  name: string;
}

export interface DebugTelemetry {
  fps: number;
  frameTimeMs: number;
  chunkX: number;
  chunkZ: number;
  chunkLocalX: number;
  chunkLocalZ: number;
  posY: number;
  pitchDeg: number;
  weatherLabel: string;
  sunElevationDeg: number;
  activeFires: number;
  burnedTrees: number;
  lightningCount: number;
  particleCount: number;
  footIkLeft: number;
  footIkRight: number;
  distanceTraveledM: number;
  rendererMode: string;
  renderStyle: RenderStyle;
}

export interface HudSnapshot {
  altitudeMeters: number;
  headingDeg: number;
  headingCardinal: string;
  posX: number;
  posZ: number;
  yawRad: number;
  speedKmh: number;
  inWater: boolean;
  underwater: boolean;
  underwaterDepth: number;
  activeChunks: number;
  cachedDisposedChunks: number;
  gpuGeometries: number;
  gpuTextures: number;
  beaconsLit: number;
  beaconsTarget: number;
  nearestBeaconDist: number | null;
  nearestBeaconBearing: number | null;
  canActivateBeacon: boolean;
  nearbyVillager: { name: string; role: string; distance: number } | null;
  villagerCount: number;
  stamina: number; // 0 to 100
  isSprinting: boolean;
  flashlightOn: boolean;
  batteryPct: number;
  timeOfDayNormalized: number;
  biomeLabel: string;
  biomeAtmosphereTag: string;
  weatherLabel: string;
  activeFires: number;
  pointerLocked: boolean;
  beacons: MapBeaconPin[];
  villages: MapVillagePin[];
  remotePlayers: RemotePlayerSummary[];
  characterLogs: CharacterLogEntry[];
  debug: DebugTelemetry;
}

export interface ChatMessageItem {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  worldName: 'Alpine Frontier',
  gameMode: 'expedition',
  terrainPreset: 'alpine',
  quality: 'high',
  renderStyle: 'realistic',
  chunkRadius: 3,
  cloudQuality: 'high',
  cloudCoverage: 0.48,
  auroraEnabled: true,
  auroraIntensity: 1.35,
  fogDensity: 0.85,
  shadowsEnabled: true,
  shadowQuality: 'high',
  ssaoEnabled: true,
  bloomEnabled: true,
  godRaysEnabled: true,
  lensFlareEnabled: true,
  volumetricLightEnabled: true,
  underwaterFxEnabled: true,
  causticsEnabled: true,
  weatherPreset: 'auto',
  footIkEnabled: true,
  showDebugPanel: false,
  fov: 74,
  timePreset: 'dusk',
  autoDayCycle: false,
  dayCycleSpeed: 1.0,
  perspective: 'third',
  mouseSensitivity: 1.0,
  invertY: false,
  muted: false,
  ambientVolume: 0.65,
  sfxVolume: 0.75,
  worldSeed: 48291,
  autoCleanCache: true,
  showMinimap: true,
  skinId: 'ranger',
  customSkinDataUrl: null,
  playerName: 'Ranger',
  roomId: 'alpine-1',
  multiplayerEnabled: true,
};

export const TIME_PRESET_VALUES: Record<TimePreset, number> = {
  dawn: 0.265,
  morning: 0.36,
  noon: 0.5,
  golden: 0.725,
  dusk: 0.785,
  night: 0.04,
};
