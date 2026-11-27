export function drawHUDVignettes(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  gForce: number,
  hitFlash: number,
  hpRatio: number,
  inCloud: boolean
): void {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const outerR = Math.hypot(cx, cy);

  if (gForce > 4.2) {
    const alpha = Math.min(0.45, ((gForce - 4.2) / 6.5) * 0.45);
    const grad = ctx.createRadialGradient(cx, cy, outerR * 0.42, cx, cy, outerR);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(2, 6, 14, ${alpha.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  if (inCloud) {
    const grad = ctx.createRadialGradient(cx, cy, outerR * 0.35, cx, cy, outerR);
    grad.addColorStop(0, 'rgba(180, 225, 255, 0)');
    grad.addColorStop(1, 'rgba(155, 212, 248, 0.24)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  if (hitFlash > 0 || hpRatio < 0.3) {
    const pulse = Math.max(hitFlash * 2.4, hpRatio < 0.3 ? 0.18 : 0);
    const grad = ctx.createRadialGradient(cx, cy, outerR * 0.45, cx, cy, outerR);
    grad.addColorStop(0, 'rgba(255, 30, 60, 0)');
    grad.addColorStop(1, `rgba(255, 36, 68, ${Math.min(0.5, pulse).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
}

export function drawCockpitFrameOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): void {
  // Subtle HUD combiner corner ticks framing the real 3D CockpitInteriorRig without blocking top compass
  ctx.save();
  ctx.strokeStyle = 'rgba(43, 228, 255, 0.32)';
  ctx.lineWidth = 1.6;
  const lx = w * 0.34;
  const rx = w * 0.66;
  const ty = h * 0.25;
  const by = h * 0.72;
  const arm = 22;

  ctx.beginPath();
  ctx.moveTo(lx, ty + arm);
  ctx.lineTo(lx, ty);
  ctx.lineTo(lx + arm, ty);
  ctx.moveTo(rx - arm, ty);
  ctx.lineTo(rx, ty);
  ctx.lineTo(rx, ty + arm);
  ctx.moveTo(lx, by - arm);
  ctx.lineTo(lx, by);
  ctx.lineTo(lx + arm, by);
  ctx.moveTo(rx - arm, by);
  ctx.lineTo(rx, by);
  ctx.lineTo(rx, by - arm);
  ctx.stroke();
  ctx.restore();
}

export function drawRespawnOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timer: number
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 20, 0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.font = '700 24px "Consolas", monospace';
  ctx.fillStyle = '#ff3d5a';
  ctx.fillText('AIRFRAME LOST — LAUNCHING RESERVE FIGHTER', w * 0.5, h * 0.47);
  ctx.font = '600 16px "Consolas", monospace';
  ctx.fillStyle = '#2be4ff';
  ctx.fillText(`REDEPLOY IN ${Math.max(0, timer).toFixed(1)}s`, w * 0.5, h * 0.53);
  ctx.restore();
}
