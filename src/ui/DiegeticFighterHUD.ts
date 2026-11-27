import * as THREE from 'three';
import { JET_SPECS } from '../core/JetSpecs.ts';
import type {
  AircraftEntity,
  CameraMode,
  CarrierSubsystem,
  ControlInputs,
  KillFeedEntry,
  MatchStats,
  MissileEntity,
  RadioCallout,
  SquadOrder,
} from '../core/types.ts';
import { drawCockpitFrameOverlay, drawHUDVignettes, drawRespawnOverlay } from './HUDVignettes.ts';
import { drawRadarScope } from './Radar3DScope.ts';
import { collectHUDTargets, drawProjectedTargets } from './TargetLeadReticle.ts';

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _proj = new THREE.Vector3();

export class DiegeticFighterHUD {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 720;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('HUD 2D context unavailable');
    this.ctx = ctx;
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(width: number, height: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  clear(): void {
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  render(params: {
    player: AircraftEntity;
    aircraft: readonly AircraftEntity[];
    subsystems: readonly CarrierSubsystem[];
    missiles: readonly MissileEntity[];
    carrierPos: THREE.Vector3 | null;
    carrierDestroyed: boolean;
    carrierShieldRatio: number;
    stats: MatchStats;
    camera: THREE.PerspectiveCamera;
    cameraMode: CameraMode;
    inputs: ControlInputs;
    squadOrder: SquadOrder;
    killFeed: readonly KillFeedEntry[];
    radioFeed: readonly RadioCallout[];
    time: number;
  }): void {
    const { ctx, width: w, height: h } = this;
    const { player, stats, camera, cameraMode, inputs } = params;
    ctx.clearRect(0, 0, w, h);

    if (!player.alive) {
      drawRespawnOverlay(ctx, w, h, player.respawnTimer);
      return;
    }

    const fl = player.flight;
    const spec = JET_SPECS[player.jetId];

    // 1. Peripheral Vignettes (G-Load, Damage, Cloud Stealth Moisture)
    drawHUDVignettes(ctx, w, h, fl.gForce, player.hitFlashTimer, player.hp / player.maxHp, fl.inCloudStealth);

    // 2. Cockpit Canopy Strut Frame (when COCKPIT mode active)
    if (cameraMode === 'COCKPIT') {
      drawCockpitFrameOverlay(ctx, w, h);
    }

    // 3. 3D Target Brackets & Ballistic Lead Pipper
    const targets = collectHUDTargets(player, params.aircraft, params.subsystems, camera, w, h);
    drawProjectedTargets(ctx, targets, w, h, params.time);

    // 4. Center Pitch Ladder, Heading Tape, Bore Sight & Velocity Vector Marker
    this.drawCenterAvionics(player, camera, inputs);

    // 5. Left & Right Speed / Altitude / Weapons Tapes
    this.drawSideTapes(player, spec.name);

    // 6. Top Ticket Bar & Carrier Integrity
    this.drawTopMatchBar(stats, params.subsystems, params.carrierDestroyed, params.carrierShieldRatio);

    // 7. 2.5D Tactical Radar Scope (Bottom Right)
    const radarR = Math.max(66, Math.min(92, h * 0.115));
    drawRadarScope(
      ctx,
      w - radarR - 26,
      h - radarR - 28,
      radarR,
      player,
      params.aircraft,
      params.missiles,
      params.carrierPos
    );

    // 8. Killfeed (Top Right) & Squad Radio Feed (Bottom Left)
    this.drawFeeds(params.killFeed, params.radioFeed, params.squadOrder);

    // 9. Critical Cockpit Alerts (RWR / STALL / DRIFT / CLOUD STEALTH)
    this.drawStatusAlerts(player, cameraMode, params.time);
  }

  private drawCenterAvionics(
    player: AircraftEntity,
    camera: THREE.PerspectiveCamera,
    inputs: ControlInputs
  ): void {
    const { ctx, width: w, height: h } = this;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const fl = player.flight;

    _fwd.set(0, 0, -1).applyQuaternion(fl.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(fl.quaternion).normalize();
    const pitchRad = Math.asin(THREE.MathUtils.clamp(_fwd.y, -0.99, 0.99));
    const rollRad = Math.atan2(_right.y, Math.hypot(_right.x, _right.z));
    const headingDeg = ((Math.atan2(_fwd.x, -_fwd.z) * 180) / Math.PI + 360) % 360;

    // Center pitch ladder clipped in HUD central zone
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - 170, cy - 140, 340, 280);
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(-rollRad);
    const pxPerDeg = 5.2;
    const pitchDeg = THREE.MathUtils.radToDeg(pitchRad);

    ctx.strokeStyle = 'rgba(62, 255, 180, 0.65)';
    ctx.fillStyle = 'rgba(62, 255, 180, 0.82)';
    ctx.font = '600 10px "Consolas", monospace';
    ctx.lineWidth = 1.4;

    for (let deg = -60; deg <= 60; deg += 10) {
      const y = (pitchDeg - deg) * pxPerDeg;
      if (Math.abs(y) > 165) continue;
      if (deg === 0) {
        ctx.beginPath();
        ctx.moveTo(-90, y);
        ctx.lineTo(-24, y);
        ctx.moveTo(24, y);
        ctx.lineTo(90, y);
        ctx.stroke();
      } else {
        if (deg < 0) ctx.setLineDash([4, 4]);
        else ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(-58, y);
        ctx.lineTo(-22, y);
        ctx.lineTo(-22, y + (deg > 0 ? 6 : -6));
        ctx.moveTo(58, y);
        ctx.lineTo(22, y);
        ctx.lineTo(22, y + (deg > 0 ? 6 : -6));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.textAlign = 'right';
        ctx.fillText(`${deg}`, -64, y + 3);
      }
    }
    ctx.restore();

    // Fixed center nose boresight reticle
    ctx.save();
    ctx.strokeStyle = '#3effb4';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy);
    ctx.lineTo(cx - 3, cy);
    ctx.moveTo(cx + 3, cy);
    ctx.lineTo(cx + 10, cy);
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy - 3);
    ctx.stroke();

    // Projected Velocity-Vector Flight Path Marker (essential during Vector-Drift!)
    if (fl.speed > 30) {
      _velDir.copy(fl.velocity).divideScalar(fl.speed);
      _proj.copy(fl.position).addScaledVector(_velDir, 450).project(camera);
      const vx = (_proj.x * 0.5 + 0.5) * w;
      const vy = (-_proj.y * 0.5 + 0.5) * h;
      if (_proj.z < 1 && vx > 40 && vx < w - 40 && vy > 40 && vy < h - 40) {
        ctx.strokeStyle = fl.driftActive ? '#3effb4' : '#2be4ff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(vx, vy, 7, 0, Math.PI * 2);
        ctx.moveTo(vx - 15, vy);
        ctx.lineTo(vx - 7, vy);
        ctx.moveTo(vx + 7, vy);
        ctx.lineTo(vx + 15, vy);
        ctx.moveTo(vx, vy - 7);
        ctx.lineTo(vx, vy - 13);
        ctx.stroke();
      }
    }

    // Mouse-Aim Virtual Joystick Cursor
    if (inputs.mouseActive) {
      const mx = cx + (inputs.mouseAimX / 1.35) * (w * 0.42);
      const my = cy - (inputs.mouseAimY / 1.35) * (h * 0.42);
      ctx.strokeStyle = 'rgba(43, 228, 255, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(mx, my);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mx, my, 10, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Heading Compass Tape (neatly below Carrier integrity pill)
    const compY = 78;
    ctx.fillStyle = 'rgba(7, 15, 26, 0.72)';
    ctx.fillRect(cx - 130, compY - 12, 260, 22);
    ctx.strokeStyle = 'rgba(43, 228, 255, 0.45)';
    ctx.strokeRect(cx - 130, compY - 12, 260, 22);
    ctx.fillStyle = '#d8f4ff';
    ctx.font = '700 12px "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`HDG ${Math.round(headingDeg).toString().padStart(3, '0')}°`, cx, compY + 3);
    ctx.restore();
  }

  private drawSideTapes(player: AircraftEntity, jetName: string): void {
    const { ctx, width: w, height: h } = this;
    const fl = player.flight;
    const wp = player.weapons;
    const midY = h * 0.5;
    const leftX = Math.max(24, w * 0.045);
    const rightX = w - Math.max(155, w * 0.045 + 130);

    ctx.save();
    ctx.font = '700 13px "Consolas", monospace';

    // Left: Speed, Mach, Afterburner Bar
    ctx.fillStyle = 'rgba(7, 15, 26, 0.7)';
    ctx.fillRect(leftX, midY - 62, 128, 124);
    ctx.strokeStyle = 'rgba(43, 228, 255, 0.45)';
    ctx.strokeRect(leftX, midY - 62, 128, 124);

    const kts = Math.round(fl.speed * 1.94384);
    ctx.fillStyle = '#2be4ff';
    ctx.fillText(`SPD ${kts} KTS`, leftX + 10, midY - 38);
    ctx.fillStyle = fl.mach >= 1.0 ? '#3effb4' : '#9edbff';
    ctx.fillText(`MACH ${fl.mach.toFixed(2)}`, leftX + 10, midY - 16);
    ctx.fillStyle = '#d8f4ff';
    ctx.fillText(`THR ${Math.round(fl.throttle * 100)}%`, leftX + 10, midY + 6);

    ctx.fillStyle = '#122436';
    ctx.fillRect(leftX + 10, midY + 18, 108, 8);
    ctx.fillStyle = fl.afterburnerActive ? '#ff9f2e' : '#2be4ff';
    ctx.fillRect(leftX + 10, midY + 18, 108 * fl.afterburnerEnergy, 8);
    ctx.font = '600 10px "Consolas", monospace';
    ctx.fillStyle = '#8cc7e8';
    ctx.fillText(fl.afterburnerActive ? 'AB ENGAGED [SHIFT]' : 'AFTERBURNER', leftX + 10, midY + 42);

    // Right: Altitude, G-Load, Hull, Weapons
    ctx.fillStyle = 'rgba(7, 15, 26, 0.7)';
    ctx.fillRect(rightX, midY - 82, 136, 168);
    ctx.strokeStyle = 'rgba(43, 228, 255, 0.45)';
    ctx.strokeRect(rightX, midY - 82, 136, 168);

    ctx.font = '700 13px "Consolas", monospace';
    ctx.fillStyle = '#2be4ff';
    ctx.fillText(`ALT ${Math.round(fl.altitude)} M`, rightX + 10, midY - 58);
    ctx.fillStyle = fl.gForce > 6.5 ? '#ff9f2e' : '#d8f4ff';
    ctx.fillText(`G   ${fl.gForce.toFixed(1)} G`, rightX + 10, midY - 36);

    // Hull HP
    const hpRatio = player.hp / Math.max(1, player.maxHp);
    ctx.fillStyle = hpRatio < 0.35 ? '#ff3d5a' : '#3effb4';
    ctx.fillText(`HULL ${Math.round(hpRatio * 100)}%`, rightX + 10, midY - 12);
    ctx.fillStyle = '#142430';
    ctx.fillRect(rightX + 10, midY - 4, 116, 6);
    ctx.fillStyle = hpRatio < 0.35 ? '#ff3d5a' : '#3effb4';
    ctx.fillRect(rightX + 10, midY - 4, 116 * hpRatio, 6);

    // Missiles & Flares & Cannon Heat
    ctx.font = '600 11px "Consolas", monospace';
    ctx.fillStyle = wp.selectedMissile === 'IR' ? '#ffcf4d' : '#85a6bd';
    ctx.fillText(`[R] IR MSL:  ${wp.irAmmo}`, rightX + 10, midY + 20);
    ctx.fillStyle = wp.selectedMissile === 'RADAR' ? '#3effb4' : '#85a6bd';
    ctx.fillText(`[R] RDR MSL: ${wp.radarAmmo}`, rightX + 10, midY + 38);
    ctx.fillStyle = '#ff9f2e';
    ctx.fillText(`[F] FLARES:  ${wp.flares}`, rightX + 10, midY + 56);
    ctx.fillStyle = wp.cannonOverheated ? '#ff3d5a' : '#9edbff';
    ctx.fillText(`GUN HEAT ${Math.round(wp.cannonHeat * 100)}%`, rightX + 10, midY + 74);

    // Top-left aircraft callsign tag with readable dark glass pill
    ctx.fillStyle = 'rgba(7, 14, 24, 0.72)';
    ctx.fillRect(16, 14, 218, 22);
    ctx.strokeStyle = 'rgba(43, 228, 255, 0.38)';
    ctx.strokeRect(16, 14, 218, 22);
    ctx.fillStyle = '#2be4ff';
    ctx.font = '700 11px "Consolas", monospace';
    ctx.fillText(`${player.callsign} // ${jetName}`, 24, 29);
    ctx.restore();
  }

  private drawTopMatchBar(
    stats: MatchStats,
    subsystems: readonly CarrierSubsystem[],
    carrierDestroyed: boolean,
    carrierShieldRatio: number
  ): void {
    const { ctx, width: w } = this;
    const cx = w * 0.5;
    ctx.save();

    ctx.fillStyle = 'rgba(7, 14, 24, 0.8)';
    ctx.fillRect(cx - 190, 12, 380, 26);
    ctx.strokeStyle = 'rgba(43, 228, 255, 0.48)';
    ctx.strokeRect(cx - 190, 12, 380, 26);

    ctx.font = '700 13px "Consolas", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#2be4ff';
    ctx.fillText(`VAN ${stats.vanguardTickets}`, cx - 178, 30);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ff3d5a';
    ctx.fillText(`OBS ${stats.obsidianTickets}`, cx + 178, 30);

    const mins = Math.floor(stats.matchTimeSeconds / 60);
    const secs = Math.floor(stats.matchTimeSeconds % 60).toString().padStart(2, '0');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2f4ff';
    ctx.fillText(`${mins}:${secs}`, cx, 30);

    // Carrier status pill cleanly attached under top match bar
    const aliveSubs = subsystems.filter((s) => s.alive).length;
    ctx.fillStyle = 'rgba(7, 14, 24, 0.75)';
    ctx.fillRect(cx - 130, 41, 260, 18);
    ctx.strokeStyle = 'rgba(255, 159, 46, 0.36)';
    ctx.strokeRect(cx - 130, 41, 260, 18);

    ctx.font = '600 10px "Consolas", monospace';
    ctx.fillStyle = carrierDestroyed ? '#3effb4' : '#ff9f2e';
    const shPct = Math.round(carrierShieldRatio * 100);
    const label = carrierDestroyed
      ? 'CARRIER DESTROYED'
      : carrierShieldRatio > 0.01
        ? `CARRIER: ${aliveSubs}/8  |  SHIELD ${shPct}%`
        : `CARRIER: ${aliveSubs}/8  |  CORE VULNERABLE`;
    ctx.fillText(label, cx, 53);
    ctx.restore();
  }

  private drawFeeds(
    killFeed: readonly KillFeedEntry[],
    radioFeed: readonly RadioCallout[],
    squadOrder: SquadOrder
  ): void {
    const { ctx, width: w, height: h } = this;
    ctx.save();

    // Killfeed top-right with crisp dark glass pill backing
    ctx.textAlign = 'right';
    ctx.font = '600 11px "Consolas", monospace';
    for (let i = 0; i < killFeed.length && i < 4; i++) {
      const k = killFeed[i];
      const msg = k.isDriftKill ? `[DRIFT] ${k.text}` : k.text;
      const mw = ctx.measureText(msg).width;
      const rowY = 16 + i * 23;
      ctx.fillStyle = 'rgba(7, 14, 24, 0.74)';
      ctx.fillRect(w - 28 - mw, rowY, mw + 14, 18);
      ctx.strokeStyle = k.team === 'VANGUARD' ? 'rgba(43, 228, 255, 0.32)' : 'rgba(255, 61, 90, 0.35)';
      ctx.strokeRect(w - 28 - mw, rowY, mw + 14, 18);
      ctx.fillStyle = k.team === 'VANGUARD' ? '#4be8ff' : '#ff6b81';
      ctx.fillText(msg, w - 21, rowY + 13);
    }

    // Squad Orders + Radio Log bottom-left (430px wide so messages never overflow border)
    const bx = 22;
    const by = h - 22;
    const bw = 430;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(7, 15, 26, 0.78)';
    ctx.fillRect(bx, by - 96, bw, 96);
    ctx.strokeStyle = 'rgba(43, 228, 255, 0.38)';
    ctx.strokeRect(bx, by - 96, bw, 96);

    ctx.font = '700 10px "Consolas", monospace';
    ctx.fillStyle = '#3effb4';
    ctx.fillText(`[1] ATTACK  [2] COVER  [3] CARRIER   :: ${squadOrder}`, bx + 12, by - 76);

    ctx.font = '600 10px "Consolas", monospace';
    for (let i = 0; i < radioFeed.length && i < 3; i++) {
      const r = radioFeed[i];
      ctx.fillStyle = r.team === 'VANGUARD' ? '#b3efff' : '#ff9eb0';
      const line = `${r.sender}: ${r.text}`;
      ctx.fillText(line.length > 64 ? `${line.slice(0, 61)}...` : line, bx + 12, by - 53 + i * 19);
    }
    ctx.restore();
  }

  private drawStatusAlerts(player: AircraftEntity, cameraMode: CameraMode, time: number): void {
    const { ctx, width: w, height: h } = this;
    const cx = w * 0.5;
    const fl = player.flight;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 13px "Consolas", monospace';

    let y = h * 0.74;
    const drawAlert = (txt: string, col: string): void => {
      const aw = ctx.measureText(txt).width + 20;
      ctx.fillStyle = 'rgba(7, 14, 24, 0.72)';
      ctx.fillRect(cx - aw * 0.5, y - 13, aw, 18);
      ctx.fillStyle = col;
      ctx.fillText(txt, cx, y);
      y += 22;
    };

    if (fl.driftActive) {
      drawAlert(`<< POST-STALL VECTOR DRIFT // ${Math.round(fl.driftAngleDeg)}° >>`, '#3effb4');
    }
    if (fl.inCloudStealth) {
      drawAlert('[ CLOUD STEALTH // RADAR SIGNATURE MASKED ]', '#9be0ff');
    }
    if (player.weapons.lockBrokenByCloud) {
      drawAlert('TARGET IN STORM CLOUD — LOCK DISRUPTED', '#ffcf4d');
    }
    if (player.incomingMissileWarning && Math.floor(time * 8) % 2 === 0) {
      ctx.fillStyle = '#ff3d5a';
      ctx.fillText('!! WARNING: MISSILE LOCK — DEPLOY FLARES [F] !!', cx, h * 0.25);
    }
    if (fl.stallWarning) {
      ctx.fillStyle = '#ff9f2e';
      ctx.fillText('STALL WARNING — INCREASE THROTTLE [SHIFT]', cx, h * 0.29);
    }

    const hint = `[C] CAM: ${cameraMode}  |  [SPACE] VECTOR-DRIFT  |  [ESC] PAUSE`;
    ctx.font = '600 10px "Consolas", monospace';
    const hw = ctx.measureText(hint).width + 22;
    ctx.fillStyle = 'rgba(7, 14, 24, 0.68)';
    ctx.fillRect(cx - hw * 0.5, h - 28, hw, 18);
    ctx.fillStyle = 'rgba(205, 238, 255, 0.85)';
    ctx.fillText(hint, cx, h - 15);
    ctx.restore();
  }
}
