import * as THREE from 'three';
import { solveBallisticLead } from '../combat/Ballistics.ts';
import { JET_SPECS } from '../core/JetSpecs.ts';
import type { AircraftEntity, CarrierSubsystem, HUDProjectionTarget } from '../core/types.ts';

const _proj = new THREE.Vector3();
const _leadWorld = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _toObj = new THREE.Vector3();

function projectToScreen(
  worldPos: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number
): { x: number; y: number; inFront: boolean; onScreen: boolean } {
  camera.getWorldDirection(_camFwd);
  _toObj.subVectors(worldPos, camera.position);
  const inFront = _toObj.dot(_camFwd) > 0;

  _proj.copy(worldPos).project(camera);
  if (!inFront) {
    _proj.x = -_proj.x;
    _proj.y = -_proj.y;
  }

  const sx = (_proj.x * 0.5 + 0.5) * width;
  const sy = (-_proj.y * 0.5 + 0.5) * height;
  const onScreen = inFront && sx >= 28 && sx <= width - 28 && sy >= 28 && sy <= height - 28;
  return { x: sx, y: sy, inFront, onScreen };
}

export function collectHUDTargets(
  player: AircraftEntity,
  aircraft: readonly AircraftEntity[],
  subsystems: readonly CarrierSubsystem[],
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number
): HUDProjectionTarget[] {
  const results: HUDProjectionTarget[] = [];
  const spec = JET_SPECS[player.jetId];

  for (let i = 0; i < aircraft.length; i++) {
    const ac = aircraft[i];
    if (!ac.alive || ac.isPlayer) continue;
    const dist = player.flight.position.distanceTo(ac.flight.position);
    if (dist > 6800) continue;

    // Stealthed enemies fade from HUD radar brackets at long range (> 950m)
    if (ac.team !== player.team && ac.flight.inCloudStealth && dist > 950 && ac.id !== player.weapons.targetId) {
      continue;
    }

    const p = projectToScreen(ac.flight.position, camera, width, height);
    const isSelected = ac.id === player.weapons.targetId;
    let leadScreenX: number | null = null;
    let leadScreenY: number | null = null;
    let leadOnScreen = false;

    if (isSelected && dist < 1850) {
      solveBallisticLead(
        player.flight.position,
        player.flight.velocity,
        ac.flight.position,
        ac.flight.velocity,
        spec.cannonSpeed,
        _leadWorld
      );
      const lp = projectToScreen(_leadWorld, camera, width, height);
      leadScreenX = lp.x;
      leadScreenY = lp.y;
      leadOnScreen = lp.onScreen;
    }

    results.push({
      id: ac.id,
      label: ac.callsign,
      team: ac.team,
      screenX: p.x,
      screenY: p.y,
      onScreen: p.onScreen,
      distance: dist,
      hpRatio: ac.hp / Math.max(1, ac.maxHp),
      isSelected,
      isLocked: isSelected && player.weapons.locked,
      lockProgress: isSelected ? player.weapons.lockProgress : 0,
      isSubsystem: false,
      invulnerable: false,
      leadScreenX,
      leadScreenY,
      leadOnScreen,
    });
  }

  for (let s = 0; s < subsystems.length; s++) {
    const sub = subsystems[s];
    if (!sub.alive) continue;
    const dist = player.flight.position.distanceTo(sub.worldPos);
    if (dist > 6200) continue;
    const isSelected = sub.id === player.weapons.targetId;
    if (sub.invulnerable && !isSelected && dist > 2600) continue;
    if ((sub.type === 'TURRET_FLAK' || sub.type === 'TURRET_SAM') && !isSelected && dist > 2600) {
      continue;
    }

    const p = projectToScreen(sub.worldPos, camera, width, height);

    results.push({
      id: sub.id,
      label: sub.name,
      team: 'SUBSYSTEM',
      screenX: p.x,
      screenY: p.y,
      onScreen: p.onScreen,
      distance: dist,
      hpRatio: sub.hp / Math.max(1, sub.maxHp),
      isSelected,
      isLocked: isSelected && player.weapons.locked,
      lockProgress: isSelected ? player.weapons.lockProgress : 0,
      isSubsystem: true,
      invulnerable: sub.invulnerable,
      leadScreenX: null,
      leadScreenY: null,
      leadOnScreen: false,
    });
  }

  return results;
}

