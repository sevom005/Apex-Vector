import * as THREE from 'three';
import type { AircraftEntity, MissileEntity } from '../core/types.ts';
import { CLOUD_BANKS } from '../world/CloudField.ts';

const _fwd = new THREE.Vector3();
const _rel = new THREE.Vector3();

export function drawRadarScope(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  player: AircraftEntity,
  aircraft: readonly AircraftEntity[],
  missiles: readonly MissileEntity[],
  carrierPos: THREE.Vector3 | null
): void {
  const radarRange = 4500;
  _fwd.set(0, 0, -1).applyQuaternion(player.flight.quaternion);
  const heading = Math.atan2(_fwd.x, -_fwd.z); // 0 = -Z north

  ctx.save();
  ctx.translate(cx, cy);

  // Tilted 2.5D radar disc backdrop
  ctx.save();
  ctx.scale(1, 0.72);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6, 15, 26, 0.76)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(43, 228, 255, 0.55)';
  ctx.stroke();

  // Concentric range rings
  ctx.strokeStyle = 'rgba(43, 228, 255, 0.22)';
  ctx.lineWidth = 1;
  for (const frac of [0.33, 0.66]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius * frac, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Forward scan FOV cone
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, radius, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
  ctx.closePath();
  ctx.fillStyle = 'rgba(43, 228, 255, 0.09)';
  ctx.fill();

  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);

  const toRadarXY = (wx: number, wz: number): [number, number] => {
    const dx = wx - player.flight.position.x;
    const dz = wz - player.flight.position.z;
    // Rotate world delta into heading-up frame
    const rx = dx * cosH + dz * sinH;
    const ry = -dx * sinH + dz * cosH;
    const scale = radius / radarRange;
    const px = rx * scale;
    const py = ry * scale;
    const d = Math.hypot(px, py);
    if (d > radius - 4) {
      const s = (radius - 4) / d;
      return [px * s, py * s];
    }
    return [px, py];
  };

  // Cloud Stealth Banks
  ctx.fillStyle = 'rgba(130, 195, 245, 0.16)';
  for (let i = 0; i < CLOUD_BANKS.length; i++) {
    const c = CLOUD_BANKS[i];
    const [rx, ry] = toRadarXY(c.x, c.z);
    const cr = Math.min(18, (c.rx / radarRange) * radius);
    ctx.beginPath();
    ctx.arc(rx, ry, cr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Carrier icon
  if (carrierPos) {
    const [kx, ky] = toRadarXY(carrierPos.x, carrierPos.z);
    ctx.fillStyle = '#ff9f2e';
    ctx.fillRect(kx - 5, ky - 3, 10, 6);
  }
  ctx.restore();

  // Aircraft blips with 2.5D relative altitude stems
  const scaleY = 0.72;
  for (let i = 0; i < aircraft.length; i++) {
    const ac = aircraft[i];
    if (!ac.alive || ac.isPlayer) continue;
    if (ac.team !== player.team && ac.flight.inCloudStealth && player.flight.position.distanceTo(ac.flight.position) > 1000) {
      continue;
    }
    const [rx, ry] = toRadarXY(ac.flight.position.x, ac.flight.position.z);
    const py = ry * scaleY;
    const altDiff = THREE.MathUtils.clamp((ac.flight.position.y - player.flight.position.y) / 45, -16, 16);

    const col = ac.team === 'VANGUARD' ? '#2be4ff' : ac.id === player.weapons.targetId ? '#ffea61' : '#ff3d5a';
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.2;

    // Vertical altitude stem
    ctx.beginPath();
    ctx.moveTo(rx, py);
    ctx.lineTo(rx, py - altDiff);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(rx, py - altDiff, ac.id === player.weapons.targetId ? 3.8 : 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Incoming Enemy Missiles on radar
  for (let i = 0; i < missiles.length; i++) {
    const m = missiles[i];
    if (!m.active || m.team === player.team) continue;
    _rel.subVectors(m.position, player.flight.position);
    if (_rel.lengthSq() > radarRange * radarRange) continue;
    const [mx, my] = toRadarXY(m.position.x, m.position.z);
    ctx.fillStyle = '#ff2a55';
    ctx.fillRect(mx - 2, my * scaleY - 2, 4, 4);
  }

  // Player center chevron
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.lineTo(4, 4);
  ctx.lineTo(0, 2);
  ctx.lineTo(-4, 4);
  ctx.closePath();
  ctx.fill();

  const radarLabel = 'TACTICAL RADAR // 4.5KM';
  ctx.font = '600 9px "Consolas", monospace';
  const labelW = ctx.measureText(radarLabel).width + 16;
  const labelY = radius * scaleY + 17;
  ctx.fillStyle = 'rgba(7, 14, 24, 0.78)';
  ctx.fillRect(-labelW * 0.5, labelY - 11, labelW, 15);
  ctx.strokeStyle = 'rgba(43, 228, 255, 0.38)';
  ctx.lineWidth = 1;
  ctx.strokeRect(-labelW * 0.5, labelY - 11, labelW, 15);
  ctx.fillStyle = '#7adfff';
  ctx.textAlign = 'center';
  ctx.fillText(radarLabel, 0, labelY);

  ctx.restore();
}
