import * as THREE from 'three';
import { BallisticsPool, type BulletHitEvent } from '../combat/Ballistics.ts';
import { CountermeasuresPool } from '../combat/Countermeasures.ts';
import { HomingMissilePool, type MissileHitEvent } from '../combat/HomingMissileAI.ts';
import { createWeaponState, stepAircraftWeapons } from '../combat/WeaponSystem.ts';
import type { EventBus } from '../core/EventBus.ts';
import { JET_SPECS } from '../core/JetSpecs.ts';
import type { AircraftEntity, ControlInputs, JetId, MatchStats, Team } from '../core/types.ts';
import { resolveAircraftEnvironmentCollisions } from '../physics/CollisionSystem.ts';
import { createFlightState, stepFlightDynamics } from '../physics/FlightDynamics.ts';
import { CarrierAI } from './CarrierAI.ts';
import { PilotBrainController } from './PilotBrainFSM.ts';
import { SquadCommander } from './SquadCommander.ts';

const VANGUARD_CALLSIGNS = ['APEX-1', 'VANGUARD-2', 'VANGUARD-3', 'VANGUARD-4', 'VANGUARD-5'];
const OBSIDIAN_CALLSIGNS = ['OBSIDIAN-1', 'OBSIDIAN-2', 'OBSIDIAN-3', 'OBSIDIAN-4', 'OBSIDIAN-5'];
const AI_JETS: JetId[] = ['VX22', 'F99', 'A40'];

export class MatchDirector {
  readonly bus: EventBus;
  readonly aircraft: AircraftEntity[] = [];
  readonly carrier: CarrierAI;
  readonly ballistics = new BallisticsPool();
  readonly missiles = new HomingMissilePool();
  readonly flares = new CountermeasuresPool();
  readonly squad: SquadCommander;
  private readonly brain = new PilotBrainController();
  private readonly bulletHits: BulletHitEvent[] = [];
  private readonly missileHits: MissileHitEvent[] = [];
  private readonly damageHistory = new Map<string, Map<string, number>>();
  private readonly killStreaks = new Map<string, number>();

  stats: MatchStats;
  simTime = 0;

  constructor(bus: EventBus, playerJetId: JetId = 'VX22') {
    this.bus = bus;
    this.carrier = new CarrierAI(bus);
    this.squad = new SquadCommander(bus);
    this.stats = this.createEmptyStats();
    this.resetMatch(playerJetId);
  }

  private createEmptyStats(): MatchStats {
    return {
      vanguardTickets: 50,
      obsidianTickets: 50,
      maxTickets: 50,
      matchTimeSeconds: 0,
      kills: 0,
      assists: 0,
      deaths: 0,
      driftKills: 0,
      carrierDamage: 0,
      shotsFired: 0,
      shotsHit: 0,
      winner: null,
    };
  }