export function drawProjectedTargets(
  ctx: CanvasRenderingContext2D,
  targets: readonly HUDProjectionTarget[],
  width: number,
  height: number,
  time: number
): void {
  const cx = width * 0.5;
  const cy = height * 0.5;

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const color =
      t.team === 'VANGUARD'
        ? '#2be4ff'
        : t.isSubsystem
          ? t.invulnerable
            ? '#6f8194'
            : '#ff9f2e'
          : t.isLocked
            ? '#ff3d5a'
            : '#ff6b4a';

    if (!t.onScreen) {
      if (t.team === 'VANGUARD' && !t.isSelected) continue;
      // Draw directional off-screen edge arrow
      const dx = t.screenX - cx;
      const dy = t.screenY - cy;
      const ang = Math.atan2(dy, dx);
      const rx = width * 0.44;
      const ry = height * 0.42;
      const ex = cx + Math.cos(ang) * rx;
      const ey = cy + Math.sin(ang) * ry;

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = t.isSelected ? 2.2 : 1.4;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-6, -6);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      if (t.isSelected) ctx.fill();
      else ctx.stroke();
      ctx.restore();
      continue;
    }

    // On-screen target bracket
    const sz = t.isSelected ? 17 : 12;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = t.isSelected ? 2.0 : 1.4;

    if (t.isSubsystem) {
      // Tactical hexagon for Carrier subsystems
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const px = t.screenX + Math.cos(a) * sz;
        const py = t.screenY + Math.sin(a) * sz;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    } else if (t.isSelected) {
      // Pulsing diamond lock diamond
      const pulse = t.isLocked ? 1 + 0.12 * Math.sin(time * 18) : 1;
      const d = sz * 1.25 * pulse;
      ctx.beginPath();
      ctx.moveTo(t.screenX, t.screenY - d);
      ctx.lineTo(t.screenX + d, t.screenY);
      ctx.lineTo(t.screenX, t.screenY + d);
      ctx.lineTo(t.screenX - d, t.screenY);
      ctx.closePath();
      ctx.stroke();
    } else {
      // Corner bracket square
      const c = sz * 0.45;
      ctx.beginPath();
      ctx.moveTo(t.screenX - sz, t.screenY - sz + c);
      ctx.lineTo(t.screenX - sz, t.screenY - sz);
      ctx.lineTo(t.screenX - sz + c, t.screenY - sz);
      ctx.moveTo(t.screenX + sz - c, t.screenY - sz);
      ctx.lineTo(t.screenX + sz, t.screenY - sz);
      ctx.lineTo(t.screenX + sz, t.screenY - sz + c);
      ctx.moveTo(t.screenX + sz, t.screenY + sz - c);
      ctx.lineTo(t.screenX + sz, t.screenY + sz);
      ctx.lineTo(t.screenX + sz - c, t.screenY + sz);
      ctx.moveTo(t.screenX - sz + c, t.screenY + sz);
      ctx.lineTo(t.screenX - sz, t.screenY + sz);
      ctx.lineTo(t.screenX - sz, t.screenY + sz - c);
      ctx.stroke();
    }

    // Progressive Lock-On Arc Ring
    if (t.isSelected && t.lockProgress > 0.02) {
      ctx.beginPath();
      ctx.strokeStyle = t.isLocked ? '#ff3d5a' : '#ffcf4d';
      ctx.lineWidth = 2.4;
      ctx.arc(
        t.screenX,
        t.screenY,
        sz + 8,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * t.lockProgress
      );
      ctx.stroke();
    }

    // Label, Distance & HP Strip (only clutter-free labels for selected or close targets)
    if (t.isSelected || (t.distance < 2100 && !t.isSubsystem)) {
      ctx.font = '600 10px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0, 6, 14, 0.92)';
      ctx.shadowBlur = 4;
      const distStr = `${Math.round(t.distance)}m`;
      ctx.fillText(t.isSelected ? `${t.label} [${distStr}]` : distStr, t.screenX, t.screenY + sz + 14);
      ctx.shadowBlur = 0;
    }

    if (t.team !== 'VANGUARD' && (t.isSelected || t.distance < 2600)) {
      const barW = 28;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(t.screenX - barW / 2, t.screenY - sz - 8, barW, 3);
      ctx.fillStyle = color;
      ctx.fillRect(t.screenX - barW / 2, t.screenY - sz - 8, barW * t.hpRatio, 3);
    }

    // Ballistic Gun Lead Indicator Pipper
    if (t.leadOnScreen && t.leadScreenX !== null && t.leadScreenY !== null) {
      ctx.strokeStyle = '#3effb4';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(t.screenX, t.screenY);
      ctx.lineTo(t.leadScreenX, t.leadScreenY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(t.leadScreenX, t.leadScreenY, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(t.leadScreenX, t.leadScreenY, 2, 0, Math.PI * 2);
      ctx.fillStyle = '#3effb4';
      ctx.fill();
    }

    ctx.restore();
  }
}
