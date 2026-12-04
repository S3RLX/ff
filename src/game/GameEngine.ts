import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AlpineAudioEngine } from './audio';
import { AlpineBirdFlock } from './birds';
import { ChunkManager, type WorldBeacon } from './chunkManager';
import {
  createMinecraftCharacter,
  type MinecraftCharacterRig,
} from './minecraftSkin';
import { createSharedFoliageAssets, type SharedFoliageAssets } from './models';
import { MultiplayerClient, type RemotePlayerPayload } from './multiplayer';
import { TerrainSampler, WATER_LEVEL } from './noise';
import { SkyAndCloudsSystem } from './skyAndClouds';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import {
  TIME_PRESET_VALUES,
  type BuiltinSkinId,
  type ChatMessageItem,
  type GamePhase,
  type GameSettings,
  type HudSnapshot,
} from './types';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onBeaconActivated: (litCount: number, targetCount: number, byName?: string) => void;
  onWebGlStatus: (lost: boolean) => void;
  onMultiplayerStatus: (connected: boolean, selfId: string | null, playerCount: number) => void;
  onChatHistory: (messages: ChatMessageItem[]) => void;
  onChatMessage: (message: ChatMessageItem) => void;
  onSeedSync: (seed: number) => void;
}

interface RemotePlayerEntity {
  id: string;
  name: string;
  skinId: string;
  rig: MinecraftCharacterRig;
  targetPos: THREE.Vector3;
  targetYaw: number;
  targetPitch: number;
  moving: boolean;
  sprinting: boolean;
  flashlight: boolean;
}

