import { useEffect, useRef } from 'react';
import { TerrainSampler, WATER_LEVEL } from '../game/noise';
import type { HudSnapshot } from '../game/types';

interface MinimapGta6Props {
  hud: HudSnapshot;
  sampler: TerrainSampler | null;
}

const MAP_W = 224;
const MAP_H = 148;
const WORLD_RANGE = 120; // meters half-width visible on radar

export function MinimapGta6({ hud, sampler }: MinimapGta6Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sampler) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = MAP_W;
    const h = MAP_H;
    const cx = w * 0.5;
    const cy = h * 0.55;
    const scale = w / (WORLD_RANGE * 2);

    ctx.clearRect(0, 0, w, h);

    // 1. Sample procedural terrain, rivers, and contour bands rotated to player heading
    // Step size 4px for ultra-fast ~60Hz/15Hz crisp radar rendering
    const step = 4;
    const cosY = Math.cos(hud.yawRad);
    const sinY = Math.sin(hud.yawRad);

    for (let py = 0; py < h; py += step) {
      for (let px = 0; px < w; px += step) {
        const sx = (px + step * 0.5 - cx) / scale;
        const sy = (py + step * 0.5 - cy) / scale;

        // Rotate radar local offset into world XZ
        const wx = hud.posX + sx * cosY + sy * sinY;
        const wz = hud.posZ - sx * sinY + sy * cosY;

        const elev = sampler.getHeight(wx, wz);
        const river = sampler.getRiverFactor(wx, wz);

        if (river > 0.22 && elev <= WATER_LEVEL + 0.45) {
          ctx.fillStyle = '#1f7a9c';
        } else if (elev < WATER_LEVEL) {
          ctx.fillStyle = '#174f68';
        } else if (elev < WATER_LEVEL + 1.1) {
          ctx.fillStyle = '#5c5849';
        } else if (elev > 30) {
          ctx.fillStyle = '#cfd9e3';
        } else if (elev > 19) {
          ctx.fillStyle = '#4f5a5c';
        } else {
          // Subtle topographic contour lines every 4m
          const contour = Math.abs((elev % 4) - 2) < 0.28;
          ctx.fillStyle = contour ? '#2b4734' : '#213829';
        }
        ctx.fillRect(px, py, step, step);
      }
    }

    const toMap = (wx: number, wz: number) => {
      const dx = wx - hud.posX;
      const dz = wz - hud.posZ;
      const rx = dx * cosY - dz * sinY;
      const ry = dx * sinY + dz * cosY;
      return {
        x: cx + rx * scale,
        y: cy + ry * scale,
      };
    };

    // 2. GPS Route Line to nearest unlit beacon (GTA-style amber dashed route)
    let nearestBeacon: { x: number; z: number } | null = null;
    let bestD = Infinity;
    for (const b of hud.beacons) {
      if (b.activated) continue;
      const d = (b.x - hud.posX) ** 2 + (b.z - hud.posZ) ** 2;
      if (d < bestD) {
        bestD = d;
        nearestBeacon = b;
      }
    }
    if (nearestBeacon) {
      const target = toMap(nearestBeacon.x, nearestBeacon.z);
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.78)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Villages (warm house squares)
    for (const v of hud.villages) {
      const p = toMap(v.x, v.z);
      if (p.x < 6 || p.x > w - 6 || p.y < 6 || p.y > h - 6) continue;
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#0b1210';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 6);
      ctx.lineTo(p.x + 5, p.y - 1);
      ctx.lineTo(p.x + 4, p.y + 5);
      ctx.lineTo(p.x - 4, p.y + 5);
      ctx.lineTo(p.x - 5, p.y - 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 4. Ridge Beacons (clamped to radar edge if outside)
    for (const b of hud.beacons) {
      const p = toMap(b.x, b.z);
      const clampedX = Math.max(8, Math.min(w - 8, p.x));
      const clampedY = Math.max(8, Math.min(h - 8, p.y));
      ctx.fillStyle = b.activated ? '#fbbf24' : '#38bdf8';
      ctx.strokeStyle = '#0b1210';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(clampedX, clampedY, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 5. Remote Multiplayer Players
    for (const rp of hud.remotePlayers) {
      const p = toMap(rp.x, rp.z);
      const clampedX = Math.max(8, Math.min(w - 8, p.x));
      const clampedY = Math.max(8, Math.min(h - 8, p.y));
      ctx.fillStyle = '#34d399';
      ctx.strokeStyle = '#0b1210';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(clampedX, clampedY, 4.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 6. Player View Cone & Center Directional Arrow
    ctx.save();
    const coneGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 42);
    coneGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    coneGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 42, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0b1210';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx + 5.5, cy + 5.5);
    ctx.lineTo(cx, cy + 2.5);
    ctx.lineTo(cx - 5.5, cy + 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 7. North Indicator along perimeter
    const northDist = 54;
    const nx = cx + Math.sin(hud.yawRad) * -northDist;
    const ny = cy + Math.cos(hud.yawRad) * -northDist;
    const clampedNx = Math.max(12, Math.min(w - 12, nx));
    const clampedNy = Math.max(12, Math.min(h - 12, ny));
    ctx.fillStyle = '#0b1210';
    ctx.beginPath();
    ctx.arc(clampedNx, clampedNy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2a03f';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', clampedNx, clampedNy + 0.5);
  }, [hud, sampler]);

  return (
    <div className="w-[224px] overflow-hidden rounded-lg border border-white/15 bg-[#0b1210]/90 shadow-xl">
      {/* Radar Canvas */}
      <div className="relative h-[148px] w-[224px] bg-[#14221a]">
        <canvas ref={canvasRef} width={MAP_W} height={MAP_H} className="block h-full w-full" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#0b1210]/90 to-transparent" />
        <div className="pointer-events-none absolute bottom-1 left-2 right-2 flex items-center justify-between text-[10px]">
          <span className="font-medium text-[#d5e3db]">{hud.biomeLabel}</span>
          <span className="font-mono-tabular text-[#9cb0a5]">{hud.speedKmh} km/h</span>
        </div>
      </div>

      {/* GTA-style Stamina & Flashlight Battery Strip */}
      <div className="grid grid-cols-2 gap-1.5 border-t border-white/10 bg-[#080d0b] px-2 py-1.5">
        <div>
          <div className="mb-0.5 flex justify-between text-[9px] text-[#9cb0a5]">
            <span>Stamina</span>
            <span className="font-mono-tabular">{hud.stamina}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-sm bg-white/10">
            <div
              className="h-full bg-[#22c55e] transition-[width] duration-75"
              style={{ width: `${hud.stamina}%` }}
            />
          </div>
        </div>
        <div>
          <div className="mb-0.5 flex justify-between text-[9px] text-[#9cb0a5]">
            <span>Torch {hud.flashlightOn ? 'On' : 'Off'}</span>
            <span className="font-mono-tabular">{hud.batteryPct}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-sm bg-white/10">
            <div
              className="h-full bg-[#e2a03f] transition-[width] duration-75"
              style={{ width: `${hud.batteryPct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
