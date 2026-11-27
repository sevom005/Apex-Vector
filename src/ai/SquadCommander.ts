import type { EventBus } from '../core/EventBus.ts';
import type { AircraftEntity, SquadOrder } from '../core/types.ts';

export class SquadCommander {
  private currentOrder: SquadOrder = 'COVER_ME';
  private readonly bus: EventBus;

  constructor(bus: EventBus) {
    this.bus = bus;
  }

  getOrder(): SquadOrder {
    return this.currentOrder;
  }

  reset(): void {
    this.currentOrder = 'COVER_ME';
  }

  issueOrder(
    order: SquadOrder,
    allAircraft: readonly AircraftEntity[],
    playerTargetLabel: string | null
  ): void {
    this.currentOrder = order;
    for (let i = 0; i < allAircraft.length; i++) {
      const ac = allAircraft[i];
      if (!ac.isPlayer && ac.team === 'VANGUARD') {
        ac.squadOrder = order;
      }
    }
    this.bus.emit('squad:order', {
      order,
      targetCallsign: playerTargetLabel,
    });
  }
}