  resetMatch(playerJetId: JetId): void {
    this.aircraft.length = 0;
    this.damageHistory.clear();
    this.killStreaks.clear();
    this.ballistics.clear();
    this.missiles.clear();
    this.flares.clear();
    this.carrier.reset();
    this.squad.reset();
    this.brain.reset();
    this.stats = this.createEmptyStats();
    this.simTime = 0;

    // 5 Vanguard (Player + 4 Wingmen) spawning South facing North
    for (let i = 0; i < 5; i++) {
      const isPlayer = i === 0;
      const jetId = isPlayer ? playerJetId : AI_JETS[(i + 1) % AI_JETS.length];
      const spec = JET_SPECS[jetId];
      const pos = new THREE.Vector3((i - 2) * 190, 740 + (i % 2) * 80, 3200 + Math.abs(i - 2) * 120);
      this.aircraft.push({
        id: `VAN_${i}`,
        callsign: VANGUARD_CALLSIGNS[i],
        team: 'VANGUARD',
        isPlayer,
        jetId,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        alive: true,
        respawnTimer: 0,
        flight: createFlightState(pos, 0, spec.cruiseSpeed * 0.85),
        weapons: createWeaponState(spec),
        aiState: 'PATROL',
        aiTargetId: null,
        squadOrder: 'COVER_ME',
        lastDamagerId: null,
        lastDamagedTime: -10,
        kills: 0,
        assists: 0,
        deaths: 0,
        driftKills: 0,
        incomingMissileWarning: false,
        hitFlashTimer: 0,
      });
    }

    // 5 Obsidian Aces spawning North near Carrier facing South
    for (let i = 0; i < 5; i++) {
      const jetId = AI_JETS[(i + 1) % AI_JETS.length];
      const spec = JET_SPECS[jetId];
      const pos = new THREE.Vector3((i - 2) * 210, 820 + (i % 2) * 90, -2650 - Math.abs(i - 2) * 140);
      this.aircraft.push({
        id: `OBS_${i}`,
        callsign: OBSIDIAN_CALLSIGNS[i],
        team: 'OBSIDIAN',
        isPlayer: false,
        jetId,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        alive: true,
        respawnTimer: 0,
        flight: createFlightState(pos, Math.PI, spec.cruiseSpeed * 0.85),
        weapons: createWeaponState(spec),
        aiState: 'PATROL',
        aiTargetId: null,
        squadOrder: 'ENGAGE_CARRIER',
        lastDamagerId: null,
        lastDamagedTime: -10,
        kills: 0,
        assists: 0,
        deaths: 0,
        driftKills: 0,
        incomingMissileWarning: false,
        hitFlashTimer: 0,
      });
    }
  }

  getPlayer(): AircraftEntity {
    return this.aircraft[0];
  }

  step(dt: number, playerInputs: ControlInputs, autopilotPlayer = false): void {
    this.simTime += dt;
    if (this.stats.winner === null) {
      this.stats.matchTimeSeconds += dt;
    }

    const player = this.getPlayer();

    // Handle squad orders from player
    if (playerInputs.squadOrderJustPressed) {
      const tgt = this.findEntityOrSubsystemLabel(player.weapons.targetId);
      this.squad.issueOrder(playerInputs.squadOrderJustPressed, this.aircraft, tgt);
    }

    // 1. Step Carrier AI & Subsystems
    this.carrier.step(dt, this.aircraft, this.ballistics, this.missiles);
    const carrierPos = this.carrier.destroyed ? null : this.carrier.position;
    const carrierQuat = this.carrier.destroyed ? null : this.carrier.quaternion;
    const radarAlive = this.carrier.isRadarAlive();

    // 2. Step Aircraft Flight, Collisions & Weapons
    for (let i = 0; i < this.aircraft.length; i++) {
      const ac = this.aircraft[i];
      const spec = JET_SPECS[ac.jetId];

      if (!ac.alive) {
        ac.respawnTimer -= dt;
        if (ac.respawnTimer <= 0 && this.stats.winner === null) {
          this.respawnAircraft(ac, i);
        }
        continue;
      }

      ac.hitFlashTimer = Math.max(0, ac.hitFlashTimer - dt);

      const inputs =
        ac.isPlayer && !autopilotPlayer
          ? playerInputs
          : this.brain.computeInputs(
              ac,
              spec,
              dt,
              this.aircraft,
              this.carrier.subsystems,
              carrierPos,
              player,
              this.simTime
            );

      const wasStealth = ac.flight.inCloudStealth;
      const wasStall = ac.flight.stallWarning;

      stepFlightDynamics(ac.flight, spec, inputs, dt);

      if (ac.isPlayer) {
        if (ac.flight.inCloudStealth !== wasStealth) {
          this.bus.emit('cloud:stealth', { entityId: ac.id, active: ac.flight.inCloudStealth });
        }
        if (ac.flight.stallWarning !== wasStall) {
          this.bus.emit('stall:warning', { active: ac.flight.stallWarning });
        }
      }
      if (ac.flight.machCrossedThisTick) {
        this.bus.emit('mach:crossed', {
          entityId: ac.id,
          isPlayer: ac.isPlayer,
          supersonic: true,
        });
      }

      const col = resolveAircraftEnvironmentCollisions(ac, carrierPos, carrierQuat, dt);
      if (col.damageTaken > 0) {
        this.applyDamageToAircraft(ac, col.damageTaken, null, false, ac.flight.position);
      }
      if (!ac.alive) continue;

      stepAircraftWeapons(
        ac,
        spec,
        inputs,
        dt,
        this.aircraft,
        this.carrier.subsystems,
        radarAlive,
        this.ballistics,
        this.missiles,
        this.flares,
        this.bus,
        ac.isPlayer ? () => { this.stats.shotsFired++; } : undefined
      );
    }

    // 3. Step Projectiles, Homing Missiles & Countermeasures
    this.flares.step(dt);
    this.ballistics.step(dt, this.aircraft, this.carrier.subsystems, this.bulletHits);
    this.missiles.step(dt, this.aircraft, this.carrier.subsystems, this.flares.flares, this.missileHits);

    // 4. Resolve Hit Events
    this.processHits(this.bulletHits, true);
    this.processHits(this.missileHits, false);

    // 5. Check Match End Condition
    if (this.stats.winner === null) {
      if (this.stats.obsidianTickets <= 0) {
        this.stats.obsidianTickets = 0;
        this.stats.winner = 'VANGUARD';
      } else if (this.stats.vanguardTickets <= 0) {
        this.stats.vanguardTickets = 0;
        this.stats.winner = 'OBSIDIAN';
      }
    }
  }

