import * as THREE from 'three';
import { WORLD_CONSTANTS } from '../core/JetSpecs.ts';
import type { ControlInputs, FlightState, JetSpec } from '../core/types.ts';
import { getCloudDensity } from '../world/CloudField.ts';
import { computeVectorDriftFactors } from './VectorDriftController.ts';

const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _prevVel = new THREE.Vector3();
const _rotDelta = new THREE.Quaternion();
const _eulerAxis = new THREE.Vector3();

export function createFlightState(
  pos: THREE.Vector3,
  headingRad: number,
  initialSpeed: number
): FlightState {
  const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), headingRad);
  const velocity = new THREE.Vector3(0, 0, -initialSpeed).applyQuaternion(quaternion);
  return {
    position: pos.clone(),
    velocity,
    quaternion,
    angularVel: new THREE.Vector3(),
    speed: initialSpeed,
    forwardSpeed: initialSpeed,
    throttle: 0.72,
    afterburnerActive: false,
    afterburnerEnergy: 1.0,
    driftActive: false,
    driftAngleDeg: 0,
    gForce: 1.0,
    mach: initialSpeed / WORLD_CONSTANTS.MACH_1_SPEED,
    altitude: pos.y,
    stallWarning: false,
    cloudDensity: 0,
    inCloudStealth: false,
    aileronDeflection: 0,
    elevatorDeflection: 0,
    rudderDeflection: 0,
    gimbalPitch: 0,
    gimbalYaw: 0,
    wasSupersonic: initialSpeed >= WORLD_CONSTANTS.MACH_1_SPEED,
    machCrossedThisTick: false,
  };
}

