import * as THREE from 'three';
import type { MatchDirector } from '../ai/MatchDirector.ts';
import { spawnHitSparks, spawnProceduralExplosion } from '../combat/ExplosionSystem.ts';
import type { ParticleVFXSystem } from '../combat/ParticleVFX.ts';
import { createAirborneCarrierVisual, type CarrierVisualRig } from '../models/AirborneCarrierFactory.ts';
import {
  setHangarIdleArticulation,
  updateJetRigArticulation,
  type JetRig,
} from '../models/ArticulatedControlSurfaces.ts';
import { createCockpitInteriorRig, createHangarDeckShowcase } from '../models/JetPartBuilders.ts';
import { createProceduralJet } from '../models/ProceduralJetFactory.ts';
import type { CameraMode, JetId, KillFeedEntry, RadioCallout, SquadOrder } from './types.ts';

const _tipWorld = new THREE.Vector3();
const _segVec = new THREE.Vector3();
const _midPos = new THREE.Vector3();
const _expPos = new THREE.Vector3();
const _sparkVel = new THREE.Vector3();

export class BattleSceneSync {
  private readonly scene: THREE.Scene;
  private readonly vfx: ParticleVFXSystem;
  private readonly jetRigs = new Map<string, JetRig>();
  private readonly prevTips = new Map<string, { L: THREE.Vector3; R: THREE.Vector3; valid: boolean }>();
  private readonly carrierRig: CarrierVisualRig;
  private readonly hangarDeck: { group: THREE.Group; dispose: () => void };
  private readonly cockpitRig: { root: THREE.Group; dispose: () => void };
  private hangarRig: JetRig | null = null;
  private hangarJetId: JetId = 'VX22';

  readonly killFeed: KillFeedEntry[] = [];
  readonly radioFeed: RadioCallout[] = [];
  private feedCounter = 1;

  constructor(scene: THREE.Scene, match: MatchDirector, vfx: ParticleVFXSystem) {
    this.scene = scene;
    this.vfx = vfx;
    this.carrierRig = createAirborneCarrierVisual();
    this.scene.add(this.carrierRig.root);

    this.hangarDeck = createHangarDeckShowcase();
    this.hangarDeck.group.position.set(0, 760, 0);
    this.scene.add(this.hangarDeck.group);

    this.cockpitRig = createCockpitInteriorRig();
    this.cockpitRig.root.visible = false;
    this.scene.add(this.cockpitRig.root);

    this.subscribeEvents(match);
    this.rebuildCombatRigs(match);
  }

  private subscribeEvents(match: MatchDirector): void {
    match.bus.on('explosion', (e) => {
      spawnProceduralExplosion(this.vfx, _expPos.set(e.x, e.y, e.z), e.scale);
    });

    match.bus.on('hit:confirmed', (e) => {
      const targetAc = match.aircraft.find((a) => a.id === e.targetId);
      if (targetAc) {
        spawnHitSparks(this.vfx, targetAc.flight.position);
      }
    });

    match.bus.on('entity:destroyed', (e) => {
      const killer = e.killerCallsign ?? 'ENVIRONMENT';
      this.killFeed.unshift({
        id: this.feedCounter++,
        text: `${killer} ✕ ${e.victimCallsign}`,
        team: e.killerId?.startsWith('VAN') ? 'VANGUARD' : 'OBSIDIAN',
        isDriftKill: e.isDriftKill,
        age: 0,
      });
      if (this.killFeed.length > 5) this.killFeed.pop();
    });

    match.bus.on('carrier:subsystem', (e) => {
      this.pushRadio('AWACS', `${e.name} DESTROYED!`, 'VANGUARD');
    });

    match.bus.on('carrier:destroyed', () => {
      this.pushRadio('AWACS', 'OBSIDIAN BASTION CARRIER IS GOING DOWN!', 'VANGUARD');
    });

    match.bus.on('squad:order', (e) => {
      const lines: Record<SquadOrder, string> = {
        ATTACK_TARGET: `Copy! Engaging ${e.targetCallsign ?? 'designated bandit'}.`,
        COVER_ME: 'Copy Lead! Forming defensive wing cover.',
        ENGAGE_CARRIER: 'Roger! Strike package rolling in on Carrier!',
      };
      this.pushRadio('VANGUARD-2', lines[e.order], 'VANGUARD');
    });
  }

  pushRadio(sender: string, text: string, team: 'VANGUARD' | 'OBSIDIAN'): void {
    this.radioFeed.unshift({ id: this.feedCounter++, sender, text, team, age: 0 });
    if (this.radioFeed.length > 4) this.radioFeed.pop();
  }

  setHangarJet(jetId: JetId, visible: boolean): void {
    if (!this.hangarRig || this.hangarJetId !== jetId) {
      if (this.hangarRig) {
        this.scene.remove(this.hangarRig.root);
        this.hangarRig.dispose();
      }
      this.hangarRig = createProceduralJet(jetId, 'VANGUARD');
      this.hangarRig.root.position.set(0, 760, 0);
      this.scene.add(this.hangarRig.root);
      this.hangarJetId = jetId;
    }
    this.hangarRig.root.visible = visible;
    this.hangarDeck.group.visible = visible;
  }

  updateHangarVisual(time: number): void {
    if (this.hangarRig && this.hangarRig.root.visible) {
      setHangarIdleArticulation(this.hangarRig, time);
    }
  }

  setCombatVisibility(visible: boolean): void {
    for (const rig of this.jetRigs.values()) {
      rig.root.visible = visible;
    }
    this.carrierRig.root.visible = visible;
    if (!visible) {
      this.cockpitRig.root.visible = false;
    }
  }

