/**
 * Dedicated Sim-Arcade Vehicle Dynamics Module:
 * - Combined-slip Tire Friction Circle (front & rear axles -> real Understeer & Oversteer)
 * - Longitudinal & Lateral Dynamic Weight Transfer
 * - 4-Corner Independent Spring-Damper Suspension (FL, FR, RL, RR) with kerb & bump response
 * - 6-Speed Transmission with Gear Ratios, RPM Torque Curve, Shift Cut & Exhaust Backfire
 */

export interface VehicleTuning {
  maxSpeedMs: number;
  baseTorqueN: number;
  cornerGrip: number;
  driftDragFactor: number;
  nitroBoostMs: number;
  driftResponse: number;
  wallPenaltyMult: number;
  massKg: number;
}

export interface WheelSuspensionState {
  compression: number; // meters (-0.12..+0.14)
  velocity: number;
  groundOffset: number; // kerb / bump height under wheel
  onKerb: boolean;
}

export interface PhysicsStepInput {
  dt: number;
  steer: number; // -1 (left) .. +1 (right)
  throttle: number; // 0..1
  brake: number; // 0..1
  nitroActive: boolean;
  wetRoad: boolean;
  slipstreamActive: boolean;
  lateralOffset: number;
  halfRoadWidth: number;
  distanceAlong: number;
  carYaw: number;
  velYaw: number;
}

export interface PhysicsStepOutput {
  speedMs: number;
  carYaw: number;
  velYaw: number;
  yawRate: number;
  rpm: number; // 1100..8400
  rpmRatio: number; // 0..1
  gear: number; // 1..6
  throttleLoad: number; // 0..1
  frontSlipAngle: number; // rad
  rearSlipAngle: number; // rad
  understeerIntensity: number; // 0..1
  oversteerIntensity: number; // 0..1
  weightFrontRatio: number; // 0.3..0.72 (0.5 = balanced, >0.55 = nose dive, <0.45 = squat)
  pitchRad: number; // chassis pitch from 4-corner springs + weight transfer
  rollRad: number; // chassis roll from 4-corner springs + lateral G
  heaveM: number; // vertical bounce offset
  wheelOffsets: [number, number, number, number]; // FL, FR, RL, RR
  onKerbAny: boolean;
  backfireTriggered: boolean;
  shiftCutActive: boolean;
  heavyBraking: boolean;
  longitudinalG: number;
  lateralG: number;
}

const GEAR_RATIOS = [3.65, 2.48, 1.82, 1.40, 1.12, 0.90];
const FINAL_DRIVE = 4.10;
const IDLE_RPM = 1150;
const REDLINE_RPM = 8400;

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(from: number, to: number, t: number): number {
  return wrapAngle(from + wrapAngle(to - from) * Math.min(1, Math.max(0, t)));
}

/** Realistic bell-shaped NA/Turbo Touge torque curve peaking at 5,500–6,900 RPM */
function evalTorqueCurve(rpm: number): number {
  const n = Math.max(0, Math.min(1, (rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM)));
  // Rises from 0.62 at idle -> peaks 1.15 around 0.68 (6100 RPM) -> tapers to 0.88 at redline
  const bell = Math.exp(-Math.pow((n - 0.68) / 0.42, 2));
  return 0.56 + 0.62 * bell;
}

/** Progressive Pacejka-inspired lateral friction curve (0 -> linear -> peak -> progressive slide) */
function pacejkaLateral(slipRad: number): number {
  const B = 6.2;
  const C = 1.48;
  return Math.sin(C * Math.atan(B * slipRad));
}

export class VehicleDynamics {
  public speedMs = 0;
  public yawRate = 0;
  public gear = 1;
  public rpm = IDLE_RPM;
  public shiftCutTimer = 0;
  public backfireCooldown = 0;
  private prevThrottle = 0;
  private prevSpeedMs = 0;
  private longAccel = 0;
  private latAccel = 0;

  // 4-Corner Independent Spring-Damper States: FL, FR, RL, RR
  public wheels: [WheelSuspensionState, WheelSuspensionState, WheelSuspensionState, WheelSuspensionState] = [
    { compression: 0, velocity: 0, groundOffset: 0, onKerb: false },
    { compression: 0, velocity: 0, groundOffset: 0, onKerb: false },
    { compression: 0, velocity: 0, groundOffset: 0, onKerb: false },
    { compression: 0, velocity: 0, groundOffset: 0, onKerb: false },
  ];

  public reset(): void {
    this.speedMs = 0;
    this.yawRate = 0;
    this.gear = 1;
    this.rpm = IDLE_RPM;
    this.shiftCutTimer = 0;
    this.longAccel = 0;
    this.latAccel = 0;
    for (const w of this.wheels) {
      w.compression = 0;
      w.velocity = 0;
      w.groundOffset = 0;
      w.onKerb = false;
    }
  }

