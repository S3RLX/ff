import type { ChatMessageItem } from './types';

export interface RemotePlayerPayload {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  moving: boolean;
  sprinting: boolean;
  flashlight: boolean;
  skinId: string;
  customSkin: string | null;
}

export interface MultiplayerEvents {
  onStatusChange: (connected: boolean, selfId: string | null, playerCount: number) => void;
  onRoomInit: (data: {
    selfId: string;
    seed: number;
    players: RemotePlayerPayload[];
    activatedBeacons: string[];
    chatHistory: ChatMessageItem[];
  }) => void;
  onPlayerJoin: (player: RemotePlayerPayload) => void;
  onPlayerMove: (data: {
    id: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    moving: boolean;
    sprinting: boolean;
    flashlight: boolean;
  }) => void;
  onPlayerProfile: (player: RemotePlayerPayload) => void;
  onPlayerLeave: (id: string) => void;
  onBeaconLit: (beaconId: string, byName: string, totalLit: number) => void;
  onChatMessage: (message: ChatMessageItem) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private events: MultiplayerEvents;
  private enabled = false;
  private destroyed = false;
  private reconnectTimer = 0;
  private selfId: string | null = null;
  private knownPlayerIds = new Set<string>();

  private lastJoinPayload: {
    roomId: string;
    seed: number;
    name: string;
    skinId: string;
    customSkin: string | null;
    x: number;
    y: number;
    z: number;
    yaw: number;
  } | null = null;

  constructor(events: MultiplayerEvents) {
    this.events = events;
  }

  public connect(joinPayload: {
    roomId: string;
    seed: number;
    name: string;
    skinId: string;
    customSkin: string | null;
    x: number;
    y: number;
    z: number;
    yaw: number;
  }): void {
    this.lastJoinPayload = joinPayload;
    this.enabled = true;
    this.openSocket();
  }

  public disconnect(): void {
    this.enabled = false;
    window.clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.knownPlayerIds.clear();
    this.selfId = null;
    this.events.onStatusChange(false, null, 0);
  }

  private openSocket(): void {
    if (this.destroyed || !this.enabled) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.lastJoinPayload) {
          this.sendRaw({ type: 'join', ...this.lastJoinPayload });
        }
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = msg.type;
        if (type === 'room:init') {
          this.selfId = String(msg.selfId ?? '');
          const players = (msg.players as RemotePlayerPayload[]) ?? [];
          this.knownPlayerIds = new Set(players.map((p) => p.id));
          this.events.onStatusChange(true, this.selfId, this.knownPlayerIds.size + 1);
          this.events.onRoomInit({
            selfId: this.selfId,
            seed: Number(msg.seed ?? 48291),
            players,
            activatedBeacons: (msg.activatedBeacons as string[]) ?? [],
            chatHistory: (msg.chatHistory as ChatMessageItem[]) ?? [],
          });
        } else if (type === 'player:join') {
          const player = msg.player as RemotePlayerPayload;
          if (!player || player.id === this.selfId || this.knownPlayerIds.has(player.id)) return;
          this.knownPlayerIds.add(player.id);
          this.events.onStatusChange(true, this.selfId, this.knownPlayerIds.size + 1);
          this.events.onPlayerJoin(player);
        } else if (type === 'player:move') {
          this.events.onPlayerMove(
            msg as unknown as {
              id: string;
              x: number;
              y: number;
              z: number;
              yaw: number;
              pitch: number;
              moving: boolean;
              sprinting: boolean;
              flashlight: boolean;
            },
          );
        } else if (type === 'player:profile') {
          const player = msg.player as RemotePlayerPayload;
          if (player) this.events.onPlayerProfile(player);
        } else if (type === 'player:leave') {
          const id = String(msg.id ?? '');
          if (this.knownPlayerIds.delete(id)) {
            this.events.onStatusChange(true, this.selfId, this.knownPlayerIds.size + 1);
            this.events.onPlayerLeave(id);
          }
        } else if (type === 'beacon:lit') {
          this.events.onBeaconLit(
            String(msg.beaconId ?? ''),
            String(msg.byName ?? 'Explorer'),
            Number(msg.totalLit ?? 0),
          );
        } else if (type === 'chat:msg') {
          const message = msg.message as ChatMessageItem;
          if (message) this.events.onChatMessage(message);
        }
      };

      ws.onclose = () => {
        this.ws = null;
        this.events.onStatusChange(false, null, 0);
        if (this.enabled && !this.destroyed) {
          window.clearTimeout(this.reconnectTimer);
          this.reconnectTimer = window.setTimeout(() => this.openSocket(), 2200);
        }
      };

      ws.onerror = () => {
        // Handled by onclose reconnect
      };
    } catch {
      // Ignore socket constructor failures in restricted sandboxes
    }
  }

  public sendMove(state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    moving: boolean;
    sprinting: boolean;
    flashlight: boolean;
  }): void {
    this.sendRaw({ type: 'move', ...state });
  }

  public sendProfile(name: string, skinId: string, customSkin: string | null): void {
    if (this.lastJoinPayload) {
      this.lastJoinPayload.name = name;
      this.lastJoinPayload.skinId = skinId;
      this.lastJoinPayload.customSkin = customSkin;
    }
    this.sendRaw({ type: 'profile', name, skinId, customSkin });
  }

  public sendBeaconActivate(beaconId: string): void {
    this.sendRaw({ type: 'beacon:activate', beaconId });
  }

  public sendChat(text: string): void {
    this.sendRaw({ type: 'chat', text });
  }

  private sendRaw(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public dispose(): void {
    this.destroyed = true;
    this.disconnect();
  }
}
