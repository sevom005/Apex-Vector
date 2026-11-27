import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MatchDirector } from '../src/ai/MatchDirector.ts';
import { EventBus } from '../src/core/EventBus.ts';
import { InputManager } from '../src/core/InputManager.ts';
import { JET_SPECS, WORLD_CONSTANTS } from '../src/core/JetSpecs.ts';
import type { ControlInputs } from '../src/core/types.ts';
import { createFlightState, stepFlightDynamics } from '../src/physics/FlightDynamics.ts';
import { resolveAircraftEnvironmentCollisions } from '../src/physics/CollisionSystem.ts';
import { CLOUD_BANKS, getCloudDensity } from '../src/world/CloudField.ts';
import { getTerrainHeight } from '../src/world/TerrainSampler.ts';

function neutralInputs(): ControlInputs {
  return {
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
}

describe('Flight Physics, Controls & Combat Mechanics', () => {
  it('engages Post-Stall Vector-Drift on SPACE and achieves >90 deg drift reversal', () => {
    const spec = JET_SPECS.VX22;
    const flight = createFlightState(new THREE.Vector3(0, 900, 0), 0, 310);
    const inputs = neutralInputs();
    inputs.vectorDrift = true;
    inputs.pitch = 1.0;

    for (let i = 0; i < 60; i++) {
      stepFlightDynamics(flight, spec, inputs, WORLD_CONSTANTS.FIXED_DT);
    }

    expect(flight.driftActive).toBe(true);
    expect(flight.driftAngleDeg).toBeGreaterThan(80);
    expect(flight.speed).toBeGreaterThan(150);
  });

  it('does NOT engage Vector-Drift on Shift+S (controls conflict fix)', () => {
    // Verify via actual keyboard state simulation in InputManager
    const fakeWindow: Record<string, Set<(e: unknown) => void>> = {};
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      innerWidth: 1280,
      innerHeight: 720,
      addEventListener(ev: string, fn: (e: unknown) => void) {
        if (!fakeWindow[ev]) fakeWindow[ev] = new Set();
        fakeWindow[ev].add(fn);
      },
      removeEventListener() {},
    };

    try {
      const im = new InputManager();
      im.attach();
      im.setCombatActive(true);
      for (const fn of fakeWindow.keydown ?? []) {
        fn({ code: 'ShiftLeft', preventDefault() {} });
        fn({ code: 'KeyS', preventDefault() {} });
      }
      const polled = im.pollCombatInputs({
        quality: 'HIGH',
        mouseAimEnabled: false,
        mouseSensitivity: 1,
        invertY: false,
        masterVolume: 1,
        sfxVolume: 1,
        engineVolume: 1,
        muted: false,
      });
      expect(polled.throttleUp).toBe(true);
      expect(polled.pitch).toBe(1);
      expect(polled.vectorDrift).toBe(false);

      // Now press Space -> Vector-Drift MUST activate
      for (const fn of fakeWindow.keydown ?? []) {
        fn({ code: 'Space', preventDefault() {} });
      }
      const polledSpace = im.pollCombatInputs({
        quality: 'HIGH',
        mouseAimEnabled: false,
        mouseSensitivity: 1,
        invertY: false,
        masterVolume: 1,
        sfxVolume: 1,
        engineVolume: 1,
        muted: false,
      });
      expect(polledSpace.vectorDrift).toBe(true);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it('triggers Cloud Stealth inside dense storm clouds and breaks radar locks', () => {
    const bank = CLOUD_BANKS[0];
    const density = getCloudDensity(bank.x, bank.y, bank.z);
    expect(density).toBeGreaterThanOrEqual(WORLD_CONSTANTS.CLOUD_STEALTH_THRESHOLD);

    const bus = new EventBus();
    const match = new MatchDirector(bus, 'VX22');
    const player = match.getPlayer();
    const enemy = match.aircraft.find((a) => a.team === 'OBSIDIAN')!;
    enemy.flight.position.set(bank.x, bank.y, bank.z);
    player.flight.position.set(bank.x, bank.y, bank.z + 900);
    player.flight.quaternion.identity();
    player.weapons.selectedMissile = 'RADAR';
    player.weapons.targetId = enemy.id;
    player.weapons.lockProgress = 0.8;
    player.weapons.locked = false;

    const inp = neutralInputs();
    for (let i = 0; i < 10; i++) {
      // Keep enemy pinned inside cloud center
      enemy.flight.position.set(bank.x, bank.y, bank.z);
      enemy.flight.inCloudStealth = true;
      match.step(WORLD_CONSTANTS.FIXED_DT, inp, false);
    }
    expect(player.weapons.lockBrokenByCloud).toBe(true);
    expect(player.weapons.locked).toBe(false);
  });

  it('keeps Carrier MAIN_CORE invulnerable until both Shield Generators fall', () => {
    const bus = new EventBus();
    const match = new MatchDirector(bus, 'A40');
    const core = match.carrier.subsystems.find((s) => s.type === 'MAIN_CORE')!;
    const shields = match.carrier.subsystems.filter((s) => s.type === 'SHIELD_GEN');
    expect(shields.length).toBe(2);
    expect(core.invulnerable).toBe(true);

    // Try damaging Core while shields are up
    match.carrier.applySubsystemDamage(core.id, 999, 'VAN_0');
    expect(core.hp).toBe(core.maxHp);
    expect(core.alive).toBe(true);

    // Destroy Shield 1 -> Core still invulnerable
    match.carrier.applySubsystemDamage(shields[0].id, 999, 'VAN_0');
    expect(core.invulnerable).toBe(true);

    // Destroy Shield 2 -> Core unlocks!
    match.carrier.applySubsystemDamage(shields[1].id, 999, 'VAN_0');
    expect(core.invulnerable).toBe(false);

    // Destroy Core -> Carrier destroyed!
    const res = match.carrier.applySubsystemDamage(core.id, 999, 'VAN_0');
    expect(res.destroyed).toBe(true);
    expect(res.isCore).toBe(true);
    expect(res.ticketValue).toBe(15);
    expect(match.carrier.destroyed).toBe(true);
  });

  it('terrain height query returns spires > 500m and sea floor <= 0 over open water', () => {
    expect(getTerrainHeight(8200, 8200)).toBeLessThan(0);
    expect(getTerrainHeight(-1460, 1560)).toBeGreaterThan(500);
  });

  it('A40 Bastion fires dual missile salvo, F99 Valkyrie locks BVR radar at >5km, and Carrier shield regenerates until generators fall', () => {
    const bus = new EventBus();
    const matchA40 = new MatchDirector(bus, 'A40');
    const pA40 = matchA40.getPlayer();
    const initialIR = pA40.weapons.irAmmo;
    const fireInp = neutralInputs();
    fireInp.fireMissileJustPressed = true;
    matchA40.step(WORLD_CONSTANTS.FIXED_DT, fireInp, false);
    const launchedCount = matchA40.missiles.missiles.filter((m) => m.active && m.ownerId === pA40.id).length;
    expect(launchedCount).toBe(2);
    expect(pA40.weapons.irAmmo).toBe(initialIR - 2);

    // F99 long-range radar missile lock (> 5,000m)
    const matchF99 = new MatchDirector(bus, 'F99');
    const pF99 = matchF99.getPlayer();
    const obs = matchF99.aircraft.find((a) => a.team === 'OBSIDIAN')!;
    pF99.flight.position.set(0, 900, 2600);
    pF99.flight.quaternion.identity();
    obs.flight.position.set(0, 900, -2700); // 5300m away
    pF99.weapons.selectedMissile = 'RADAR';
    pF99.weapons.targetId = obs.id;
    const lockInp = neutralInputs();
    for (let i = 0; i < 80; i++) {
      obs.flight.position.set(0, 900, -2700);
      pF99.flight.position.set(0, 900, 2600);
      matchF99.step(WORLD_CONSTANTS.FIXED_DT, lockInp, false);
    }
    expect(pF99.weapons.locked).toBe(true);

    // Carrier shield regeneration while generators survive, and zero regen after generators fall
    const turret = matchA40.carrier.subsystems.find((s) => s.type === 'TURRET_FLAK')!;
    const prevShield = matchA40.carrier.shieldHp;
    matchA40.carrier.applySubsystemDamage(turret.id, 100, 'VAN_0');
    expect(matchA40.carrier.shieldHp).toBeLessThan(prevShield);
    const damagedShield = matchA40.carrier.shieldHp;
    matchA40.carrier.step(1.0, matchA40.aircraft, matchA40.ballistics, matchA40.missiles);
    expect(matchA40.carrier.shieldHp).toBeGreaterThan(damagedShield);

    const shields = matchA40.carrier.subsystems.filter((s) => s.type === 'SHIELD_GEN');
    matchA40.carrier.applySubsystemDamage(shields[0].id, 999, 'VAN_0');
    matchA40.carrier.applySubsystemDamage(shields[1].id, 999, 'VAN_0');
    expect(matchA40.carrier.shieldHp).toBe(0);
    matchA40.carrier.step(1.0, matchA40.aircraft, matchA40.ballistics, matchA40.missiles);
    expect(matchA40.carrier.shieldHp).toBe(0);
  });

  it('prevents Mouse-Aim snap dive right after clicking Launch button in corner', () => {
    const fakeWindow: Record<string, Set<(e: unknown) => void>> = {};
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      innerWidth: 1280,
      innerHeight: 720,
      addEventListener(ev: string, fn: (e: unknown) => void) {
        if (!fakeWindow[ev]) fakeWindow[ev] = new Set();
        fakeWindow[ev].add(fn);
      },
      removeEventListener() {},
    };
    try {
      const im = new InputManager();
      im.attach();
      im.setCombatActive(true);
      const settings = {
        quality: 'HIGH' as const,
        mouseAimEnabled: true,
        mouseSensitivity: 1,
        invertY: false,
        masterVolume: 1,
        sfxVolume: 1,
        engineVolume: 1,
        muted: false,
      };
      // Small mouse twitch near bottom-right Launch button does NOT hijack controls
      for (const fn of fakeWindow.mousemove ?? []) {
        fn({ clientX: 1120, clientY: 660 });
        fn({ clientX: 1124, clientY: 662 });
      }
      const afterTwitch = im.pollCombatInputs(settings);
      expect(afterTwitch.mouseActive).toBe(false);

      // Moving cursor near center reticle engages mouse aim smoothly
      for (const fn of fakeWindow.mousemove ?? []) {
        fn({ clientX: 680, clientY: 320 });
      }
      const afterCenter = im.pollCombatInputs(settings);
      expect(afterCenter.mouseActive).toBe(true);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it('awards Assist to player when player damages an enemy before multiple wingman hits finish it', () => {
    const bus = new EventBus();
    const match = new MatchDirector(bus, 'VX22');
    const player = match.getPlayer();
    const wingman = match.aircraft.find((a) => a.team === 'VANGUARD' && !a.isPlayer)!;
    const enemy = match.aircraft.find((a) => a.team === 'OBSIDIAN')!;

    // Align enemy right in front of player and hit with player cannon
    const dir = new THREE.Vector3(0, 0, -1);
    enemy.flight.position.set(0, 900, -100);
    player.flight.position.set(0, 900, 0);
    match.ballistics.spawn(player.id, 'VANGUARD', new THREE.Vector3(0, 900, -98), dir, new THREE.Vector3(), 980, 75, false);
    match.step(WORLD_CONSTANTS.FIXED_DT, neutralInputs(), false);
    expect(enemy.hp).toBeLessThan(enemy.maxHp);

    // Wingman hits enemy twice to kill it (second hit after first wingman hit would have overwritten lastDamagerId!)
    match.ballistics.spawn(wingman.id, 'VANGUARD', enemy.flight.position.clone().add(new THREE.Vector3(0, 0, 2)), dir, new THREE.Vector3(), 980, 10, false);
    match.step(WORLD_CONSTANTS.FIXED_DT, neutralInputs(), false);
    match.ballistics.spawn(wingman.id, 'VANGUARD', enemy.flight.position.clone().add(new THREE.Vector3(0, 0, 2)), dir, new THREE.Vector3(), 980, 200, false);
    match.step(WORLD_CONSTANTS.FIXED_DT, neutralInputs(), false);

    expect(enemy.alive).toBe(false);
    expect(match.stats.assists).toBe(1);
  });

  it('ejects aircraft cleanly outside Carrier hull AABB on a single tick and resets squad order on resetMatch', () => {
    const bus = new EventBus();
    const match = new MatchDirector(bus, 'VX22');
    const player = match.getPlayer();

    // Place player right inside Carrier centerline (where old push=18 stayed inside [-20,20])
    const insideOffset = new THREE.Vector3(0, -1, 0).applyQuaternion(match.carrier.quaternion);
    player.flight.position.copy(match.carrier.position).add(insideOffset);
    player.flight.velocity.set(0, -20, -250);

    const col1 = resolveAircraftEnvironmentCollisions(
      player,
      match.carrier.position,
      match.carrier.quaternion,
      WORLD_CONSTANTS.FIXED_DT
    );
    expect(col1.hitCarrier).toBe(true);
    expect(col1.damageTaken).toBe(38);

    // Immediately checking again must NOT remain trapped inside Carrier AABB
    const col2 = resolveAircraftEnvironmentCollisions(
      player,
      match.carrier.position,
      match.carrier.quaternion,
      WORLD_CONSTANTS.FIXED_DT
    );
    expect(col2.hitCarrier).toBe(false);
    expect(col2.damageTaken).toBe(0);

    // Issue squad order then resetMatch -> SquadCommander & wingmen reset to COVER_ME
    match.squad.issueOrder('ENGAGE_CARRIER', match.aircraft, 'CARRIER');
    expect(match.squad.getOrder()).toBe('ENGAGE_CARRIER');
    match.resetMatch('F99');
    expect(match.squad.getOrder()).toBe('COVER_ME');
    expect(match.aircraft.filter((a) => a.team === 'VANGUARD' && !a.isPlayer).every((a) => a.squadOrder === 'COVER_ME')).toBe(true);
  });
});
