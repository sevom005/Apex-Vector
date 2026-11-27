import * as THREE from 'three';
import { MatchDirector } from './ai/MatchDirector.ts';
import { ProceduralAudioEngine } from './audio/ProceduralAudioEngine.ts';
import { ParticleVFXSystem } from './combat/ParticleVFX.ts';
import { PostProcessingPipeline } from './combat/PostProcessing.ts';
import { BattleSceneSync } from './core/BattleSceneSync.ts';
import { EventBus } from './core/EventBus.ts';
import { GameLoop } from './core/GameLoop.ts';
import { InputManager } from './core/InputManager.ts';
import { SettingsManager } from './core/SettingsManager.ts';
import { StateManager } from './core/StateManager.ts';
import type { ControlInputs, JetId, UserSettings } from './core/types.ts';
import { WebGLTelemetry } from './core/WebGLTelemetry.ts';
import { CameraRig } from './physics/CameraRig.ts';
import { DiegeticFighterHUD } from './ui/DiegeticFighterHUD.ts';
import { HangarMenu } from './ui/HangarMenu.ts';
import { PauseModal } from './ui/PauseModal.ts';
import { PostMatchScreen } from './ui/PostMatchScreen.ts';
import { CLOUD_BANKS } from './world/CloudField.ts';
import { WorldManager } from './world/WorldManager.ts';

