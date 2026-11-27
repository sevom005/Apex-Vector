import { JET_ORDER, JET_SPECS } from '../core/JetSpecs.ts';
import type { JetId, QualityPreset, UserSettings } from '../core/types.ts';

export class HangarMenu {
  private readonly el: HTMLDivElement;
  private selectedJet: JetId;
  private settings: UserSettings;

  constructor(
    parent: HTMLElement,
    initialJet: JetId,
    initialSettings: UserSettings,
    callbacks: {
      onSelectJet: (jet: JetId) => void;
      onUpdateSettings: (patch: Partial<UserSettings>) => void;
      onLaunch: () => void;
    }
  ) {
    this.selectedJet = initialJet;
    this.settings = initialSettings;

    this.el = document.createElement('div');
    this.el.className = 'interactive';
    this.el.style.cssText = [
      'position:fixed;inset:0;display:flex;justify-content:space-between;align-items:stretch;',
      'padding:28px 34px;pointer-events:none;font-family:"Consolas","Segoe UI",monospace;',
    ].join('');

    parent.appendChild(this.el);
    this.render(callbacks);
  }

  setVisible(visible: boolean): void {
    this.el.style.display = visible ? 'flex' : 'none';
  }

  sync(jet: JetId, settings: UserSettings, callbacks: {
    onSelectJet: (jet: JetId) => void;
    onUpdateSettings: (patch: Partial<UserSettings>) => void;
    onLaunch: () => void;
  }): void {
    this.selectedJet = jet;
    this.settings = settings;
    this.render(callbacks);
  }

