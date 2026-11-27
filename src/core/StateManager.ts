import type { EventBus } from './EventBus.ts';
import type { GamePhase, JetId } from './types.ts';

export class StateManager {
  private phase: GamePhase = 'HANGAR';
  private selectedJet: JetId = 'VX22';
  private readonly bus: EventBus;

  constructor(bus: EventBus) {
    this.bus = bus;
  }

  getPhase(): GamePhase {
    return this.phase;
  }

  getSelectedJet(): JetId {
    return this.selectedJet;
  }

  selectJet(jetId: JetId): void {
    if (this.selectedJet === jetId) return;
    this.selectedJet = jetId;
    this.bus.emit('jet:selected', { jetId });
  }

  setPhase(next: GamePhase): void {
    if (this.phase === next) return;
    const prev = this.phase;
    this.phase = next;
    this.bus.emit('phase:changed', { from: prev, to: next });
  }
}