export function stepFlightDynamics(
  flight: FlightState,
  spec: JetSpec,
  inputs: ControlInputs,
  dt: number
): void {
  _prevVel.copy(flight.velocity);

  // 1. Throttle & Afterburner Energy
  if (inputs.throttleUp) {
    flight.throttle = Math.min(1.0, flight.throttle + dt * 0.9);
  } else if (inputs.throttleDown) {
    flight.throttle = Math.max(0.14, flight.throttle - dt * 1.15);
  } else {
    // Relax smoothly toward crisp combat cruise throttle (0.72) if neither held
    flight.throttle += (0.72 - flight.throttle) * Math.min(1, dt * 0.35);
  }

  const wantsAb = inputs.throttleUp && flight.afterburnerEnergy > 0.04 && !inputs.throttleDown;
  flight.afterburnerActive = wantsAb;
  if (wantsAb) {
    flight.afterburnerEnergy = Math.max(0, flight.afterburnerEnergy - dt * 0.16);
  } else {
    const regenRate = inputs.throttleDown ? 0.22 : 0.13;
    flight.afterburnerEnergy = Math.min(1, flight.afterburnerEnergy + dt * regenRate);
  }

  // 2. Post-Stall Vector-Drift Check
  const drift = computeVectorDriftFactors(flight, spec, inputs.vectorDrift);

  // 3. Combine Keyboard + Mouse-Aim Virtual Joystick
  let pitchCmd = inputs.pitch;
  let yawCmd = inputs.yaw;
  let rollCmd = inputs.roll;

  if (inputs.mouseActive) {
    pitchCmd = THREE.MathUtils.clamp(pitchCmd + inputs.mouseAimY * 1.05, -1, 1);
    if (flight.driftActive) {
      // During Vector-Drift, horizontal mouse aim yaws nose directly for whip aiming
      yawCmd = THREE.MathUtils.clamp(yawCmd - inputs.mouseAimX * 1.1, -1, 1);
    } else {
      // Normal flight: mouse X banks smoothly + subtle coordinated yaw
      rollCmd = THREE.MathUtils.clamp(rollCmd - inputs.mouseAimX * 1.35, -1, 1);
      yawCmd = THREE.MathUtils.clamp(yawCmd - inputs.mouseAimX * 0.35, -1, 1);
    }
  }

  // Subtle horizon-roll leveling assist when user isn't rolling manually
  _right.set(1, 0, 0).applyQuaternion(flight.quaternion);
  _up.set(0, 1, 0).applyQuaternion(flight.quaternion);
  if (Math.abs(rollCmd) < 0.05 && !flight.driftActive && _up.y > 0.25) {
    const bankSin = THREE.MathUtils.clamp(_right.y, -0.7, 0.7);
    rollCmd += bankSin * 0.38;
  }

  // Speed-based control authority (slight attenuation near stall, full crisp feel in combat band)
  const speedAuth = flight.driftActive
    ? 1.0
    : THREE.MathUtils.clamp(flight.speed / Math.max(120, spec.stallSpeed * 1.35), 0.45, 1.15);

  const targetAngX = pitchCmd * spec.turnRatePitch * drift.pitchAuthMult * speedAuth;
  const targetAngY = yawCmd * spec.turnRateYaw * drift.yawAuthMult * speedAuth;
  const targetAngZ = rollCmd * spec.turnRateRoll * drift.rollAuthMult * speedAuth;

  const inertiaLerp = Math.min(1, dt * (flight.driftActive ? 11.5 : 8.5));
  flight.angularVel.x += (targetAngX - flight.angularVel.x) * inertiaLerp;
  flight.angularVel.y += (targetAngY - flight.angularVel.y) * inertiaLerp;
  flight.angularVel.z += (targetAngZ - flight.angularVel.z) * inertiaLerp;

  // Apply incremental local rotation
  const angMag = flight.angularVel.length();
  if (angMag > 1e-5) {
    _eulerAxis.copy(flight.angularVel).divideScalar(angMag);
    _rotDelta.setFromAxisAngle(_eulerAxis, angMag * dt);
    flight.quaternion.multiply(_rotDelta).normalize();
  }

  // Update visual control surface deflections
  flight.elevatorDeflection = pitchCmd;
  flight.rudderDeflection = yawCmd;
  flight.aileronDeflection = rollCmd;
  flight.gimbalPitch = pitchCmd;
  flight.gimbalYaw = yawCmd;

  // 4. Aerodynamic Forces: Thrust, Drag, Lift, Velocity-Vector Alignment
  _fwd.set(0, 0, -1).applyQuaternion(flight.quaternion).normalize();
  _up.set(0, 1, 0).applyQuaternion(flight.quaternion).normalize();

  const ceilingFactor =
    flight.position.y > WORLD_CONSTANTS.SOFT_CEILING
      ? THREE.MathUtils.clamp(
          1 -
            (flight.position.y - WORLD_CONSTANTS.SOFT_CEILING) /
              (WORLD_CONSTANTS.FLIGHT_CEILING - WORLD_CONSTANTS.SOFT_CEILING),
          0.12,
          1.0
        )
      : 1.0;

  const targetTopSpeed =
    (flight.afterburnerActive ? spec.afterburnerSpeed : spec.cruiseSpeed * (0.42 + 0.58 * flight.throttle)) *
    (0.75 + 0.25 * ceilingFactor);

  const thrustAccel = flight.afterburnerActive
    ? spec.afterburnerAccel
    : spec.accel * (0.35 + 0.65 * flight.throttle);

  // Align momentum vector smoothly toward nose forward (slowly during drift, fast on recovery!)
  const curSpeed = flight.velocity.length();
  if (curSpeed > 1) {
    _velDir.copy(flight.velocity).divideScalar(curSpeed);
    const alignAlpha = Math.min(1, drift.velAlignRate * dt);
    _velDir.lerp(_fwd, alignAlpha).normalize();
    flight.velocity.copy(_velDir).multiplyScalar(curSpeed);
  } else {
    flight.velocity.copy(_fwd).multiplyScalar(spec.stallSpeed);
  }

  // Forward thrust acceleration
  flight.velocity.addScaledVector(_fwd, thrustAccel * ceilingFactor * dt);

  // Parasitic + Induced turn drag + Airbrake drag
  const speedNow = flight.velocity.length();
  const dragRatio = speedNow / Math.max(80, targetTopSpeed);
  const airbrakeDrag = inputs.throttleDown ? 0.55 : 0.0;
  const inducedDrag = (Math.abs(flight.angularVel.x) + Math.abs(flight.angularVel.y)) * 0.065 * drift.turnDragScale;
  const dragAccel = speedNow * (0.14 * dragRatio * dragRatio + airbrakeDrag + inducedDrag);
  if (speedNow > 1) {
    const newSpeed = Math.max(42, speedNow - dragAccel * dt);
    flight.velocity.multiplyScalar(newSpeed / speedNow);
  }

  // Lift vs Gravity (subtle gravity drop below stall speed when not pitching nose up)
  const liftSupport = THREE.MathUtils.clamp(speedNow / spec.stallSpeed, 0.2, 1.0);
  const netGravity = WORLD_CONSTANTS.GRAVITY * (1 - liftSupport * 0.92);
  flight.velocity.y -= netGravity * dt;

  // Integrate Position + enforce soft atmospheric flight ceiling
  flight.position.addScaledVector(flight.velocity, dt);
  if (flight.position.y > WORLD_CONSTANTS.FLIGHT_CEILING) {
    flight.position.y = WORLD_CONSTANTS.FLIGHT_CEILING;
    if (flight.velocity.y > 0) flight.velocity.y *= Math.max(0, 1 - dt * 4.0);
  }

  // Guard against NaN poisoning
  if (!Number.isFinite(flight.position.x) || !Number.isFinite(flight.position.y) || !Number.isFinite(flight.position.z)) {
    flight.position.set(0, 650, 0);
    flight.velocity.set(0, 0, -240);
    flight.quaternion.identity();
  }

  // Telemetry & Environmental State
  flight.speed = flight.velocity.length();
  flight.forwardSpeed = flight.velocity.dot(_fwd);
  flight.altitude = flight.position.y;
  flight.mach = flight.speed / WORLD_CONSTANTS.MACH_1_SPEED;
  flight.stallWarning = flight.speed < spec.stallSpeed && !flight.driftActive;

  // G-force computation from acceleration perpendicular to forward + 1G baseline
  const dvx = (flight.velocity.x - _prevVel.x) / Math.max(dt, 1e-4);
  const dvy = (flight.velocity.y - _prevVel.y) / Math.max(dt, 1e-4) + WORLD_CONSTANTS.GRAVITY;
  const dvz = (flight.velocity.z - _prevVel.z) / Math.max(dt, 1e-4);
  const normalG = Math.abs(dvx * _up.x + dvy * _up.y + dvz * _up.z) / WORLD_CONSTANTS.GRAVITY;
  const rawG = THREE.MathUtils.clamp(normalG, 0.2, 11.5);
  flight.gForce = flight.gForce * 0.8 + rawG * 0.2;

  // Cloud Stealth Check
  flight.cloudDensity = getCloudDensity(flight.position.x, flight.position.y, flight.position.z);
  flight.inCloudStealth = flight.cloudDensity >= WORLD_CONSTANTS.CLOUD_STEALTH_THRESHOLD;

  // Mach 1 Crossing Transient Event
  const isSupersonic = flight.mach >= 1.0;
  flight.machCrossedThisTick = isSupersonic && !flight.wasSupersonic;
  flight.wasSupersonic = isSupersonic;
}