  public step(input: PhysicsStepInput, tuning: VehicleTuning): PhysicsStepOutput {
    const { dt, steer, brake, nitroActive, wetRoad, slipstreamActive } = input;
    if (this.shiftCutTimer > 0) this.shiftCutTimer = Math.max(0, this.shiftCutTimer - dt);
    if (this.backfireCooldown > 0) this.backfireCooldown = Math.max(0, this.backfireCooldown - dt);

    let backfireTriggered = false;
    const shiftCutActive = this.shiftCutTimer > 0;
    const effectiveThrottle = shiftCutActive ? 0 : brake > 0.15 ? 0 : input.throttle;

    // Trigger lift-off exhaust backfire when lifting from high RPM (> 5600 RPM)
    if (
      this.prevThrottle > 0.65 &&
      effectiveThrottle < 0.1 &&
      this.rpm > 5600 &&
      this.backfireCooldown <= 0
    ) {
      backfireTriggered = true;
      this.backfireCooldown = 0.55;
    }
    this.prevThrottle = effectiveThrottle;

    // 1. Transmission: Authentic 6-speed RPM from wheel speed + clutch slip launch + Shift Cut & Backfire
    const wheelCircumf = 2.05;
    const speedAtGear = (g: number) => {
      const mechanicalRpm = (this.speedMs / wheelCircumf) * 60 * GEAR_RATIOS[g - 1] * FINAL_DRIVE;
      // Realistic clutch slip in 1st gear off the line so launch punches into the torque band
      const launchSlipFloor =
        g === 1 && effectiveThrottle > 0.4 ? IDLE_RPM + 2200 * Math.max(0, 1 - this.speedMs / 10) : IDLE_RPM;
      return Math.max(launchSlipFloor, Math.min(REDLINE_RPM + 250, mechanicalRpm));
    };

    let rawRpm = speedAtGear(this.gear);
    if (rawRpm > 7900 && this.gear < 6 && !shiftCutActive) {
      this.gear += 1;
      this.shiftCutTimer = 0.11; // Brief authentic shift torque cut!
      if (this.backfireCooldown <= 0) {
        backfireTriggered = true;
        this.backfireCooldown = 0.32;
      }
      rawRpm = speedAtGear(this.gear);
    } else if (rawRpm < 4100 && this.gear > 1 && this.speedMs > 2) {
      this.gear -= 1;
      rawRpm = speedAtGear(this.gear);
    }
    this.rpm += (Math.min(REDLINE_RPM, rawRpm) - this.rpm) * Math.min(1, dt * 18);
    const rpmRatio = Math.max(0, Math.min(1, (this.rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM)));

    // 2. Dynamic Weight Transfer (Longitudinal & Lateral)
    // Positive longAccel -> squat (weight shifts to rear); Negative (braking) -> dive (weight shifts to front)
    const weightTransferLong = Math.max(-0.22, Math.min(0.22, -this.longAccel * 0.014));
    const weightFrontRatio = Math.max(0.32, Math.min(0.72, 0.5 + weightTransferLong));
    const weightRearRatio = 1 - weightFrontRatio;

    const totalWeightN = tuning.massKg * 9.81;
    const frontLoadN = totalWeightN * weightFrontRatio;
    const rearLoadN = totalWeightN * weightRearRatio;

    // Surface friction coefficient (wet rain reduces grip ~20%; kerbs slightly bumpy)
    const baseMu = (wetRoad ? 0.8 : 1.0) * tuning.cornerGrip;

    // 3. Longitudinal Forces (Engine Torque Curve + Aero Drag + Slipstream + Braking)
    const torqueCurve = evalTorqueCurve(this.rpm);
    const gearMult = GEAR_RATIOS[this.gear - 1] / GEAR_RATIOS[2];
    const nitroExtraAccel = nitroActive ? 7.8 : 0;
    const driveForceN =
      effectiveThrottle * tuning.baseTorqueN * torqueCurve * Math.min(1.65, 0.72 + gearMult * 0.45) +
      (nitroActive ? tuning.massKg * nitroExtraAccel : 0);

    // Braking splits 65% Front / 35% Rear
    const brakeTotalN = brake * tuning.massKg * 21.5;
    const frontLongN = -brakeTotalN * 0.65;
    const rearLongN = driveForceN - brakeTotalN * 0.35;

    // 4. Tire Friction Circle (Shared Grip Budget per Axle -> Real Understeer & Oversteer!)
    const frontMaxGripN = frontLoadN * baseMu * 1.18;
    const rearMaxGripN = rearLoadN * baseMu * 1.12;

    // Longitudinal demand consumes circular grip budget!
    const frontLongUsed = Math.min(frontMaxGripN * 0.94, Math.abs(frontLongN));
    const rearLongUsed = Math.min(rearMaxGripN * 0.92, Math.abs(rearLongN));

    const frontLatBudget = Math.sqrt(Math.max(0.18 * frontMaxGripN * frontMaxGripN, frontMaxGripN * frontMaxGripN - frontLongUsed * frontLongUsed));
    const rearLatBudget = Math.sqrt(Math.max(0.16 * rearMaxGripN * rearMaxGripN, rearMaxGripN * rearMaxGripN - rearLongUsed * rearLongUsed));

    const frontGripRatio = frontLatBudget / Math.max(1, totalWeightN * 0.5 * baseMu);
    const rearGripRatio = rearLatBudget / Math.max(1, totalWeightN * 0.5 * baseMu);

    // Compute current vehicle slip angle (carYaw - velYaw)
    let carYaw = input.carYaw;
    let velYaw = input.velYaw;
    const slipBefore = wrapAngle(carYaw - velYaw);
    const isCountersteering =
      Math.abs(slipBefore) > 0.22 && steer !== 0 && Math.sign(-steer) !== Math.sign(slipBefore);

    // Front axle turn-in depends on frontGripRatio!
    // Under heavy braking (frontLongUsed high -> frontGripRatio drops), car PUSHES WIDE (Understeer!)
    const understeerGripScale = Math.max(0.42, Math.min(1.18, frontGripRatio));
    const speedFactor = Math.min(1, this.speedMs / 22);
    const maxYawRate =
      (1.62 * understeerGripScale + (isCountersteering ? 0.72 : 0)) * (0.45 + 0.55 * speedFactor);
    const targetYawRate = -steer * maxYawRate;

    if (steer !== 0) {
      this.yawRate += (targetYawRate - this.yawRate) * Math.min(1, dt * 6.8 * tuning.driftResponse);
    } else {
      this.yawRate *= Math.max(0, 1 - dt * 5.0 * tuning.driftResponse);
      carYaw = lerpAngle(carYaw, velYaw, dt * 1.1 * tuning.driftResponse);
    }
    carYaw = wrapAngle(carYaw + this.yawRate * dt);

    // Rear axle lateral hold depends on rearGripRatio!
    // Trail-braking / weight forward reduces rearLoadN -> rearGripRatio drops -> tail swings smoothly (Oversteer!)
    const slipNow = wrapAngle(carYaw - velYaw);
    const pacejkaFactor = Math.abs(pacejkaLateral(slipNow));
    const oversteerLooseFactor = Math.max(0.55, Math.min(1.25, rearGripRatio));

    const velTrackRate =
      this.speedMs < 13
        ? 8.5
        : steer !== 0
        ? (isCountersteering ? 4.1 : 1.78 * oversteerLooseFactor) * (0.75 + 0.35 * pacejkaFactor)
        : 3.4 * tuning.driftResponse * oversteerLooseFactor;

    velYaw = lerpAngle(velYaw, carYaw, dt * velTrackRate);

    // Clamp extreme spinout so arcade playability stays crisp
    const postSlip = wrapAngle(carYaw - velYaw);
    const maxSlipRad = wetRoad ? 0.94 : 0.86;
    if (Math.abs(postSlip) > maxSlipRad) {
      carYaw = wrapAngle(velYaw + Math.sign(postSlip) * maxSlipRad);
    }

    const finalSlip = wrapAngle(carYaw - velYaw);
    const absSlip = Math.abs(finalSlip);

    // Understeer vs Oversteer telemetry
    const frontSlipAngle = Math.abs(steer) * 0.42 - Math.abs(this.yawRate) * 0.12;
    const understeerIntensity =
      Math.abs(steer) > 0.3 && this.speedMs > 18
        ? Math.max(0, Math.min(1, (1.0 - understeerGripScale) * 2.1 + (brake > 0.4 ? 0.45 : 0)))
        : 0;
    const oversteerIntensity =
      this.speedMs > 15 ? Math.max(0, Math.min(1, (absSlip - 0.16) / 0.52)) : 0;

    // 5. Net Speed Integration (with Torque Curve, Aero Drag, Slipstream & Drift Scrub)
    const slipstreamBonusMs = slipstreamActive ? 14 / 3.6 : 0;
    const topSpeedCap = tuning.maxSpeedMs + (nitroActive ? tuning.nitroBoostMs : 0) + slipstreamBonusMs;
    const aeroDragCoeff = slipstreamActive ? 0.72 : 1.0;
    const aeroDragAccel = 0.0026 * this.speedMs * this.speedMs * aeroDragCoeff;
    const driftScrub = absSlip > 0.15 ? absSlip * tuning.driftDragFactor * 14 : 0;

    // Performance semi-slick longitudinal traction cap (wet road ~14% lower launch bite)
    const maxDriveTractionN = rearMaxGripN * (wetRoad ? 1.65 : 1.92);
    const netLongForceN = (effectiveThrottle > 0 ? Math.min(maxDriveTractionN, driveForceN) : 0) - brakeTotalN;
    const netAccel = netLongForceN / tuning.massKg - aeroDragAccel - driftScrub - (effectiveThrottle <= 0 ? 1.8 : 0);

    this.speedMs = Math.max(0, this.speedMs + netAccel * dt);
    if (this.speedMs > topSpeedCap) {
      this.speedMs = Math.max(topSpeedCap, this.speedMs - 11 * dt);
    }

    // Smooth longitudinal & lateral accelerations for suspension & camera lag
    const instLongAccel = (this.speedMs - this.prevSpeedMs) / Math.max(0.001, dt);
    this.prevSpeedMs = this.speedMs;
    this.longAccel += (instLongAccel - this.longAccel) * Math.min(1, dt * 8);
    const instLatAccel = this.yawRate * this.speedMs;
    this.latAccel += (instLatAccel - this.latAccel) * Math.min(1, dt * 8);

    // 6. 4-Corner Independent Spring-Damper Suspension (FL=0, FR=1, RL=2, RR=3)
    const halfTrackW = 0.92;
    const kerbZone = input.halfRoadWidth - 2.4;
    const springK = 78;
    const damperC = 11.5;
    let onKerbAny = false;

    const wheelLatCoords = [
      input.lateralOffset - halfTrackW, // FL
      input.lateralOffset + halfTrackW, // FR
      input.lateralOffset - halfTrackW, // RL
      input.lateralOffset + halfTrackW, // RR
    ];

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const wLat = wheelLatCoords[i];
      const isFront = i < 2;
      const isRight = i === 1 || i === 3;

      // Sample micro road texture + expansion joint + raised rumble kerb
      const wheelDist = input.distanceAlong + (isFront ? 1.4 : -1.4);
      const onKerb = Math.abs(wLat) > kerbZone;
      w.onKerb = onKerb;
      if (onKerb) onKerbAny = true;

      let targetGround =
        Math.sin(wheelDist * 0.42 + (isRight ? 0.8 : 0)) * 0.012 + // subtle tarmac undulation
        (Math.abs((wheelDist % 15) - 7.5) < 0.35 ? -0.016 : 0); // expansion joint bump

      if (onKerb && this.speedMs > 5) {
        // Raised alternating rumble kerb bumps!
        targetGround += Math.sin(wheelDist * 4.2) * 0.068 + 0.035;
      }

      // Weight transfer static compression target on each corner
      const wtLongComp = (isFront ? 1 : -1) * (-this.longAccel * 0.0042);
      const wtLatComp = (isRight ? 1 : -1) * (this.latAccel * 0.0036);
      const targetComp = Math.max(-0.1, Math.min(0.12, targetGround + wtLongComp + wtLatComp));

      // Spring-damper ODE integration
      const springForce = (targetComp - w.compression) * springK - w.velocity * damperC;
      w.velocity += springForce * dt;
      w.compression = Math.max(-0.12, Math.min(0.14, w.compression + w.velocity * dt));
      w.groundOffset = targetGround;
    }

