export type GamePhase = 'menu' | 'playing' | 'paused' | 'victory';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type CloudQuality = 'off' | 'standard' | 'high';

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
  quality: GraphicsQuality;
  chunkRadius: number; // 2 to 5
  cloudQuality: CloudQuality;
  cloudCoverage: number; // 0.15 to 0.85
  auroraEnabled: boolean;
  auroraIntensity: number; // 0.2 to 2.0
  fogDensity: number; // 0.3 to 1.8 multiplier
  shadowsEnabled: boolean;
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

export interface HudSnapshot {
  altitudeMeters: number;
  headingDeg: number;
  headingCardinal: string;
  posX: number;
  posZ: number;
  yawRad: number;
  speedKmh: number;
  inWater: boolean;
  activeChunks: number;
  cachedDisposedChunks: number;
  gpuGeometries: number;
  gpuTextures: number;
  beaconsLit: number;
  beaconsTarget: number;
  nearestBeaconDist: number | null;
  nearestBeaconBearing: number | null;
  canActivateBeacon: boolean;
  stamina: number; // 0 to 100
  isSprinting: boolean;
  flashlightOn: boolean;
  batteryPct: number;
  timeOfDayNormalized: number;
  biomeLabel: string;
  pointerLocked: boolean;
  beacons: MapBeaconPin[];
  villages: MapVillagePin[];
  remotePlayers: RemotePlayerSummary[];
}

export interface ChatMessageItem {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'high',
  chunkRadius: 3,
  cloudQuality: 'high',
  cloudCoverage: 0.48,
  auroraEnabled: true,
  auroraIntensity: 1.35,
  fogDensity: 0.85,
  shadowsEnabled: true,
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
