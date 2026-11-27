import type { MatchStats } from '../core/types.ts';

export class PostMatchScreen {
  private readonly el: HTMLDivElement;

  constructor(
    parent: HTMLElement,
    private readonly callbacks: {
      onFlyAgain: () => void;
      onChangeJet: () => void;
    }
  ) {
    this.el = document.createElement('div');
    this.el.className = 'interactive';
    this.el.style.cssText = [
      'position:fixed;inset:0;display:none;align-items:center;justify-content:center;',
      'background:rgba(4,9,17,0.82);backdrop-filter:blur(7px);z-index:25;',
      'font-family:"Consolas","Segoe UI",monospace;',
    ].join('');
    parent.appendChild(this.el);
  }

  hide(): void {
    this.el.style.display = 'none';
  }

  show(stats: MatchStats): void {
    const victory = stats.winner === 'VANGUARD';
    const acc = stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;
    const mins = Math.floor(stats.matchTimeSeconds / 60);
    const secs = Math.floor(stats.matchTimeSeconds % 60).toString().padStart(2, '0');

    const cell = (k: string, v: string): string => `
      <div style="background:rgba(15,29,46,0.85);border:1px solid rgba(43,228,255,0.28);padding:10px 12px;border-radius:4px;">
        <div style="font-size:10px;color:#8bbcd9;letter-spacing:1px;">${k}</div>
        <div style="font-size:20px;font-weight:800;color:#ffffff;margin-top:3px;">${v}</div>
      </div>`;

    this.el.innerHTML = `
      <div style="width:560px;max-width:94vw;background:#08121f;border:1px solid ${victory ? '#3effb4' : '#ff3d5a'};border-radius:6px;padding:26px;color:#e5f7ff;text-align:center;">
        <div style="font-size:11px;letter-spacing:3px;color:${victory ? '#3effb4' : '#ff526d'};">SORTIE DEBRIEFING</div>
        <h2 style="font-size:26px;letter-spacing:2.5px;margin:8px 0 6px;color:${victory ? '#3effb4' : '#ff3d5a'};white-space:nowrap;">
          ${victory ? 'VICTORY // AIR SUPREMACY' : 'DEFEAT // SQUADRON LOST'}
        </h2>
        <div style="font-size:12px;color:#93c5e2;margin-bottom:18px;">
          VANGUARD ${stats.vanguardTickets} — ${stats.obsidianTickets} OBSIDIAN &nbsp;|&nbsp; TIME ${mins}:${secs}
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;text-align:left;margin-bottom:20px;">
          ${cell('KILLS', String(stats.kills))}
          ${cell('ASSISTS', String(stats.assists))}
          ${cell('DEATHS', String(stats.deaths))}
          ${cell('DRIFT KILLS', String(stats.driftKills))}
          ${cell('CARRIER DMG', String(stats.carrierDamage))}
          ${cell('ACCURACY', `${acc}%`)}
        </div>

        <div style="display:flex;gap:12px;">
          <button data-action="fly-again" style="flex:1;padding:12px;font-size:14px;font-weight:800;cursor:pointer;background:linear-gradient(90deg,#1ec8f5,#3effb4);color:#041018;border:none;border-radius:4px;">FLY AGAIN</button>
          <button data-action="change-jet" style="flex:1;padding:12px;font-size:14px;font-weight:800;cursor:pointer;background:#102236;color:#2be4ff;border:1px solid #2be4ff;border-radius:4px;">CHANGE JET</button>
        </div>
      </div>
    `;

    this.el.style.display = 'flex';
    this.el.querySelector('[data-action="fly-again"]')?.addEventListener('click', this.callbacks.onFlyAgain);
    this.el.querySelector('[data-action="change-jet"]')?.addEventListener('click', this.callbacks.onChangeJet);
  }
}