const webglCanvas = document.getElementById('webgl-canvas') as HTMLCanvasElement;
const hudCanvas = document.getElementById('hud-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLDivElement;

const renderer = new THREE.WebGLRenderer({
  canvas: webglCanvas,
  antialias: true,
  powerPreference: 'high-performance',
  logarithmicDepthBuffer: true,
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const settingsMgr = new SettingsManager();
const bus = new EventBus();
const stateMgr = new StateManager(bus);
const inputMgr = new InputManager();
inputMgr.attach();

const telemetry = new WebGLTelemetry(renderer);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.25, 32000);

const world = new WorldManager(scene, renderer, settingsMgr.getQualityConfig());
const postFx = new PostProcessingPipeline(renderer, scene, camera, settingsMgr.getQualityConfig());
const vfx = new ParticleVFXSystem(scene, settingsMgr.getQualityConfig().maxParticles);

const match = new MatchDirector(bus, stateMgr.getSelectedJet());
const sceneSync = new BattleSceneSync(scene, match, vfx);
const cameraRig = new CameraRig(camera);
const audio = new ProceduralAudioEngine(bus, settingsMgr.get());
const hud = new DiegeticFighterHUD(hudCanvas);

const hangarCenter = new THREE.Vector3(0, 760, 0);
let simTime = 0;
let lastInputs: ControlInputs = inputMgr.pollCombatInputs(settingsMgr.get());

// Listen for combat camera shake triggers
bus.on('explosion', (e) => {
  if (e.isPlayerNear && stateMgr.getPhase() === 'COMBAT') {
    cameraRig.addShake(Math.min(0.85, e.scale * 0.25));
  }
});
bus.on('hit:confirmed', (e) => {
  if (e.targetId === 'VAN_0' && stateMgr.getPhase() === 'COMBAT') {
    cameraRig.addShake(0.32);
  }
});
bus.on('mach:crossed', (e) => {
  if (e.isPlayer && stateMgr.getPhase() === 'COMBAT') {
    cameraRig.addShake(0.28);
  }
});

function handleUpdateSettings(patch: Partial<UserSettings>): void {
  settingsMgr.update(patch);
  const s = settingsMgr.get();
  audio.applySettings(s);
  if (patch.quality !== undefined) {
    const q = settingsMgr.getQualityConfig();
    renderer.shadowMap.enabled = q.shadowsEnabled;
    world.applyQuality(q);
    vfx.setBudget(q.maxParticles);
    postFx.applyQuality(q);
    handleResize();
  }
}

function enterHangar(): void {
  stateMgr.setPhase('HANGAR');
  inputMgr.setCombatActive(false);
  inputMgr.clearAll();
  vfx.clear();
  hud.clear();
  sceneSync.setCombatVisibility(false);
  sceneSync.setHangarJet(stateMgr.getSelectedJet(), true);
  hangarMenu.sync(stateMgr.getSelectedJet(), settingsMgr.get(), hangarCallbacks);
  hangarMenu.setVisible(true);
  pauseModal.setVisible(false);
  postMatch.hide();
}

function startSortie(): void {
  match.resetMatch(stateMgr.getSelectedJet());
  sceneSync.rebuildCombatRigs(match);
  sceneSync.setHangarJet(stateMgr.getSelectedJet(), false);
  sceneSync.setCombatVisibility(true);
  vfx.clear();
  cameraRig.setMode('CHASE');
  cameraRig.snapTo(match.getPlayer().flight);
  hangarMenu.setVisible(false);
  pauseModal.setVisible(false);
  postMatch.hide();
  (document.activeElement as HTMLElement | null)?.blur?.();
  inputMgr.clearAll();
  inputMgr.setCombatActive(true);
  stateMgr.setPhase('COMBAT');
}

function togglePause(): void {
  const phase = stateMgr.getPhase();
  if (phase === 'COMBAT') {
    stateMgr.setPhase('PAUSED');
    inputMgr.setCombatActive(false);
    inputMgr.clearAll();
    pauseModal.setVisible(true, settingsMgr.get());
  } else if (phase === 'PAUSED') {
    stateMgr.setPhase('COMBAT');
    pauseModal.setVisible(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
    inputMgr.clearAll();
    inputMgr.setCombatActive(true);
  }
}

const hangarCallbacks = {
  onSelectJet: (jetId: JetId) => {
    stateMgr.selectJet(jetId);
    sceneSync.setHangarJet(jetId, true);
  },
  onUpdateSettings: handleUpdateSettings,
  onLaunch: startSortie,
};

const hangarMenu = new HangarMenu(
  uiRoot,
  stateMgr.getSelectedJet(),
  settingsMgr.get(),
  hangarCallbacks
);

const pauseModal = new PauseModal(uiRoot, settingsMgr.get(), {
  onResume: () => togglePause(),
  onRestart: startSortie,
  onReturnHangar: enterHangar,
  onUpdateSettings: handleUpdateSettings,
});

const postMatch = new PostMatchScreen(uiRoot, {
  onFlyAgain: startSortie,
  onChangeJet: enterHangar,
});

function handleResize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const q = settingsMgr.getQualityConfig();
  const dpr = Math.min(window.devicePixelRatio || 1, q.maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  postFx.resize(w, h, dpr);
  hud.resize(w, h);
}
window.addEventListener('resize', handleResize);
handleResize();
enterHangar();

const loop = new GameLoop({
  onFixedStep: (dt) => {
    if (inputMgr.consumeEscapePressed()) {
      const p = stateMgr.getPhase();
      if (p === 'COMBAT' || p === 'PAUSED') {
        togglePause();
      }
    }

    const phase = stateMgr.getPhase();
    if (phase !== 'COMBAT') {
      simTime += dt;
      return;
    }

    simTime += dt;
    const inputs = inputMgr.pollCombatInputs(settingsMgr.get());
    lastInputs = inputs;
    if (inputs.cycleCameraJustPressed) {
      cameraRig.cycleMode();
    }

    const player = match.getPlayer();
    const aliveBefore = player.alive;
    match.step(dt, inputs, false);
    if (!aliveBefore && player.alive) {
      cameraRig.snapTo(player.flight);
    }

    if (match.stats.winner !== null) {
      stateMgr.setPhase('DEBRIEF');
      inputMgr.setCombatActive(false);
      hud.clear();
      postMatch.show(match.stats);
    }
  },
  onRender: (frameDt) => {
    const phase = stateMgr.getPhase();
    const player = match.getPlayer();

    if (phase === 'HANGAR') {
      sceneSync.updateHangarVisual(simTime);
      cameraRig.updateHangarOrbit(hangarCenter, frameDt, 18.5);
      audio.update(frameDt, false, null);
    } else if (phase === 'COMBAT') {
      sceneSync.sync(match, frameDt, simTime, cameraRig.getMode());
      vfx.stepAndSync(frameDt, match.ballistics.bullets, match.missiles.missiles, match.flares.flares);
      cameraRig.updateCombat(player.flight, frameDt);
      audio.update(frameDt, true, player);

      hud.render({
        player,
        aircraft: match.aircraft,
        subsystems: match.carrier.subsystems,
        missiles: match.missiles.missiles,
        carrierPos: match.carrier.destroyed ? null : match.carrier.position,
        carrierDestroyed: match.carrier.destroyed,
        carrierShieldRatio: match.carrier.areShieldsActive()
          ? match.carrier.shieldHp / match.carrier.maxShieldHp
          : 0,
        stats: match.stats,
        camera,
        cameraMode: cameraRig.getMode(),
        inputs: lastInputs,
        squadOrder: match.squad.getOrder(),
        killFeed: sceneSync.killFeed,
        radioFeed: sceneSync.radioFeed,
        time: simTime,
      });
    } else if (phase === 'DEBRIEF') {
      cameraRig.updateDebriefOrbit(frameDt);
      audio.update(frameDt, false, null);
    } else {
      audio.update(frameDt, false, null);
    }

    world.update(simTime, camera.position);
    postFx.render();

    const activeMsl = match.missiles.missiles.reduce((acc, m) => acc + (m.active ? 1 : 0), 0);
    telemetry.setCombatCounts(activeMsl, vfx.getActiveCount());
    telemetry.snapshot(loop.getStats(), postFx.lastSceneDrawCalls, postFx.lastSceneTriangles);
  },
});

if (typeof window !== 'undefined' && window.location.search.includes('debug=1')) {
  const dbgWin = window as unknown as {
    __APEX_DEBUG_END__?: (winner: 'VANGUARD' | 'OBSIDIAN') => void;
    __APEX_DEBUG_AUDIO__?: () => ReturnType<ProceduralAudioEngine['getStatus']>;
    __APEX_DEBUG_SCENARIO__?: (mode: 'carrier' | 'carrier_low' | 'cloud_stealth' | 'explosion') => void;
  };
  dbgWin.__APEX_DEBUG_END__ = (winner) => {
    match.stats.winner = winner;
    if (winner === 'VANGUARD') match.stats.obsidianTickets = 0;
    else match.stats.vanguardTickets = 0;
    stateMgr.setPhase('DEBRIEF');
    inputMgr.setCombatActive(false);
    hud.clear();
    postMatch.show(match.stats);
  };
  dbgWin.__APEX_DEBUG_AUDIO__ = () => audio.getStatus();
  dbgWin.__APEX_DEBUG_SCENARIO__ = (mode) => {
    const p = match.getPlayer();
    p.alive = true;
    p.hp = p.maxHp;
    p.respawnTimer = 0;
    p.incomingMissileWarning = false;
    for (const m of match.missiles.missiles) {
      if (m.targetId === p.id) m.active = false;
    }
    for (const b of match.ballistics.bullets) {
      if (b.team !== p.team) b.active = false;
    }
    const neutral = inputMgr.pollCombatInputs(settingsMgr.get());
    if (mode === 'carrier' || mode === 'carrier_low') {
      const localOff = mode === 'carrier' ? new THREE.Vector3(215, 42, -235) : new THREE.Vector3(205, -42, -220);
      localOff.applyQuaternion(match.carrier.quaternion).add(match.carrier.position);
      const aimTarget = mode === 'carrier' ? new THREE.Vector3(-45, 8, -20) : new THREE.Vector3(-55, -18, 10);
      aimTarget.applyQuaternion(match.carrier.quaternion).add(match.carrier.position);
      p.flight.position.copy(localOff);
      const lookMat = new THREE.Matrix4().lookAt(p.flight.position, aimTarget, new THREE.Vector3(0, 1, 0));
      p.flight.quaternion.setFromRotationMatrix(lookMat);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(p.flight.quaternion);
      p.flight.velocity.copy(fwd).multiplyScalar(250);
      p.flight.speed = 250;
      p.flight.angularVel.set(0, 0, 0);
      p.weapons.targetId = 'CARRIER_RADAR';
      cameraRig.setMode('CHASE');
      cameraRig.snapTo(p.flight);
    } else if (mode === 'cloud_stealth') {
      const bank = CLOUD_BANKS[0];
      p.flight.position.set(bank.x, bank.y, bank.z);
      p.flight.quaternion.identity();
      p.flight.velocity.set(0, 0, -290);
      p.flight.speed = 290;
      p.flight.angularVel.set(0, 0, 0);
      match.step(1 / 60, neutral, false);
      cameraRig.setMode('CHASE');
      cameraRig.snapTo(p.flight);
    } else if (mode === 'explosion') {
      vfx.clear();
      p.flight.position.set(0, 1150, 1400);
      p.flight.quaternion.identity();
      p.flight.velocity.set(0, 0, -300);
      p.flight.speed = 300;
      p.flight.angularVel.set(0, 0, 0);
      const victim = match.aircraft.find((a) => a.team === 'OBSIDIAN');
      if (victim) {
        victim.alive = true;
        victim.hp = 50;
        victim.flight.position.set(0, 1150, 1250);
        victim.flight.velocity.set(0, 0, -10);
        match.ballistics.spawn(
          p.id,
          'VANGUARD',
          new THREE.Vector3(0, 1150, 1254),
          new THREE.Vector3(0, 0, -1),
          new THREE.Vector3(),
          980,
          999,
          false
        );
        match.step(1 / 60, neutral, false);
        match.step(1 / 60, neutral, false);
        for (let k = 0; k < 4; k++) {
          vfx.stepAndSync(0.02, match.ballistics.bullets, match.missiles.missiles, match.flares.flares);
        }
      }
      cameraRig.setMode('CHASE');
      cameraRig.snapTo(p.flight);
    }
  };
}

loop.start();