    const frontComp = (this.wheels[0].compression + this.wheels[1].compression) * 0.5;
    const rearComp = (this.wheels[2].compression + this.wheels[3].compression) * 0.5;
    const leftComp = (this.wheels[0].compression + this.wheels[2].compression) * 0.5;
    const rightComp = (this.wheels[1].compression + this.wheels[3].compression) * 0.5;

    // Positive pitchRad tilts nose DOWN (brake dive); negative tilts nose UP (accel squat)
    const pitchRad = Math.max(-0.085, Math.min(0.085, (frontComp - rearComp) * 0.95));
    const rollRad = Math.max(-0.14, Math.min(0.14, (leftComp - rightComp) * 1.15 + finalSlip * 0.08));
    const heaveM = Math.max(-0.07, Math.min(0.09, (frontComp + rearComp) * 0.55));

    return {
      speedMs: this.speedMs,
      carYaw,
      velYaw,
      yawRate: this.yawRate,
      rpm: Math.round(this.rpm),
      rpmRatio,
      gear: this.gear,
      throttleLoad: effectiveThrottle,
      frontSlipAngle,
      rearSlipAngle: absSlip,
      understeerIntensity,
      oversteerIntensity,
      weightFrontRatio,
      pitchRad,
      rollRad,
      heaveM,
      wheelOffsets: [
        this.wheels[0].compression,
        this.wheels[1].compression,
        this.wheels[2].compression,
        this.wheels[3].compression,
      ],
      onKerbAny,
      backfireTriggered,
      shiftCutActive,
      heavyBraking: brake > 0.35 && this.speedMs > 12,
      longitudinalG: this.longAccel / 9.81,
      lateralG: this.latAccel / 9.81,
    };
  }
}
