import type { QualityPreset, UserSettings } from '../core/types.ts';

export interface PauseCallbacks {
  onResume: () => void;
  onRestart: () => void;
  onReturnHangar: () => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
}

export class PauseModal {
  private readonly el: HTMLDivElement;
  private settings: UserSettings;
  private readonly callbacks: PauseCallbacks;

  constructor(parent: HTMLElement, initialSettings: UserSettings, callbacks: PauseCallbacks) {
    this.settings = initialSettings;
    this.callbacks = callbacks;

    this.el = document.createElement('div');
    this.el.className = 'interactive';
    this.el.style.cssText = [
      'position:fixed;inset:0;display:none;align-items:center;justify-content:center;',
      'background:rgba(4,9,17,0.72);backdrop-filter:blur(6px);z-index:20;',
      'font-family:"Consolas","Segoe UI",monospace;',
    ].join('');
    parent.appendChild(this.el);
    this.render();
  }

  setVisible(visible: boolean, settings?: UserSettings): void {
    if (settings) this.settings = settings;
    this.el.style.display = visible ? 'flex' : 'none';
    if (visible) this.render();
  }

  private render(): void {
    const presets: QualityPreset[] = ['ULTRA', 'HIGH', 'PERFORMANCE'];
    const qualityBtns = presets
      .map(
        (p) => `
      <button data-pause-quality="${p}" style="
        flex:1;padding:7px;font-size:11px;font-weight:700;cursor:pointer;border-radius:3px;
        background:${this.settings.quality === p ? '#2be4ff' : '#0f1b2b'};
        color:${this.settings.quality === p ? '#05101a' : '#8ec6e6'};
        border:1px solid rgba(43,228,255,0.45);">${p}</button>`
      )
      .join('');

    this.el.innerHTML = `
      <div style="width:460px;max-width:92vw;background:#08121f;border:1px solid #2be4ff;border-radius:6px;padding:22px 24px;color:#def4ff;">
        <div style="font-size:11px;color:#3effb4;letter-spacing:2px;">FLIGHT DECK PAUSED</div>
        <h2 style="margin:4px 0 14px;font-size:22px;letter-spacing:2px;">AVIONICS & SETTINGS</h2>

        <div style="font-size:11px;color:#8cc8e8;margin-bottom:6px;">GRAPHICS QUALITY</div>
        <div style="display:flex;gap:8px;margin-bottom:14px;">${qualityBtns}</div>

        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:10px;">
          <label style="cursor:pointer;"><input type="checkbox" data-p="mouseAim" ${this.settings.mouseAimEnabled ? 'checked' : ''} /> Mouse-Aim Stick</label>
          <label style="cursor:pointer;"><input type="checkbox" data-p="invertY" ${this.settings.invertY ? 'checked' : ''} /> Invert Y-Pitch</label>
          <label style="cursor:pointer;"><input type="checkbox" data-p="muted" ${this.settings.muted ? 'checked' : ''} /> Mute Audio</label>
        </div>

        <label style="display:block;font-size:11px;color:#9cd2ef;margin-bottom:8px;">
          MOUSE SENSITIVITY (<span data-p-val="sens">${this.settings.mouseSensitivity.toFixed(2)}x</span>)
          <input type="range" min="0.4" max="2.2" step="0.05" value="${this.settings.mouseSensitivity}" data-p="sens" style="width:100%;margin-top:4px;" />
        </label>

        <label style="display:block;font-size:11px;color:#9cd2ef;margin-bottom:8px;">
          MASTER VOLUME (<span data-p-val="master">${Math.round(this.settings.masterVolume * 100)}%</span>)
          <input type="range" min="0" max="1" step="0.05" value="${this.settings.masterVolume}" data-p="master" style="width:100%;margin-top:4px;" />
        </label>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:8px;">
          <label style="display:block;font-size:11px;color:#9cd2ef;">
            SFX VOLUME (<span data-p-val="sfx">${Math.round(this.settings.sfxVolume * 100)}%</span>)
            <input type="range" min="0" max="1" step="0.05" value="${this.settings.sfxVolume}" data-p="sfx" style="width:100%;margin-top:4px;" />
          </label>
          <label style="display:block;font-size:11px;color:#9cd2ef;">
            ENGINE VOLUME (<span data-p-val="engine">${Math.round(this.settings.engineVolume * 100)}%</span>)
            <input type="range" min="0" max="1" step="0.05" value="${this.settings.engineVolume}" data-p="engine" style="width:100%;margin-top:4px;" />
          </label>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;font-size:11px;color:#8ab6d4;background:rgba(255,255,255,0.04);padding:10px;border-radius:4px;margin:10px 0 16px;">
          <div><b style="color:#3effb4;">SPACE</b> Vector-Drift</div>
          <div><b style="color:#ff9f2e;">SHIFT</b> Afterburner</div>
          <div><b style="color:#2be4ff;">CTRL / X</b> Airbrake</div>
          <div><b style="color:#2be4ff;">W/S/A/D/Q/E</b> Maneuver</div>
          <div><b style="color:#2be4ff;">LMB / J</b> Cannon</div>
          <div><b style="color:#2be4ff;">RMB / K</b> Missile</div>
          <div><b style="color:#2be4ff;">R / TAB</b> Mode / Target</div>
          <div><b style="color:#2be4ff;">F / C / 1-3</b> Flare/Cam/Squad</div>
        </div>

        <div style="display:flex;gap:10px;">
          <button data-p-action="resume" style="flex:1;padding:10px;font-weight:700;cursor:pointer;background:#3effb4;color:#041018;border:none;border-radius:4px;">RESUME</button>
          <button data-p-action="restart" style="flex:1;padding:10px;font-weight:700;cursor:pointer;background:#10253a;color:#2be4ff;border:1px solid #2be4ff;border-radius:4px;">RESTART</button>
          <button data-p-action="hangar" style="flex:1;padding:10px;font-weight:700;cursor:pointer;background:#1a1524;color:#ff8ea1;border:1px solid #ff3d5a;border-radius:4px;">HANGAR</button>
        </div>
      </div>
    `;

    this.el.querySelectorAll('[data-pause-quality]').forEach((b) => {
      b.addEventListener('click', () => {
        const q = b.getAttribute('data-pause-quality') as QualityPreset;
        this.settings = { ...this.settings, quality: q };
        this.callbacks.onUpdateSettings({ quality: q });
        this.render();
      });
    });

    this.el.querySelector('[data-p="mouseAim"]')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLInputElement).checked;
      this.settings = { ...this.settings, mouseAimEnabled: val };
      this.callbacks.onUpdateSettings({ mouseAimEnabled: val });
    });

    this.el.querySelector('[data-p="invertY"]')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLInputElement).checked;
      this.settings = { ...this.settings, invertY: val };
      this.callbacks.onUpdateSettings({ invertY: val });
    });

    this.el.querySelector('[data-p="muted"]')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLInputElement).checked;
      this.settings = { ...this.settings, muted: val };
      this.callbacks.onUpdateSettings({ muted: val });
    });

    this.el.querySelector('[data-p="sens"]')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      this.settings = { ...this.settings, mouseSensitivity: val };
      const lbl = this.el.querySelector('[data-p-val="sens"]');
      if (lbl) lbl.textContent = `${val.toFixed(2)}x`;
      this.callbacks.onUpdateSettings({ mouseSensitivity: val });
    });

    this.el.querySelector('[data-p="master"]')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      this.settings = { ...this.settings, masterVolume: val };
      const lbl = this.el.querySelector('[data-p-val="master"]');
      if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
      this.callbacks.onUpdateSettings({ masterVolume: val });
    });

    this.el.querySelector('[data-p="sfx"]')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      this.settings = { ...this.settings, sfxVolume: val };
      const lbl = this.el.querySelector('[data-p-val="sfx"]');
      if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
      this.callbacks.onUpdateSettings({ sfxVolume: val });
    });

    this.el.querySelector('[data-p="engine"]')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      this.settings = { ...this.settings, engineVolume: val };
      const lbl = this.el.querySelector('[data-p-val="engine"]');
      if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
      this.callbacks.onUpdateSettings({ engineVolume: val });
    });

    this.el.querySelector('[data-p-action="resume"]')?.addEventListener('click', this.callbacks.onResume);
    this.el.querySelector('[data-p-action="restart"]')?.addEventListener('click', this.callbacks.onRestart);
    this.el.querySelector('[data-p-action="hangar"]')?.addEventListener('click', this.callbacks.onReturnHangar);
  }
}
