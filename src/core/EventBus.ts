import type { AIState, CarrierSubsystemType, GamePhase, JetId, SquadOrder, Team } from './types.ts';

export interface GameEvents {
  'phase:changed': { from: GamePhase; to: GamePhase };
  'jet:selected': { jetId: JetId };
  'missile:fired': { ownerId: string; team: Team; isPlayer: boolean; type: 'IR' | 'RADAR' };
  'missile:locked': { entityId: string; targetId: string };
  'missile:incoming': { targetId: string; active: boolean };
  'cannon:fired': { ownerId: string; isPlayer: boolean };
  'flare:deployed': { ownerId: string; isPlayer: boolean };
  'hit:confirmed': { attackerId: string; targetId: string; damage: number; isPlayer: boolean };
  'entity:destroyed': {
    victimId: string;
    victimCallsign: string;
    victimTeam: Team;
    killerId: string | null;
    killerCallsign: string | null;
    isDriftKill: boolean;
  };
  'carrier:subsystem': {
    subsystemId: string;
    name: string;
    type: CarrierSubsystemType;
    killerId: string | null;
  };
  'carrier:destroyed': { killerId: string | null };
  'mach:crossed': { entityId: string; isPlayer: boolean; supersonic: boolean };
  'cloud:stealth': { entityId: string; active: boolean };
  'squad:order': { order: SquadOrder; targetCallsign: string | null };
  'ai:state': { entityId: string; from: AIState; to: AIState };
  'explosion': { x: number; y: number; z: number; scale: number; isPlayerNear: boolean };
  'stall:warning': { active: boolean };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<Listener<never>>>();

  on<K extends keyof GameEvents>(event: K, fn: Listener<GameEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<never>);
    return () => {
      set?.delete(fn as Listener<never>);
    };
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      (fn as Listener<GameEvents[K]>)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