const TARGET_BEACONS = 6;
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private settings: GameSettings;
  private phase: GamePhase = 'menu';

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremEnvTex: THREE.Texture;

  public sampler: TerrainSampler;
  private textures: ProceduralTextureSet;
  private foliage: SharedFoliageAssets;
  private skyAndClouds: SkyAndCloudsSystem;
  private chunkManager: ChunkManager;
  private birds: AlpineBirdFlock;
  private localCharacter: MinecraftCharacterRig;
  private audio: AlpineAudioEngine;
  private multiplayer: MultiplayerClient;

  private remotePlayers = new Map<string, RemotePlayerEntity>();

  // First-person Minecraft arm + tactical flashlight viewmodel
  private fpHandGroup: THREE.Group;
  private fpFlashlightMesh: THREE.Mesh;
  private fpFlashlightBeam: THREE.Mesh;
  private flashlight: THREE.SpotLight;
  private flashlightOn = false;
  private batteryPct = 100;

  // Ambient forest pollen/mote particles
  private motePoints: THREE.Points;
  private motePositions: Float32Array;
  private moteCount = 260;

  // Pooled burst particles on beacon activation
  private burstPoints: THREE.Points;
  private burstPositions: Float32Array;
  private burstVelocities: Float32Array;
  private burstLife = 0;

  // Player physics & camera state
  private playerPos = new THREE.Vector3(0, 6, 0);
  private playerVel = new THREE.Vector3();
  private yaw = Math.PI * 0.15;
  private pitch = -0.06;
  private grounded = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private stamina = 100;
  private bobPhase = 0;
  private stepAccum = 0;
  private shakeIntensity = 0;
  private isMovingNow = false;
  private isSprintingNow = false;

  // Time & loop state
  private clock = new THREE.Clock();
  private elapsed = 0;
  private timeNormalized: number;
  private frameId = 0;
  private disposed = false;
  private hudTimer = 0;
  private netSyncTimer = 0;
  private pointerLocked = false;
  private isDraggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private heldKeys = new Set<string>();
  private justPressedKeys = new Set<string>();

  constructor(container: HTMLElement, initialSettings: GameSettings, callbacks: EngineCallbacks) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
    this.timeNormalized = TIME_PRESET_VALUES[initialSettings.timePreset];

    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && initialSettings.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.pmremEnvTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.pmremEnvTex;
    this.scene.environmentIntensity = 0.45;
    roomEnv.dispose();
    pmremGenerator.dispose();

    this.camera = new THREE.PerspectiveCamera(
      initialSettings.fov,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.15,
      2400,
    );
    this.scene.add(this.camera);

    this.sampler = new TerrainSampler(initialSettings.worldSeed);
    this.textures = createProceduralTextures(this.renderer);
    this.foliage = createSharedFoliageAssets(this.textures);
    this.skyAndClouds = new SkyAndCloudsSystem(this.scene, this.isSoftwareGl);
    this.chunkManager = new ChunkManager(
      this.scene,
      this.sampler,
      this.textures,
      this.foliage,
      this.isSoftwareGl,
    );
    this.birds = new AlpineBirdFlock(this.scene);

    // Minecraft-style Voxel Local Character
    this.localCharacter = createMinecraftCharacter(
      initialSettings.skinId,
      initialSettings.customSkinDataUrl,
      this.textures.contactShadow,
      this.isSoftwareGl,
    );
    this.localCharacter.group.visible = false;
    this.scene.add(this.localCharacter.group);

    // First-Person Viewmodel Arm + Tactical Flashlight
    this.fpHandGroup = new THREE.Group();
    const fpArmGeo = new THREE.BoxGeometry(0.18, 0.52, 0.18);
    const fpArmMat = this.localCharacter.material;
    const fpArm = new THREE.Mesh(fpArmGeo, fpArmMat);
    fpArm.rotation.set(-0.85, 0.15, 0.18);
    fpArm.position.set(0.38, -0.34, -0.44);
    this.fpHandGroup.add(fpArm);

    this.fpFlashlightMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.036, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: '#27272a', metalness: 0.85, roughness: 0.25 }),
    );
    this.fpFlashlightMesh.rotation.set(Math.PI / 2 - 0.15, 0, 0);
    this.fpFlashlightMesh.position.set(0.34, -0.22, -0.62);
    this.fpHandGroup.add(this.fpFlashlightMesh);

    this.fpFlashlightBeam = new THREE.Mesh(
      new THREE.ConeGeometry(1.4, 8.5, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#fef3c7',
        transparent: true,
        opacity: 0.065,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.fpFlashlightBeam.geometry.translate(0, -4.25, 0);
    this.fpFlashlightBeam.geometry.rotateX(Math.PI / 2);
    this.fpFlashlightBeam.position.set(0.34, -0.22, -0.76);
    this.fpFlashlightBeam.visible = false;
    this.fpHandGroup.add(this.fpFlashlightBeam);
    this.fpHandGroup.visible = false;
    this.camera.add(this.fpHandGroup);

    this.audio = new AlpineAudioEngine();

    // Tactical Flashlight SpotLight
    this.flashlight = new THREE.SpotLight('#fff3d1', 0, 56, Math.PI / 4.2, 0.58, 1.35);
    this.flashlight.castShadow = false;
    this.scene.add(this.flashlight);
    this.scene.add(this.flashlight.target);

    // Floating forest motes
    const moteGeo = new THREE.BufferGeometry();
    this.motePositions = new Float32Array(this.moteCount * 3);
    for (let i = 0; i < this.moteCount; i++) {
      this.motePositions[i * 3] = (Math.random() - 0.5) * 48;
      this.motePositions[i * 3 + 1] = Math.random() * 14;
      this.motePositions[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    moteGeo.setAttribute('position', new THREE.BufferAttribute(this.motePositions, 3));
    this.motePoints = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        map: this.textures.moteSprite,
        size: 0.24,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        color: '#fef3c7',
      }),
    );
    this.motePoints.frustumCulled = false;
    this.scene.add(this.motePoints);

    // Pooled Beacon Burst
    const burstCount = 72;
    this.burstPositions = new Float32Array(burstCount * 3);
    this.burstVelocities = new Float32Array(burstCount * 3);
    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute('position', new THREE.BufferAttribute(this.burstPositions, 3));
    this.burstPoints = new THREE.Points(
      burstGeo,
      new THREE.PointsMaterial({
        map: this.textures.moteSprite,
        size: 0.45,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        color: '#fbbf24',
      }),
    );
    this.burstPoints.visible = false;
    this.burstPoints.frustumCulled = false;
    this.scene.add(this.burstPoints);

    // Multiplayer Client
    this.multiplayer = new MultiplayerClient({
      onStatusChange: (connected, selfId, count) =>
        this.callbacks.onMultiplayerStatus(connected, selfId, count),
      onRoomInit: (data) => {
        if (data.seed !== this.sampler.seed) {
          this.rebuildWorldSeed(data.seed);
          this.callbacks.onSeedSync(data.seed);
        }
        this.chunkManager.syncActivatedBeacons(data.activatedBeacons);
        this.clearRemotePlayers();
        for (const p of data.players) {
          this.upsertRemotePlayer(p);
        }
        this.callbacks.onChatHistory(data.chatHistory);
      },
      onPlayerJoin: (player) => this.upsertRemotePlayer(player),
      onPlayerMove: (m) => {
        const rp = this.remotePlayers.get(m.id);
        if (!rp) return;
        rp.targetPos.set(m.x, m.y, m.z);
        rp.targetYaw = m.yaw;
        rp.targetPitch = m.pitch;
        rp.moving = m.moving;
        rp.sprinting = m.sprinting;
        rp.flashlight = m.flashlight;
      },
      onPlayerProfile: (player) => this.upsertRemotePlayer(player),
      onPlayerLeave: (id) => this.removeRemotePlayer(id),
      onBeaconLit: (beaconId, byName, totalLit) => {
        this.chunkManager.syncActivatedBeacons([beaconId]);
        this.audio.playBeaconChime();
        this.callbacks.onBeaconActivated(totalLit, TARGET_BEACONS, byName);
        if (totalLit >= TARGET_BEACONS && this.phase === 'playing') {
          this.setPhase('victory');
          this.callbacks.onPhaseChange('victory');
        }
      },
      onChatMessage: (msg) => this.callbacks.onChatMessage(msg),
    });

    // Spawn player safely
    const spawnY = this.sampler.getHeight(0, 0);
    this.playerPos.set(0, Math.max(WATER_LEVEL + 1.5, spawnY), 0);

    this.applySettings(initialSettings);
    this.chunkManager.update(0, this.playerPos.x, this.playerPos.z, 0, true);
    this.skyAndClouds.update(0, this.timeNormalized, this.settings.fogDensity, this.playerPos, this.camera.position);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.scheduleNextFrame();
  }

  private rebuildWorldSeed(seed: number): void {
    this.sampler = new TerrainSampler(seed);
    this.chunkManager.setSampler(this.sampler);
    const spawnY = this.sampler.getHeight(0, 0);
    this.playerPos.set(0, Math.max(WATER_LEVEL + 1.5, spawnY), 0);
    this.playerVel.set(0, 0, 0);
    this.chunkManager.update(0, this.playerPos.x, this.playerPos.z, this.elapsed, true);
  }

  private upsertRemotePlayer(p: RemotePlayerPayload): void {
    const existing = this.remotePlayers.get(p.id);
    if (existing) {
      existing.name = p.name;
      existing.rig.setNameplate(p.name);
      if (p.customSkin) {
        existing.rig.setSkinFromDataUrl(p.customSkin);
      } else if (existing.skinId !== p.skinId) {
        existing.skinId = p.skinId;
        existing.rig.setSkinFromPalette(p.skinId as BuiltinSkinId);
      }
      return;
    }

    const rig = createMinecraftCharacter(
      (p.skinId as BuiltinSkinId) || 'ranger',
      p.customSkin,
      this.textures.contactShadow,
      this.isSoftwareGl,
      p.name,
    );
    rig.group.position.set(p.x, p.y, p.z);
    rig.group.rotation.y = p.yaw;
    this.scene.add(rig.group);

    this.remotePlayers.set(p.id, {
      id: p.id,
      name: p.name,
      skinId: p.skinId,
      rig,
      targetPos: new THREE.Vector3(p.x, p.y, p.z),
      targetYaw: p.yaw,
      targetPitch: p.pitch,
      moving: p.moving,
      sprinting: p.sprinting,
      flashlight: p.flashlight,
    });
  }

  private removeRemotePlayer(id: string): void {
    const rp = this.remotePlayers.get(id);
    if (!rp) return;
    this.scene.remove(rp.rig.group);
    rp.rig.dispose();
    this.remotePlayers.delete(id);
  }

  private clearRemotePlayers(): void {
    for (const id of this.remotePlayers.keys()) {
      this.removeRemotePlayer(id);
    }
  }

  public setPhase(nextPhase: GamePhase): void {
    this.phase = nextPhase;
    if (nextPhase === 'playing') {
      this.audio.unlock();
      this.syncCharacterVisibility();
      if (this.settings.multiplayerEnabled) {
        this.connectMultiplayer();
      }
    } else {
      this.heldKeys.clear();
      this.justPressedKeys.clear();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      if (nextPhase === 'menu') {
        this.localCharacter.group.visible = false;
        this.fpHandGroup.visible = false;
      }
    }
  }

  private connectMultiplayer(): void {
    this.multiplayer.connect({
      roomId: this.settings.roomId,
      seed: this.settings.worldSeed,
      name: this.settings.playerName,
      skinId: this.settings.skinId,
      customSkin: this.settings.customSkinDataUrl,
      x: this.playerPos.x,
      y: this.playerPos.y,
      z: this.playerPos.z,
      yaw: this.yaw,
    });
  }

  private syncCharacterVisibility(): void {
    if (this.phase === 'menu') {
      this.localCharacter.group.visible = false;
      this.fpHandGroup.visible = false;
      return;
    }
    const isThird = this.settings.perspective === 'third';
    this.localCharacter.group.visible = isThird;
    this.fpHandGroup.visible = !isThird;
  }

  public requestPointerLock(): void {
    this.audio.unlock();
    if (this.phase === 'playing' && document.pointerLockElement !== this.renderer.domElement) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Fallback drag-look stays active
      }
    }
  }

  public applySettings(next: GameSettings): void {
    const seedChanged = next.worldSeed !== this.settings.worldSeed;
    const timePresetChanged = next.timePreset !== this.settings.timePreset;
    const skinChanged =
      next.skinId !== this.settings.skinId ||
      next.customSkinDataUrl !== this.settings.customSkinDataUrl;
    const profileChanged = skinChanged || next.playerName !== this.settings.playerName;
    const roomChanged =
      next.roomId !== this.settings.roomId ||
      next.multiplayerEnabled !== this.settings.multiplayerEnabled;

    this.settings = { ...next };

    if (seedChanged) {
      this.rebuildWorldSeed(next.worldSeed);
    }

    if (timePresetChanged) {
      this.timeNormalized = TIME_PRESET_VALUES[next.timePreset];
    }

    if (skinChanged) {
      if (next.customSkinDataUrl) {
        this.localCharacter.setSkinFromDataUrl(next.customSkinDataUrl);
      } else {
        this.localCharacter.setSkinFromPalette(next.skinId);
      }
    }

    if (profileChanged && next.multiplayerEnabled) {
      this.multiplayer.sendProfile(next.playerName, next.skinId, next.customSkinDataUrl);
    }

    if (roomChanged && this.phase !== 'menu') {
      if (next.multiplayerEnabled) {
        this.connectMultiplayer();
      } else {
        this.multiplayer.disconnect();
        this.clearRemotePlayers();
      }
    }

    this.chunkManager.setAutoCleanCache(next.autoCleanCache);
    this.chunkManager.setQualityAndRadius(next.quality, next.chunkRadius);
    this.skyAndClouds.setCloudSettings(next.cloudQuality, next.cloudCoverage);
    this.skyAndClouds.setAuroraSettings(next.auroraEnabled, next.auroraIntensity);
    this.skyAndClouds.setShadowsEnabled(next.shadowsEnabled);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && next.shadowsEnabled;

    if (this.camera.fov !== next.fov) {
      this.camera.fov = next.fov;
      this.camera.updateProjectionMatrix();
    }

    this.syncCharacterVisibility();
    this.audio.setVolumes(next.muted, next.ambientVolume, next.sfxVolume);
  }

  public purgeCacheNow(): number {
    return this.chunkManager.purgeUnusedCache();
  }

  public sendChat(text: string): void {
    this.multiplayer.sendChat(text);
  }

  public respawnAtOrigin(): void {
    const spawnY = this.sampler.getHeight(0, 0);
    this.playerPos.set(0, Math.max(WATER_LEVEL + 1.5, spawnY), 0);
    this.playerVel.set(0, 0, 0);
  }

  public playUiSound(): void {
    this.audio.unlock();
    this.audio.playUiClick();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    canvas.addEventListener('touchstart', this.handleTouchStart, { passive: true });
    canvas.addEventListener('touchmove', this.handleTouchMove, { passive: true });
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    canvas.removeEventListener('touchstart', this.handleTouchStart);
    canvas.removeEventListener('touchmove', this.handleTouchMove);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onWebGlStatus(true);
  };

  private handleContextRestored = (): void => {
    this.callbacks.onWebGlStatus(false);
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  };

  private handleBlur = (): void => {
    this.heldKeys.clear();
    this.isDraggingLook = false;
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (!this.heldKeys.has(e.code)) {
      this.justPressedKeys.add(e.code);
    }
    this.heldKeys.add(e.code);
    if (e.code === 'Space' && this.phase === 'playing') {
      e.preventDefault();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (!this.pointerLocked && e.button === 0) {
      this.isDraggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    const sens = 0.0022 * this.settings.mouseSensitivity;
    const ySign = this.settings.invertY ? 1 : -1;

    if (this.pointerLocked) {
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch + e.movementY * sens * ySign, -1.32, 1.32);
    } else if (this.isDraggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * sens * 1.4;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy * sens * 1.4 * ySign, -1.32, 1.32);
    }
  };

  private handleMouseUp = (): void => {
    this.isDraggingLook = false;
  };

  private handleTouchStart = (e: TouchEvent): void => {
    if (this.phase !== 'playing' || e.touches.length === 0) return;
    this.audio.unlock();
    this.lastPointerX = e.touches[0].clientX;
    this.lastPointerY = e.touches[0].clientY;
  };

  private handleTouchMove = (e: TouchEvent): void => {
    if (this.phase !== 'playing' || e.touches.length === 0) return;
    const dx = e.touches[0].clientX - this.lastPointerX;
    const dy = e.touches[0].clientY - this.lastPointerY;
    this.lastPointerX = e.touches[0].clientX;
    this.lastPointerY = e.touches[0].clientY;
    const sens = 0.003 * this.settings.mouseSensitivity;
    const ySign = this.settings.invertY ? 1 : -1;
    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * sens * ySign, -1.32, 1.32);
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) {
          this.frameId = requestAnimationFrame(this.tick);
        }
      });
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    if (this.settings.autoDayCycle && this.phase === 'playing') {
      this.timeNormalized = (this.timeNormalized + dt * 0.006 * this.settings.dayCycleSpeed) % 1.0;
    }

    if (this.phase === 'menu') {
      this.updateTitleCamera(dt);
      this.chunkManager.update(dt, this.camera.position.x, this.camera.position.z, this.elapsed);
      this.birds.update(dt, this.elapsed, this.camera.position.x, this.camera.position.z, this.sampler);
      this.skyAndClouds.update(
        this.elapsed,
        this.timeNormalized,
        this.settings.fogDensity,
        this.camera.position,
        this.camera.position,
      );
    } else if (this.phase === 'playing') {
      this.updateGameplay(dt);
      this.chunkManager.update(dt, this.playerPos.x, this.playerPos.z, this.elapsed);
      this.chunkManager.stepPhysicsProps(dt, this.playerPos, this.playerVel);
      this.birds.update(dt, this.elapsed, this.playerPos.x, this.playerPos.z, this.sampler);
      this.updateRemotePlayers(dt);
      this.skyAndClouds.update(
        this.elapsed,
        this.timeNormalized,
        this.settings.fogDensity,
        this.playerPos,
        this.camera.position,
      );
      this.updateMotes(dt);
      this.updateBurst(dt);
    } else {
      this.birds.update(dt, this.elapsed, this.playerPos.x, this.playerPos.z, this.sampler);
      this.updateRemotePlayers(dt);
      this.skyAndClouds.update(
        this.elapsed,
        this.timeNormalized,
        this.settings.fogDensity,
        this.playerPos,
        this.camera.position,
      );
    }

    this.justPressedKeys.clear();
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  private updateRemotePlayers(dt: number): void {
    for (const rp of this.remotePlayers.values()) {
      rp.rig.group.position.lerp(rp.targetPos, 1 - Math.exp(-12 * dt));
      const diff = ((rp.targetYaw - rp.rig.group.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      rp.rig.group.rotation.y += diff * (1 - Math.exp(-14 * dt));
      rp.rig.animate(dt, this.elapsed, rp.moving, rp.sprinting, rp.targetPitch, rp.flashlight);
    }
  }

  private updateTitleCamera(dt: number): void {
    const orbitAngle = this.elapsed * 0.065;
    const radius = 42;
    const cx = Math.cos(orbitAngle) * radius;
    const cz = Math.sin(orbitAngle) * radius;
    const groundY = this.sampler.getHeight(cx, cz);
    const camY = Math.max(groundY + 15, 24) + Math.sin(this.elapsed * 0.25) * 2.5;

    _targetCamPos.set(cx, camY, cz);
    this.camera.position.lerp(_targetCamPos, 1 - Math.exp(-3.0 * dt));

    const lookX = Math.cos(orbitAngle + 0.65) * 30;
    const lookZ = Math.sin(orbitAngle + 0.65) * 30;
    const lookY = this.sampler.getHeight(lookX, lookZ) + 6.5;
    _lookTarget.set(lookX, lookY, lookZ);
    this.camera.lookAt(_lookTarget);
  }

  private updateGameplay(dt: number): void {
    if (this.justPressedKeys.has('KeyF')) {
      if (this.batteryPct > 2) {
        this.flashlightOn = !this.flashlightOn;
      } else {
        this.flashlightOn = false;
      }
      this.audio.playUiClick();
    }
    if (this.justPressedKeys.has('KeyV')) {
      this.settings.perspective = this.settings.perspective === 'first' ? 'third' : 'first';
      this.syncCharacterVisibility();
      this.audio.playUiClick();
    }
    if (this.justPressedKeys.has('Space')) {
      this.jumpBufferTimer = 0.12;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    // Flashlight battery drain & passive solar/kinetic recharge
    if (this.flashlightOn) {
      this.batteryPct = Math.max(0, this.batteryPct - dt * 1.15);
      if (this.batteryPct <= 0) this.flashlightOn = false;
    } else {
      this.batteryPct = Math.min(100, this.batteryPct + dt * 2.8);
    }

    _camForward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _camRight.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _moveDir.set(0, 0, 0);

    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) _moveDir.add(_camForward);
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) _moveDir.sub(_camForward);
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) _moveDir.add(_camRight);
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) _moveDir.sub(_camRight);

    const moving = _moveDir.lengthSq() > 0.001;
    if (moving) _moveDir.normalize();

    const wantsSprint = this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight');
    const isSprinting = wantsSprint && moving && this.stamina > 3;

    if (isSprinting) {
      this.stamina = Math.max(0, this.stamina - dt * 22);
    } else {
      this.stamina = Math.min(100, this.stamina + dt * (moving ? 10 : 18));
    }

    const groundY = this.sampler.getHeight(this.playerPos.x, this.playerPos.z);
    const inWater = this.playerPos.y < WATER_LEVEL - 0.15;
    const deepWater = groundY < WATER_LEVEL - 1.05;

    const baseSpeed = inWater ? 4.6 : isSprinting ? 14.0 : 7.8;
    const targetVx = _moveDir.x * baseSpeed;
    const targetVz = _moveDir.z * baseSpeed;

    const accel = inWater ? 6.5 : this.grounded ? 14.0 : 5.5;
    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, targetVx, accel, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, targetVz, accel, dt);

    // Buoyancy & Swimming physics in rivers/lakes
    if (inWater) {
      const submergeDepth = WATER_LEVEL - this.playerPos.y;
      const buoyancy = Math.min(28, submergeDepth * 26.0);
      this.playerVel.y += (buoyancy - 14.0) * dt;
      this.playerVel.y *= Math.exp(-3.5 * dt);
      if (this.heldKeys.has('Space')) {
        this.playerVel.y = Math.min(5.2, this.playerVel.y + 18.0 * dt);
      }
    } else {
      this.playerVel.y -= 24.0 * dt;
    }

    if (this.grounded) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (!inWater && this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.playerVel.y = 9.6;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.audio.playJump();
    }

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;

    const colliders = this.chunkManager.getNearbyColliders(this.playerPos.x, this.playerPos.z);
    const playerRadius = 0.55;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const dx = this.playerPos.x - c.x;
      const dz = this.playerPos.z - c.z;
      const minDist = c.radius + playerRadius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        this.playerPos.x += (dx / dist) * push;
        this.playerPos.z += (dz / dist) * push;
      }
    }

    this.playerPos.y += this.playerVel.y * dt;
    const newGroundY = this.sampler.getHeight(this.playerPos.x, this.playerPos.z);
    const minY = deepWater ? newGroundY : Math.max(newGroundY, WATER_LEVEL - 1.15);

    if (this.playerPos.y <= minY) {
      if (!this.grounded && this.playerVel.y < -6.0 && !inWater) {
        this.shakeIntensity = Math.min(0.18, Math.abs(this.playerVel.y) * 0.008);
        this.audio.playFootstep(newGroundY < WATER_LEVEL ? 'water' : newGroundY > 30 ? 'snow' : 'grass', true);
      }
      this.playerPos.y = minY;
      this.playerVel.y = 0;
      this.grounded = !inWater;
    } else {
      this.grounded = false;
    }

    const slope = this.sampler.getSlope(this.playerPos.x, this.playerPos.z);
    if (this.grounded && slope > 1.05) {
      const n = { x: 0, y: 1, z: 0 };
      this.sampler.getNormal(this.playerPos.x, this.playerPos.z, n);
      this.playerVel.x += n.x * 16 * dt;
      this.playerVel.z += n.z * 16 * dt;
    }

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.isMovingNow = horizSpeed > 1.1;
    this.isSprintingNow = isSprinting;

    if ((this.grounded || inWater) && horizSpeed > 1.2) {
      this.bobPhase += dt * (isSprinting ? 13.5 : 8.8);
      this.stepAccum += horizSpeed * dt;
      const stride = isSprinting ? 2.85 : 2.3;
      if (this.stepAccum >= stride) {
        this.stepAccum = 0;
        const surface =
          inWater || newGroundY < WATER_LEVEL
            ? 'water'
            : newGroundY > 30
              ? 'snow'
              : slope > 0.42
                ? 'stone'
                : 'grass';
        this.audio.playFootstep(surface, isSprinting);
      }
    } else {
      this.bobPhase = THREE.MathUtils.damp(this.bobPhase, 0, 6, dt);
    }

    this.audio.updateWind(this.playerPos.y, horizSpeed, this.elapsed);

    // Update Minecraft character rig animation
    this.localCharacter.group.position.copy(this.playerPos);
    this.localCharacter.group.rotation.y = this.yaw;
    this.localCharacter.animate(
      dt,
      this.elapsed,
      this.isMovingNow,
      isSprinting,
      this.pitch,
      this.flashlightOn,
    );

    // First-person arm bob & flashlight beam
    this.fpFlashlightBeam.visible = this.flashlightOn;
    this.fpHandGroup.position.y = Math.sin(this.bobPhase) * 0.024;
    this.fpHandGroup.position.x = Math.cos(this.bobPhase * 0.5) * 0.016;

    const targetFov = this.settings.fov + (isSprinting ? 6.5 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 8, dt);
      this.camera.updateProjectionMatrix();
    }

    this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, dt);
    const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity;
    const bobY = this.grounded && horizSpeed > 1.2 ? Math.sin(this.bobPhase) * 0.06 : 0;

    if (this.settings.perspective === 'first') {
      _targetCamPos.set(
        this.playerPos.x + shakeX,
        this.playerPos.y + 1.66 + bobY + shakeY,
        this.playerPos.z,
      );
      this.camera.position.copy(_targetCamPos);

      const lookDist = 10;
      _lookTarget.set(
        this.camera.position.x - Math.sin(this.yaw) * Math.cos(this.pitch) * lookDist,
        this.camera.position.y + Math.sin(this.pitch) * lookDist,
        this.camera.position.z - Math.cos(this.yaw) * Math.cos(this.pitch) * lookDist,
      );
      this.camera.lookAt(_lookTarget);
    } else {
      const camDist = 5.4;
      const desiredX = this.playerPos.x + Math.sin(this.yaw) * Math.cos(this.pitch * 0.65) * camDist;
      const desiredZ = this.playerPos.z + Math.cos(this.yaw) * Math.cos(this.pitch * 0.65) * camDist;
      const terrainAtCam = this.sampler.getHeight(desiredX, desiredZ);
      const desiredY = Math.max(
        terrainAtCam + 1.15,
        this.playerPos.y + 2.45 - Math.sin(this.pitch) * 2.6,
      );

      _targetCamPos.set(desiredX + shakeX, desiredY + shakeY, desiredZ);
      this.camera.position.lerp(_targetCamPos, 1 - Math.exp(-14 * dt));

      _lookTarget.set(this.playerPos.x, this.playerPos.y + 1.55, this.playerPos.z);
      this.camera.lookAt(_lookTarget);
    }

    // Flashlight SpotLight beam tracking
    this.flashlight.intensity = THREE.MathUtils.damp(
      this.flashlight.intensity,
      this.flashlightOn ? 8.5 : 0,
      14,
      dt,
    );
    if (this.flashlight.intensity > 0.05) {
      const originY = this.playerPos.y + 1.48;
      this.flashlight.position.set(this.playerPos.x, originY, this.playerPos.z);
      this.flashlight.target.position.set(
        this.playerPos.x - Math.sin(this.yaw) * Math.cos(this.pitch) * 16,
        originY + Math.sin(this.pitch) * 16,
        this.playerPos.z - Math.cos(this.yaw) * Math.cos(this.pitch) * 16,
      );
      this.flashlight.target.updateMatrixWorld();
    }

    // Beacon proximity & interaction
    const beacons = this.chunkManager.getLoadedBeacons();
    let nearestUnlit: WorldBeacon | null = null;
    let nearestDistSq = Infinity;

    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i];
      if (b.activated) continue;
      const dSq =
        (b.x - this.playerPos.x) * (b.x - this.playerPos.x) +
        (b.z - this.playerPos.z) * (b.z - this.playerPos.z);
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearestUnlit = b;
      }
    }

    const nearestDist = nearestUnlit ? Math.sqrt(nearestDistSq) : null;
    const canActivate = nearestUnlit !== null && nearestDist !== null && nearestDist < 4.6;

    if (canActivate && nearestUnlit && this.justPressedKeys.has('KeyE')) {
      if (this.chunkManager.activateBeacon(nearestUnlit)) {
        this.audio.playBeaconChime();
        this.shakeIntensity = 0.14;
        this.triggerBurst(nearestUnlit.x, nearestUnlit.y + 2.4, nearestUnlit.z);
        if (this.settings.multiplayerEnabled) {
          this.multiplayer.sendBeaconActivate(nearestUnlit.id);
        }
        const lit = this.chunkManager.getActivatedCount();
        this.callbacks.onBeaconActivated(lit, TARGET_BEACONS);
        if (lit >= TARGET_BEACONS) {
          this.setPhase('victory');
          this.callbacks.onPhaseChange('victory');
        }
      }
    }

    // Throttled Multiplayer Position Broadcast (~16Hz)
    if (this.settings.multiplayerEnabled) {
      this.netSyncTimer += dt;
      if (this.netSyncTimer >= 0.062) {
        this.netSyncTimer = 0;
        this.multiplayer.sendMove({
          x: this.playerPos.x,
          y: this.playerPos.y,
          z: this.playerPos.z,
          yaw: this.yaw,
          pitch: this.pitch,
          moving: this.isMovingNow,
          sprinting: this.isSprintingNow,
          flashlight: this.flashlightOn,
        });
      }
    }

    // Throttled HUD update (15Hz)
    this.hudTimer += dt;
    if (this.hudTimer >= 0.066) {
      this.hudTimer = 0;
      let headingDeg = ((-THREE.MathUtils.radToDeg(this.yaw) % 360) + 360) % 360;
      headingDeg = Math.round(headingDeg);
      const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const headingCardinal = cardinals[Math.round(headingDeg / 45) % 8];

      let nearestBearing: number | null = null;
      if (nearestUnlit) {
        const dx = nearestUnlit.x - this.playerPos.x;
        const dz = nearestUnlit.z - this.playerPos.z;
        nearestBearing = ((THREE.MathUtils.radToDeg(Math.atan2(dx, -dz)) % 360) + 360) % 360;
      }

      const biome = this.sampler.sampleBiome(this.playerPos.x, this.playerPos.z);
      const villages = this.chunkManager.getLoadedVillages().map((v) => ({
        x: v.worldX,
        z: v.worldZ,
        name: v.name,
      }));

      this.callbacks.onHudUpdate({
        altitudeMeters: Math.round(980 + this.playerPos.y * 14),
        headingDeg,
        headingCardinal,
        posX: Math.round(this.playerPos.x),
        posZ: Math.round(this.playerPos.z),
        yawRad: this.yaw,
        speedKmh: Math.round(horizSpeed * 3.6),
        inWater,
        activeChunks: this.chunkManager.getActiveChunkCount(),
        cachedDisposedChunks: this.chunkManager.getDisposedChunkCount(),
        gpuGeometries: this.renderer.info.memory.geometries,
        gpuTextures: this.renderer.info.memory.textures,
        beaconsLit: this.chunkManager.getActivatedCount(),
        beaconsTarget: TARGET_BEACONS,
        nearestBeaconDist: nearestDist !== null ? Math.round(nearestDist) : null,
        nearestBeaconBearing: nearestBearing !== null ? Math.round(nearestBearing) : null,
        canActivateBeacon: canActivate,
        stamina: Math.round(this.stamina),
        isSprinting,
        flashlightOn: this.flashlightOn,
        batteryPct: Math.round(this.batteryPct),
        timeOfDayNormalized: this.timeNormalized,
        biomeLabel: biome.biomeName,
        pointerLocked: this.pointerLocked,
        beacons: beacons.map((b) => ({ id: b.id, x: b.x, z: b.z, activated: b.activated })),
        villages,
        remotePlayers: Array.from(this.remotePlayers.values()).map((rp) => ({
          id: rp.id,
          name: rp.name,
          x: rp.rig.group.position.x,
          y: rp.rig.group.position.y,
          z: rp.rig.group.position.z,
          yaw: rp.rig.group.rotation.y,
          skinId: rp.skinId,
        })),
      });
    }
  }

  private updateMotes(dt: number): void {
    const pos = this.motePoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.moteCount; i++) {
      let x = pos.getX(i) + Math.sin(this.elapsed * 0.6 + i) * 0.35 * dt;
      let y = pos.getY(i) + Math.cos(this.elapsed * 0.45 + i * 0.7) * 0.25 * dt;
      let z = pos.getZ(i) + Math.cos(this.elapsed * 0.5 + i * 1.3) * 0.35 * dt;

      if (x - this.playerPos.x > 26) x -= 52;
      if (x - this.playerPos.x < -26) x += 52;
      if (z - this.playerPos.z > 26) z -= 52;
      if (z - this.playerPos.z < -26) z += 52;
      if (y - this.playerPos.y > 14) y -= 16;
      if (y - this.playerPos.y < -3) y += 16;

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  }

  private triggerBurst(wx: number, wy: number, wz: number): void {
    const count = this.burstPositions.length / 3;
    for (let i = 0; i < count; i++) {
      this.burstPositions[i * 3] = wx;
      this.burstPositions[i * 3 + 1] = wy;
      this.burstPositions[i * 3 + 2] = wz;

      const theta = Math.random() * Math.PI * 2;
      const speed = 2.5 + Math.random() * 5.5;
      this.burstVelocities[i * 3] = Math.cos(theta) * speed;
      this.burstVelocities[i * 3 + 1] = 2.0 + Math.random() * 6.5;
      this.burstVelocities[i * 3 + 2] = Math.sin(theta) * speed;
    }
    this.burstLife = 1.4;
    this.burstPoints.visible = true;
    (this.burstPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateBurst(dt: number): void {
    if (this.burstLife <= 0) return;
    this.burstLife -= dt;
    const mat = this.burstPoints.material as THREE.PointsMaterial;
    if (this.burstLife <= 0) {
      this.burstPoints.visible = false;
      mat.opacity = 0;
      return;
    }

    const pos = this.burstPoints.geometry.attributes.position as THREE.BufferAttribute;
    const count = pos.count;
    for (let i = 0; i < count; i++) {
      this.burstVelocities[i * 3 + 1] -= 5.2 * dt;
      pos.setXYZ(
        i,
        pos.getX(i) + this.burstVelocities[i * 3] * dt,
        pos.getY(i) + this.burstVelocities[i * 3 + 1] * dt,
        pos.getZ(i) + this.burstVelocities[i * 3 + 2] * dt,
      );
    }
    pos.needsUpdate = true;
    mat.opacity = Math.min(1, this.burstLife / 1.4);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.unbindEvents();

    this.multiplayer.dispose();
    this.clearRemotePlayers();
    this.localCharacter.dispose();
    this.birds.dispose();
    this.chunkManager.dispose();
    this.foliage.dispose();
    this.skyAndClouds.dispose();
    this.textures.dispose();
    this.pmremEnvTex.dispose();
    this.motePoints.geometry.dispose();
    (this.motePoints.material as THREE.Material).dispose();
    this.burstPoints.geometry.dispose();
    (this.burstPoints.material as THREE.Material).dispose();
    this.audio.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    this.renderer.dispose();
  }
}
