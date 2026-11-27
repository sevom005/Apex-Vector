import type * as THREE from 'three';

export type JetId = 'VX22' | 'F99' | 'A40';
export type Team = 'VANGUARD' | 'OBSIDIAN';
export type GamePhase = 'HANGAR' | 'INTRO' | 'COMBAT' | 'PAUSED' | 'DEBRIEF';
export type CameraMode = 'CHASE' | 'COCKPIT' | 'ORBIT';
export type QualityPreset = 'ULTRA' | 'HIGH' | 'PERFORMANCE';
export type MissileType = 'IR' | 'RADAR';
export type SquadOrder = 'ATTACK_TARGET' | 'COVER_ME' | 'ENGAGE_CARRIER';

export type AIState =
  | 'PATROL'
  | 'ENGAGE'
  | 'DOGFIGHT_PURSUIT'
  | 'EVADE_MISSILE'
  | 'CLOUD_BREAK'
  | 'TERRAIN_AVOID'
  | 'STRIKE_CARRIER';

export type CarrierSubsystemType =
  | 'RADAR_ARRAY'
  | 'SHIELD_GEN'
  | 'TURRET_FLAK'
  | 'TURRET_SAM'
  | 'MAIN_CORE';

export interface QualityConfig {
  preset: QualityPreset;
  maxDpr: number;
  bloomEnabled: boolean;
  bloomStrength: number;
  cloudPuffs: number;
  maxParticles: number;
  terrainSegments: number;
  oceanSegments: number;
  shadowsEnabled: boolean;
}

export interface UserSettings {
  quality: QualityPreset;
  mouseAimEnabled: boolean;
  mouseSensitivity: number;
  invertY: boolean;
  masterVolume: number;
  sfxVolume: number;
  engineVolume: number;
  muted: boolean;
}

export interface JetSpec {
  id: JetId;
  name: string;
  role: string;
  tagline: string;
  cruiseSpeed: number;
  afterburnerSpeed: number;
  stallSpeed: number;
  accel: number;
  afterburnerAccel: number;
  turnRatePitch: number;
  turnRateYaw: number;
  turnRateRoll: number;
  driftRecovery: number;
  maxHp: number;
  flareCount: number;
  flareCooldown: number;
  cannonDamage: number;
  cannonRpm: number;
  cannonSpeed: number;
  missileCountIR: number;
  missileCountRadar: number;
  missileSalvo: number;
  radarLockRange: number;
  radarLockTime: number;
  radarMissileSpeed: number;
  radarMissileLifetime: number;
  flareReloadTime: number;
  stealthFactor: number;
  accentColor: string;
  statBars: {
    speed: number;
    agility: number;
    armor: number;
    drift: number;
  };
}

export interface ControlInputs {
  pitch: number;
  yaw: number;
  roll: number;
  throttleUp: boolean;
  throttleDown: boolean;
  vectorDrift: boolean;
  fireCannon: boolean;
  fireMissileJustPressed: boolean;
  deployFlareJustPressed: boolean;
  cycleMissileJustPressed: boolean;
  cycleTargetJustPressed: boolean;
  cycleCameraJustPressed: boolean;
  squadOrderJustPressed: SquadOrder | null;
  mouseAimX: number;
  mouseAimY: number;
  mouseActive: boolean;
}

export interface FlightState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  angularVel: THREE.Vector3;
  speed: number;
  forwardSpeed: number;
  throttle: number;
  afterburnerActive: boolean;
  afterburnerEnergy: number;
  driftActive: boolean;
  driftAngleDeg: number;
  gForce: number;
  mach: number;
  altitude: number;
  stallWarning: boolean;
  cloudDensity: number;
  inCloudStealth: boolean;
  aileronDeflection: number;
  elevatorDeflection: number;
  rudderDeflection: number;
  gimbalPitch: number;
  gimbalYaw: number;
  wasSupersonic: boolean;
  machCrossedThisTick: boolean;
}

export interface WeaponState {
  cannonHeat: number;
  cannonOverheated: boolean;
  cannonCooldown: number;
  selectedMissile: MissileType;
  irAmmo: number;
  radarAmmo: number;
  irReloadTimer: number;
  radarReloadTimer: number;
  flares: number;
  flareCooldown: number;
  flareReloadTimer: number;
  targetId: string | null;
  lockProgress: number;
  locked: boolean;
  lockBrokenByCloud: boolean;
}

export interface AircraftEntity {
  id: string;
  callsign: string;
  team: Team;
  isPlayer: boolean;
  jetId: JetId;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  flight: FlightState;
  weapons: WeaponState;
  aiState: AIState;
  aiTargetId: string | null;
  squadOrder: SquadOrder;
  lastDamagerId: string | null;
  lastDamagedTime: number;
  kills: number;
  assists: number;
  deaths: number;
  driftKills: number;
  incomingMissileWarning: boolean;
  hitFlashTimer: number;
}

export interface MissileEntity {
  id: string;
  active: boolean;
  ownerId: string;
  team: Team;
  targetId: string | null;
  type: MissileType;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  speed: number;
  age: number;
  maxLifetime: number;
  turnRateRad: number;
  damage: number;
  spoofedTargetPos: THREE.Vector3 | null;
}

export interface CarrierSubsystem {
  id: string;
  name: string;
  type: CarrierSubsystemType;
  localOffset: THREE.Vector3;
  worldPos: THREE.Vector3;
  radius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  invulnerable: boolean;
  fireCooldown: number;
  ticketValue: number;
}

export interface HUDProjectionTarget {
  id: string;
  label: string;
  team: Team | 'SUBSYSTEM';
  screenX: number;
  screenY: number;
  onScreen: boolean;
  distance: number;
  hpRatio: number;
  isSelected: boolean;
  isLocked: boolean;
  lockProgress: number;
  isSubsystem: boolean;
  invulnerable: boolean;
  leadScreenX: number | null;
  leadScreenY: number | null;
  leadOnScreen: boolean;
}

export interface KillFeedEntry {
  id: number;
  text: string;
  team: Team;
  isDriftKill: boolean;
  age: number;
}

export interface RadioCallout {
  id: number;
  sender: string;
  text: string;
  team: Team;
  age: number;
}

export interface MatchStats {
  vanguardTickets: number;
  obsidianTickets: number;
  maxTickets: number;
  matchTimeSeconds: number;
  kills: number;
  assists: number;
  deaths: number;
  driftKills: number;
  carrierDamage: number;
  shotsFired: number;
  shotsHit: number;
  winner: Team | null;
}

export interface SimTelemetry {
  fps: number;
  simCpuMs: number;
  simCpuMaxMs: number;
  frameCpuMs: number;
  drawCalls: number;
  triangles: number;
  webglRenderer: string;
  isSoftwareWebGL: boolean;
  consoleErrors: number;
  shaderErrors: number;
  activeMissiles: number;
  activeParticles: number;
}
