import { describe, expect, it } from 'vitest';
import { MatchDirector } from '../src/ai/MatchDirector.ts';
import { EventBus } from '../src/core/EventBus.ts';
import { WORLD_CONSTANTS } from '../src/core/JetSpecs.ts';
import type { ControlInputs } from '../src/core/types.ts';
import { getTerrainHeight } from '../src/world/TerrainSampler.ts';

const EMPTY_INPUTS: ControlInputs = {
  pitch: 0,
  yaw: 0,
  roll: 0,
  throttleUp: false,
  throttleDown: false,
  vectorDrift: false,
  fireCannon: false,
  fireMissileJustPressed: false,
  deployFlareJustPressed: false,
  cycleMissileJustPressed: false,
  cycleTargetJustPressed: false,
  cycleCameraJustPressed: false,
  squadOrderJustPressed: null,
  mouseAimX: 0,
  mouseAimY: 0,
  mouseActive: false,
};

describe('Phase 5 Deterministic 10,800-Tick 5v5 + Carrier Stress Simulation', () => {
  it('simulates 3 full minutes (10,800 ticks @ 60Hz) with 0 terrain crashes, 0 NaNs, 0 stuck AI, and < 6ms/tick', () => {
    const bus = new EventBus();
    let terrainCrashKills = 0;
    let combatKills = 0;
    let subsystemsDestroyed = 0;
    let missilesFired = 0;
    let flaresPopped = 0;
    let nanViolations = 0;
    let terrainViolations = 0;
    let speedViolations = 0;

    bus.on('entity:destroyed', (ev) => {
      if (ev.killerId) combatKills++;
      else terrainCrashKills++;
    });
    bus.on('carrier:subsystem', () => {
      subsystemsDestroyed++;
    });
    bus.on('missile:fired', () => {
      missilesFired++;
    });
    bus.on('flare:deployed', () => {
      flaresPopped++;
    });

    const match = new MatchDirector(bus, 'VX22');
    const prevPos = match.aircraft.map((a) => a.flight.position.clone());
    const distanceTraveled = new Float64Array(match.aircraft.length);
    const statesObserved = new Set<string>();

    const TICKS = 10800; // 180 seconds @ 60Hz
    const t0 = performance.now();

    for (let tick = 0; tick < TICKS; tick++) {
      if (tick === 600) match.squad.issueOrder('ATTACK_TARGET', match.aircraft, 'OBSIDIAN-1');
      if (tick === 2400) match.squad.issueOrder('ENGAGE_CARRIER', match.aircraft, 'CARRIER');
      if (tick === 5400) match.squad.issueOrder('COVER_ME', match.aircraft, null);

      match.step(WORLD_CONSTANTS.FIXED_DT, EMPTY_INPUTS, true);

      for (let i = 0; i < match.aircraft.length; i++) {
        const ac = match.aircraft[i];
        const p = ac.flight.position;
        const v = ac.flight.velocity;
        const q = ac.flight.quaternion;

        if (
          !Number.isFinite(p.x) ||
          !Number.isFinite(p.y) ||
          !Number.isFinite(p.z) ||
          !Number.isFinite(v.x) ||
          !Number.isFinite(q.w)
        ) {
          nanViolations++;
        }

        if (ac.alive) {
          statesObserved.add(ac.aiState);
          const groundH = Math.max(0, getTerrainHeight(p.x, p.z));
          if (p.y <= groundH + 5.0) {
            terrainViolations++;
          }
          if (ac.flight.speed <= 35 || ac.flight.speed >= 680) {
            speedViolations++;
          }

          const stepDist = p.distanceTo(prevPos[i]);
          if (stepDist < 40) {
            distanceTraveled[i] += stepDist;
          }
          prevPos[i].copy(p);
        } else {
          prevPos[i].copy(p);
        }
      }
    }

    const totalMs = performance.now() - t0;
    const avgTickMs = totalMs / TICKS;

    console.log(
      `[Stress 10,800 ticks] total=${totalMs.toFixed(1)}ms, avgTick=${avgTickMs.toFixed(4)}ms, ` +
        `combatKills=${combatKills}, subsDestroyed=${subsystemsDestroyed}, terrainCrashes=${terrainCrashKills}, missiles=${missilesFired}, ` +
        `flares=${flaresPopped}, tickets=VAN:${match.stats.vanguardTickets}/OBS:${match.stats.obsidianTickets}`
    );

    expect(nanViolations).toBe(0);
    expect(terrainViolations).toBe(0);
    expect(speedViolations).toBe(0);
    expect(terrainCrashKills).toBe(0);
    expect(avgTickMs).toBeLessThan(6.0);
    expect(missilesFired).toBeGreaterThan(5);
    expect(combatKills).toBeGreaterThan(0);
    expect(subsystemsDestroyed).toBeGreaterThan(0);

    for (let i = 0; i < distanceTraveled.length; i++) {
      expect(distanceTraveled[i]).toBeGreaterThan(15000);
    }
    expect(statesObserved.size).toBeGreaterThanOrEqual(2);
  }, 60000);
});