  rebuildCombatRigs(match: MatchDirector): void {
    for (const rig of this.jetRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.jetRigs.clear();
    this.prevTips.clear();
    this.killFeed.length = 0;
    this.radioFeed.length = 0;

    for (const ac of match.aircraft) {
      const rig = createProceduralJet(ac.jetId, ac.team, ac.isPlayer);
      this.scene.add(rig.root);
      this.jetRigs.set(ac.id, rig);
      this.prevTips.set(ac.id, {
        L: new THREE.Vector3(),
        R: new THREE.Vector3(),
        valid: false,
      });
    }
    this.pushRadio('AWACS', 'Vanguard wings cleared hot. Carrier spotted North.', 'VANGUARD');
  }

  sync(match: MatchDirector, dt: number, time: number, cameraMode: CameraMode): void {
    // Decay feeds
    for (let i = this.killFeed.length - 1; i >= 0; i--) {
      this.killFeed[i].age += dt;
      if (this.killFeed[i].age > 7.5) this.killFeed.splice(i, 1);
    }
    for (let i = this.radioFeed.length - 1; i >= 0; i--) {
      this.radioFeed[i].age += dt;
      if (this.radioFeed[i].age > 8.5) this.radioFeed.splice(i, 1);
    }

    // Sync Carrier & Subsystems
    const carrier = match.carrier;
    this.carrierRig.root.visible = !carrier.destroyed;
    if (!carrier.destroyed) {
      this.carrierRig.root.position.copy(carrier.position);
      this.carrierRig.root.quaternion.copy(carrier.quaternion);
      this.carrierRig.radarDish.rotation.y = time * 1.5;
      this.carrierRig.shieldDome.visible = carrier.areShieldsActive();
      for (const ring of this.carrierRig.thrusterRings) {
        ring.rotation.z = time * 1.1;
      }
      for (const sub of carrier.subsystems) {
        const subObj = this.carrierRig.subsystemMeshes.get(sub.id);
        if (subObj) subObj.visible = sub.alive;
      }
    }

    // Sync Aircraft Rigs + Continuous Wingtip Vortex Ribbons & Vector-Drift Gimbal Sparks
    const player = match.getPlayer();
    this.cockpitRig.root.visible = player.alive && cameraMode === 'COCKPIT';
    if (this.cockpitRig.root.visible) {
      this.cockpitRig.root.position.copy(player.flight.position);
      this.cockpitRig.root.quaternion.copy(player.flight.quaternion);
    }

    for (let i = 0; i < match.aircraft.length; i++) {
      const ac = match.aircraft[i];
      const rig = this.jetRigs.get(ac.id);
      if (!rig) continue;

      const tipState = this.prevTips.get(ac.id);
      if (!ac.alive) {
        rig.root.visible = false;
        if (tipState) tipState.valid = false;
        continue;
      }

      // Hide player jet mesh in COCKPIT mode (cockpitRig provides non-clipping 3D frame + nose)
      rig.root.visible = !(ac.isPlayer && cameraMode === 'COCKPIT');
      rig.root.position.copy(ac.flight.position);
      rig.root.quaternion.copy(ac.flight.quaternion);
      updateJetRigArticulation(rig, ac.flight, time);

      // Continuous Wingtip Vortex Ribbons on high-G turns / Mach / Vector-Drift
      const emitTrail =
        rig.root.visible &&
        (ac.flight.gForce > 3.0 || ac.flight.driftActive || ac.flight.mach > 0.94);

      if (emitTrail && tipState) {
        rig.root.updateMatrixWorld();
        const tips: Array<[THREE.Object3D, THREE.Vector3]> = [
          [rig.wingtipLeft, tipState.L],
          [rig.wingtipRight, tipState.R],
        ];
        for (const [tipObj, prev] of tips) {
          tipObj.getWorldPosition(_tipWorld);
          if (tipState.valid) {
            _segVec.subVectors(_tipWorld, prev);
            const segLen = _segVec.length();
            if (segLen > 0.4 && segLen < 45) {
              _midPos.copy(prev).addScaledVector(_segVec, 0.5);
              _segVec.normalize();
              this.vfx.spawnParticle({
                pos: _midPos,
                vel: _segVec,
                color: ac.flight.driftActive ? '#52ffe0' : '#cde6ff',
                scaleStart: ac.flight.driftActive ? 0.34 : 0.24,
                scaleEnd: 0.04,
                maxAge: ac.flight.driftActive ? 0.42 : 0.26,
                isAdditive: true,
                drag: 0,
                stretchByVel: true,
                fixedStretchLen: segLen * 1.35,
              });
            }
          }
          prev.copy(_tipWorld);
        }
        tipState.valid = true;

        // Thruster-gimbal plasma sparks when Vector-Drift active
        if (ac.flight.driftActive && rig.nozzles.length > 0) {
          rig.nozzles[i % rig.nozzles.length].getWorldPosition(_midPos);
          _sparkVel
            .copy(ac.flight.velocity)
            .multiplyScalar(-0.2)
            .add(_tipWorld.set((Math.random() - 0.5) * 45, (Math.random() - 0.5) * 45, (Math.random() - 0.5) * 45));
          this.vfx.spawnParticle({
            pos: _midPos,
            vel: _sparkVel,
            color: '#3effb4',
            scaleStart: 0.42,
            scaleEnd: 0.05,
            maxAge: 0.22,
            isAdditive: true,
            drag: 1.5,
            stretchByVel: true,
          });
        }
      } else if (tipState) {
        tipState.valid = false;
      }
    }
  }

  dispose(): void {
    for (const rig of this.jetRigs.values()) rig.dispose();
    this.hangarRig?.dispose();
    this.hangarDeck.dispose();
    this.cockpitRig.dispose();
    this.carrierRig.dispose();
  }
}