  private render(callbacks: {
    onSelectJet: (jet: JetId) => void;
    onUpdateSettings: (patch: Partial<UserSettings>) => void;
    onLaunch: () => void;
  }): void {
    const spec = JET_SPECS[this.selectedJet];
    const presets: QualityPreset[] = ['ULTRA', 'HIGH', 'PERFORMANCE'];

    const jetButtonsHtml = JET_ORDER.map((id) => {
      const s = JET_SPECS[id];
      const active = id === this.selectedJet;
      return `
        <button data-jet-btn="${id}" style="
          text-align:left;padding:12px 14px;cursor:pointer;border-radius:4px;
          background:${active ? 'rgba(43,228,255,0.16)' : 'rgba(8,15,26,0.78)'};
          border:1px solid ${active ? s.accentColor : 'rgba(43,228,255,0.28)'};
          color:#e5f7ff;transition:all .15s;">
          <div style="font-size:14px;font-weight:700;color:${s.accentColor};letter-spacing:1px;">${s.name}</div>
          <div style="font-size:11px;color:#8bbcd9;margin-top:2px;">${s.role}</div>
        </button>`;
    }).join('');

    const statBar = (label: string, val: number, col: string): string => `
      <div style="margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;font-size:11px;color:#a8d5ee;margin-bottom:3px;">
          <span>${label}</span><span>${val}</span>
        </div>
        <div style="height:6px;background:rgba(255,255,255,0.1);border-radius:2px;overflow:hidden;">
          <div style="width:${val}%;height:100%;background:${col};"></div>
        </div>
      </div>`;

    const qualityBtns = presets
      .map(
        (p) => `
      <button data-quality="${p}" style="
        flex:1;padding:6px 8px;font-size:11px;font-weight:700;cursor:pointer;border-radius:3px;
        background:${this.settings.quality === p ? '#2be4ff' : 'rgba(13,24,40,0.85)'};
        color:${this.settings.quality === p ? '#05101a' : '#8bc8e8'};
        border:1px solid rgba(43,228,255,0.4);">${p}</button>`
      )
      .join('');

    this.el.innerHTML = `
      <div style="width:360px;max-width:42vw;display:flex;flex-direction:column;justify-content:space-between;pointer-events:auto;">
        <div style="background:rgba(7,13,22,0.78);border:1px solid rgba(43,228,255,0.38);padding:18px 20px;border-radius:6px;backdrop-filter:blur(6px);">
          <div style="font-size:11px;letter-spacing:3px;color:#3effb4;">TACTICAL AEROSPACE DIVISION</div>
          <h1 style="font-size:30px;letter-spacing:3px;color:#ffffff;margin:4px 0 6px;">APEX VECTOR</h1>
          <div style="font-size:11px;color:#8bbcd9;line-height:1.45;">5v5 Squadron Dogfight + Airborne Command Carrier Assault</div>

          <div style="display:flex;flex-direction:column;gap:8px;margin-top:14px;">
            ${jetButtonsHtml}
          </div>

          <div style="margin-top:16px;padding-top:12px;border-top:1px solid rgba(43,228,255,0.22);">
            <div style="font-size:12px;color:#d8f4ff;margin-bottom:10px;line-height:1.4;">${spec.tagline}</div>
            ${statBar('TOP MACH SPEED', spec.statBars.speed, '#2be4ff')}
            ${statBar('TURN AGILITY', spec.statBars.agility, '#3effb4')}
            ${statBar('HULL ARMOR', spec.statBars.armor, '#ff9f2e')}
            ${statBar('VECTOR DRIFT RECOVERY', spec.statBars.drift, spec.accentColor)}
          </div>
        </div>
      </div>

      <div style="width:376px;max-width:42vw;display:flex;flex-direction:column;justify-content:flex-end;gap:12px;pointer-events:auto;">
        <div style="background:rgba(7,13,22,0.82);border:1px solid rgba(43,228,255,0.35);padding:16px 18px;border-radius:6px;backdrop-filter:blur(6px);">
          <div style="font-size:11px;font-weight:700;color:#2be4ff;letter-spacing:1.5px;margin-bottom:8px;">GRAPHICS PRESET</div>
          <div style="display:flex;gap:6px;margin-bottom:12px;">${qualityBtns}</div>

          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#cde9fa;margin-bottom:6px;">
            <label style="cursor:pointer;"><input type="checkbox" data-setting="mouseAim" ${this.settings.mouseAimEnabled ? 'checked' : ''} /> Mouse-Aim Stick</label>
            <label style="cursor:pointer;"><input type="checkbox" data-setting="invertY" ${this.settings.invertY ? 'checked' : ''} /> Invert Y-Pitch</label>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:3px 10px;font-size:11px;color:#92c1de;line-height:1.45;border-top:1px solid rgba(43,228,255,0.2);padding-top:8px;margin-top:8px;">
            <div><strong style="color:#3effb4;">SPACE</strong> Vector-Drift</div>
            <div><strong style="color:#ff9f2e;">SHIFT</strong> Afterburner</div>
            <div><strong style="color:#2be4ff;">CTRL / X</strong> Airbrake</div>
            <div><strong style="color:#2be4ff;">W/S/A/D/Q/E</strong> Flight</div>
            <div><strong style="color:#2be4ff;">LMB / J</strong> Vulcan</div>
            <div><strong style="color:#2be4ff;">RMB / K</strong> Missile</div>
            <div><strong style="color:#2be4ff;">R / TAB</strong> Mode / Target</div>
            <div><strong style="color:#2be4ff;">F / C / 1-3</strong> Flare/Cam/Squad</div>
          </div>
        </div>

        <button data-action="launch-sortie" style="
          padding:15px 22px;font-size:16px;font-weight:800;letter-spacing:3px;cursor:pointer;
          background:linear-gradient(90deg,#1ec8f5,#3effb4);color:#041019;border:none;border-radius:5px;
          box-shadow:0 0 22px rgba(43,228,255,0.38);">
          LAUNCH SORTIE
        </button>
      </div>
    `;

    this.el.querySelectorAll('[data-jet-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-jet-btn') as JetId;
        this.selectedJet = id;
        callbacks.onSelectJet(id);
        this.render(callbacks);
      });
    });

    this.el.querySelectorAll('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.getAttribute('data-quality') as QualityPreset;
        this.settings = { ...this.settings, quality: q };
        callbacks.onUpdateSettings({ quality: q });
        this.render(callbacks);
      });
    });

    this.el.querySelector('[data-setting="mouseAim"]')?.addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      this.settings = { ...this.settings, mouseAimEnabled: checked };
      callbacks.onUpdateSettings({ mouseAimEnabled: checked });
    });

    this.el.querySelector('[data-setting="invertY"]')?.addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      this.settings = { ...this.settings, invertY: checked };
      callbacks.onUpdateSettings({ invertY: checked });
    });

    this.el.querySelector('[data-action="launch-sortie"]')?.addEventListener('click', () => {
      callbacks.onLaunch();
    });
  }
}