  private processHits(hits: readonly (BulletHitEvent | MissileHitEvent)[], isBullet: boolean): void {
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      const attacker = this.aircraft.find((a) => a.id === h.ownerId) ?? null;
      if (attacker?.isPlayer && isBullet) {
        this.stats.shotsHit++;
      }

      if (h.isSubsystem) {
        if (h.damage > 0) {
          if (attacker?.isPlayer) this.stats.carrierDamage += Math.round(h.damage);
          const res = this.carrier.applySubsystemDamage(h.targetId, h.damage, h.ownerId);
          this.bus.emit('hit:confirmed', {
            attackerId: h.ownerId,
            targetId: h.targetId,
            damage: h.damage,
            isPlayer: Boolean(attacker?.isPlayer),
          });
          if (res.destroyed) {
            this.stats.obsidianTickets = Math.max(0, this.stats.obsidianTickets - res.ticketValue);
            this.bus.emit('explosion', {
              x: h.hitPos.x,
              y: h.hitPos.y,
              z: h.hitPos.z,
              scale: res.isCore ? 4.5 : 2.1,
              isPlayerNear: this.isNearPlayer(h.hitPos, 1800),
            });
          }
        }
      } else {
        const victim = this.aircraft.find((a) => a.id === h.targetId);
        if (victim && victim.alive) {
          this.applyDamageToAircraft(victim, h.damage, h.ownerId, h.isDriftShot, h.hitPos);
        }
      }
    }
  }

  private applyDamageToAircraft(
    victim: AircraftEntity,
    damage: number,
    attackerId: string | null,
    isDriftShot: boolean,
    hitPos: THREE.Vector3
  ): void {
    victim.hp = Math.max(0, victim.hp - damage);
    victim.hitFlashTimer = 0.16;
    const attacker = attackerId ? this.aircraft.find((a) => a.id === attackerId) ?? null : null;

    if (attacker && attacker.id !== victim.id) {
      let contrib = this.damageHistory.get(victim.id);
      if (!contrib) {
        contrib = new Map();
        this.damageHistory.set(victim.id, contrib);
      }
      contrib.set(attacker.id, this.simTime);
      victim.lastDamagerId = attacker.id;
      victim.lastDamagedTime = this.simTime;
      this.bus.emit('hit:confirmed', {
        attackerId: attacker.id,
        targetId: victim.id,
        damage,
        isPlayer: attacker.isPlayer,
      });
    }

    if (victim.hp <= 0 && victim.alive) {
      victim.alive = false;
      victim.deaths++;
      victim.respawnTimer = victim.isPlayer ? 4.0 : 6.0;
      this.killStreaks.set(victim.id, 0);

      // Award Assist to recent damage contributors other than the final killer
      const contrib = this.damageHistory.get(victim.id);
      if (contrib) {
        for (const [cid, ts] of contrib.entries()) {
          if (cid === attacker?.id || this.simTime - ts > 12.0) continue;
          const assister = this.aircraft.find((a) => a.id === cid);
          if (assister && assister.team !== victim.team) {
            assister.assists++;
            if (assister.isPlayer) this.stats.assists++;
          }
        }
        contrib.clear();
      }

      if (victim.isPlayer) this.stats.deaths++;
      let aceBonusTicket = 0;
      if (attacker && attacker.id !== victim.id) {
        attacker.kills++;
        const streak = (this.killStreaks.get(attacker.id) ?? 0) + 1;
        this.killStreaks.set(attacker.id, streak);
        if (streak >= 3 && streak % 3 === 0) aceBonusTicket = 1;
        if (isDriftShot) attacker.driftKills++;
        if (attacker.isPlayer) {
          this.stats.kills++;
          if (isDriftShot) this.stats.driftKills++;
        }
      }

      const ticketLoss = 2 + aceBonusTicket;
      if (victim.team === 'OBSIDIAN') {
        this.stats.obsidianTickets = Math.max(0, this.stats.obsidianTickets - ticketLoss);
      } else {
        this.stats.vanguardTickets = Math.max(0, this.stats.vanguardTickets - ticketLoss);
      }

      const isCarrierKiller = Boolean(attackerId && attackerId.startsWith('CARRIER_'));
      this.bus.emit('entity:destroyed', {
        victimId: victim.id,
        victimCallsign: victim.callsign,
        victimTeam: victim.team,
        killerId: attacker?.id ?? (isCarrierKiller ? attackerId : null),
        killerCallsign: attacker?.callsign ?? (isCarrierKiller ? 'OBSIDIAN BASTION' : null),
        isDriftKill: isDriftShot,
      });
      this.bus.emit('explosion', {
        x: hitPos.x,
        y: hitPos.y,
        z: hitPos.z,
        scale: 1.8,
        isPlayerNear: this.isNearPlayer(hitPos, 1600),
      });
    }
  }

  private respawnAircraft(ac: AircraftEntity, slotIdx: number): void {
    const spec = JET_SPECS[ac.jetId];
    const isVan = ac.team === 'VANGUARD';
    const lane = (slotIdx % 5) - 2;
    const pos = new THREE.Vector3(
      lane * 280,
      860 + (slotIdx % 3) * 90,
      isVan ? 3400 : -3400
    );
    ac.flight = createFlightState(pos, isVan ? 0 : Math.PI, spec.cruiseSpeed * 0.9);
    ac.weapons = createWeaponState(spec);
    ac.hp = ac.maxHp;
    ac.alive = true;
    ac.lastDamagerId = null;
    ac.incomingMissileWarning = false;
  }

  private isNearPlayer(pos: THREE.Vector3, radius: number): boolean {
    const p = this.getPlayer();
    return p.flight.position.distanceToSquared(pos) <= radius * radius;
  }

  private findEntityOrSubsystemLabel(id: string | null): string | null {
    if (!id) return null;
    const ac = this.aircraft.find((a) => a.id === id);
    if (ac) return ac.callsign;
    const sub = this.carrier.subsystems.find((s) => s.id === id);
    return sub ? sub.name : null;
  }

  getTeamCounts(): Record<Team, number> {
    let v = 0;
    let o = 0;
    for (const a of this.aircraft) {
      if (!a.alive) continue;
      if (a.team === 'VANGUARD') v++;
      else o++;
    }
    return { VANGUARD: v, OBSIDIAN: o };
  }
}
