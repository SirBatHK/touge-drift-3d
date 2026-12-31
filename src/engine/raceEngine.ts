import * as THREE from 'three';
import { getCarById } from '../data/cars';
import { getFlameById, getLiveryById } from '../data/customization';
import { QualityMode, RaceConfig, RaceHudState } from '../types/game';
import { audioSynth } from './audioSynth';
import { buildCarRig, CarRig } from './carBuilder';
import { buildRichEnvironmentMap } from './pbrTextures';
import {
  buildTrack,
  BuiltTrack,
  getSkyAndLightPreset,
} from './trackGenerator';

export interface RaceTelemetryCallbacks {
  onHudUpdate: (hud: RaceHudState) => void;
  onFinish: (stats: {
    timeSec: number;
    wonAi: boolean;
    driftCount: number;
    perfectExitCount: number;
    nitroCount: number;
  }) => void;
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(from: number, to: number, t: number): number {
  return wrapAngle(from + wrapAngle(to - from) * Math.min(1, Math.max(0, t)));
}

export class RaceEngine {
  private container: HTMLElement;
  private config: RaceConfig;
  private quality: QualityMode;
  private callbacks: RaceTelemetryCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envTex: THREE.Texture;
  private track: BuiltTrack;
  private playerRig: CarRig;
  private rivalRig: CarRig | null = null;

  // VFX pools: billowing tire smoke, persistent dual black skidmarks, guardrail collision chips!
  private smokePool: Array<{ mesh: THREE.Mesh; life: number; maxLife: number; vx: number; vy: number; vz: number }> = [];
  private smokeGeo: THREE.SphereGeometry;
  private smokeMat: THREE.MeshBasicMaterial;

  private skidMeshes: THREE.Mesh[] = [];
  private skidCursor = 0;
  private skidGeo: THREE.PlaneGeometry;
  private skidMat: THREE.MeshBasicMaterial;
  private skidAccum = 0;

  private chipPool: Array<{ mesh: THREE.Mesh; life: number; vx: number; vy: number; vz: number; rx: number; ry: number }> = [];
  private chipGeo: THREE.BoxGeometry;
  private chipMat: THREE.MeshBasicMaterial;

  // Controls
  private steerLeft = false;
  private steerRight = false;
  private nitroRequested = false;

  // === TRUE WORLD-SPACE ARCADE DRIFT STATE ===
  private posX = 0;
  private posY = 0;
  private posZ = 0;
  private sIdx = 2; // Local tracked spline index (handles 14-layer spiral tower cleanly!)
  private trackProgress = 0;
  private carYaw = 0; // Where car nose points (rad)
  private velYaw = 0; // Where car velocity vector travels (rad)
  private camYaw = 0; // Smooth velocity-tracking camera yaw
  private yawRate = 0;
  private speedMs = 0;
  private driftHoldTime = 0;
  private peakDriftRad = 0;
  private wasSustainedDrift = false;
  private nitro = 0.65; // 0..2 bars
  private nitroTimer = 0;
  private resetCooldown = 0;
  private wallImpactCooldown = 0;
  private wallImpactText: string | null = null;
  private wallImpactTextTimer = 0;
  private exitBoostBanner: RaceHudState['exitBoostBanner'] = null;

  // AI Rival State
  private rivalDistance = 12;
  private rivalLateral = 2.6;
  private rivalSpeedMs = 0;
  private rivalSlip = 0;
  private rivalFinishTime: number | null = null;

  // Session Stats
  private countdownTimer = 3.0;
  private lastCountdownInt = 4;
  private elapsedSec = 0;
  private finished = false;
  private finishTimeSec: number | null = null;
  private driftCount = 0;
  private perfectExitCount = 0;
  private nitroCount = 0;
  private paused = false;
  private disposed = false;

  // Frame loop metrics
  private rafId: number | null = null;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;

  // Tuned car handling constants
  private maxSpeedMs: number;
  private accelMs2: number;
  private cornerPower: number;
  private driftDragFactor: number;
  private nitroChargeRate: number;
  private nitroBoostMs: number;
  private driftResponse: number;
  private wallPenaltyMult: number;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundResize: () => void;

  constructor(
    container: HTMLElement,
    config: RaceConfig,
    quality: QualityMode,
    plateText: string,
    callbacks: RaceTelemetryCallbacks
  ) {
    this.container = container;
    this.config = config;
    this.quality = quality;
    this.callbacks = callbacks;

    // Derive tuned parameters from Car stats + 5 Upgrade slots (Lv.0..5)
    const car = getCarById(config.carId);
    const up = config.upgrades;
    const baseTopKmh = 142 + (car.stats.topSpeed - 100) * 1.9;
    const topKmh = baseTopKmh * (1 + up.engine * 0.008);
    this.maxSpeedMs = topKmh / 3.6;
    this.accelMs2 = (14.2 + (car.stats.accel - 100) * 0.42) * (1 + up.engine * 0.025);
    this.cornerPower = (1.0 + (car.stats.cornering - 100) * 0.014) * (1 + up.tires * 0.02);
    this.driftDragFactor = Math.max(0.06, 0.17 * (1 - up.tires * 0.04));
    this.nitroChargeRate = 0.28 * (1 + up.tires * 0.025);
    this.nitroBoostMs = (38 / 3.6) * (1 + up.engine * 0.02);
    this.driftResponse = 1.0 + up.suspension * 0.04;
    this.wallPenaltyMult = Math.max(0.55, 1.0 - up.underbody * 0.045);

    // WebGL Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: quality === 'ultra',
      powerPreference: quality === 'ultra' ? 'high-performance' : 'low-power',
    });
    this.renderer.setPixelRatio(quality === 'ultra' ? Math.min(window.devicePixelRatio, 1.75) : 1.0);
    this.renderer.setSize(container.clientWidth || 800, container.clientHeight || 450);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // Scene, Environment IBL, Lighting & Fog
    this.scene = new THREE.Scene();
    const skyPreset = getSkyAndLightPreset(config.timeOfDay, config.map.defaultTime);
    this.scene.background = skyPreset.sky;
    this.scene.fog = new THREE.Fog(skyPreset.fog.getHex(), 180, quality === 'ultra' ? 920 : 680);
    this.envTex = buildRichEnvironmentMap(this.renderer, skyPreset.mode);
    this.scene.environment = this.envTex;

    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || 800) / Math.max(1, container.clientHeight || 450),
      0.35,
      2400
    );

    const hemi = new THREE.HemisphereLight(skyPreset.hemiSky, skyPreset.hemiGround, skyPreset.hemiIntensity);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(skyPreset.sunColor, skyPreset.sunIntensity);
    sun.position.set(160, 260, 120);
    this.scene.add(sun);

    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.45);
    fillLight.position.set(-140, 110, -120);
    this.scene.add(fillLight);

    // Build 3D Track
    this.track = buildTrack(config.map, config.direction, config.timeOfDay, quality === 'eco');
    this.scene.add(this.track.group);

    // Build Player & Rival Car Rigs
    const livery = getLiveryById(config.liveryId);
    const flame = getFlameById(config.flameId);
    this.playerRig = buildCarRig(car, livery, flame, plateText, skyPreset.isNight);
    this.scene.add(this.playerRig.root);

    if (config.mode === 'solo') {
      const rivalCar = getCarById(config.aiLevel >= 6 ? 'zhanshen' : config.aiLevel >= 3 ? 'qingsun' : 'bairen');
      this.rivalRig = buildCarRig(
        rivalCar,
        getLiveryById(config.aiLevel >= 5 ? 'crimson-flame' : 'gt-stripes'),
        getFlameById('flame-blue'),
        `AI-LV${config.aiLevel}`,
        false
      );
      this.scene.add(this.rivalRig.root);
    }

    // Initialize Player Start Position & Orientation on Track
    const startSample = this.track.samples[3];
    const startLat = this.rivalRig ? -2.4 : 0;
    const startPos = startSample.position.clone().addScaledVector(startSample.right, startLat);
    this.posX = startPos.x;
    this.posY = startPos.y;
    this.posZ = startPos.z;
    this.sIdx = 3;
    this.carYaw = Math.atan2(startSample.tangent.x, startSample.tangent.z);
    this.velYaw = this.carYaw;
    this.camYaw = this.carYaw;
    this.rivalDistance = startSample.distance;
    this.rivalLateral = 2.4;

    // VFX Pool 1: Tire Drift Smoke
    this.smokeGeo = new THREE.SphereGeometry(0.32, 7, 6);
    this.smokeMat = new THREE.MeshBasicMaterial({
      color: '#e5e7eb',
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });
    const smokeCount = quality === 'ultra' ? 42 : 20;
    for (let i = 0; i < smokeCount; i++) {
      const mesh = new THREE.Mesh(this.smokeGeo, this.smokeMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.smokePool.push({ mesh, life: 0, maxLife: 0.65, vx: 0, vy: 0, vz: 0 });
    }

    // VFX Pool 2: Persistent Dual Black Tire Skid Marks on Asphalt
    this.skidGeo = new THREE.PlaneGeometry(0.32, 1.35);
    this.skidGeo.rotateX(-Math.PI / 2);
    this.skidMat = new THREE.MeshBasicMaterial({
      color: '#0b0c0e',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const skidCount = quality === 'ultra' ? 220 : 110;
    for (let i = 0; i < skidCount; i++) {
      const m = new THREE.Mesh(this.skidGeo, this.skidMat);
      m.visible = false;
      this.scene.add(m);
      this.skidMeshes.push(m);
    }

    // VFX Pool 3: Flying Guardrail Collision Chips / Debris
    this.chipGeo = new THREE.BoxGeometry(0.32, 0.08, 0.52);
    this.chipMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(this.chipGeo, this.chipMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.chipPool.push({ mesh, life: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0 });
    }

    // Listeners
    this.boundKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.steerLeft = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.steerRight = true;
      if (e.code === 'Space') {
        e.preventDefault();
        this.triggerNitro();
      }
      if (e.code === 'KeyR') this.resetCar();
    };
    this.boundKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.steerLeft = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.steerRight = false;
    };
    this.boundResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || 800;
      const h = this.container.clientHeight || 450;
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('resize', this.boundResize);

    this.placeCarsAndCamera(0, 0.016, true);
    this.lastTime = performance.now();
    audioSynth.startEngine();
    audioSynth.startBgm();
    this.loop(this.lastTime);
  }

  public setTouchSteer(dir: 'left' | 'right', pressed: boolean): void {
    if (dir === 'left') this.steerLeft = pressed;
    else this.steerRight = pressed;
  }

  public triggerNitro(): void {
    if (this.paused || this.finished || this.countdownTimer > 0) return;
    if (this.nitro >= 1.0 && this.nitroTimer <= 0.1) {
      this.nitroRequested = true;
    }
  }

  public resetCar(): void {
    if (this.paused || this.finished || this.resetCooldown > 0 || this.countdownTimer > 0) return;
    const s = this.track.samples[this.sIdx];
    this.posX = s.position.x;
    this.posY = s.position.y;
    this.posZ = s.position.z;
    this.carYaw = Math.atan2(s.tangent.x, s.tangent.z);
    this.velYaw = this.carYaw;
    this.yawRate = 0;
    this.speedMs = 0;
    this.driftHoldTime = 0;
    this.wasSustainedDrift = false;
    this.resetCooldown = 3.0;
    this.wallImpactText = '↺ 車輛已復位';
    this.wallImpactTextTimer = 1.2;
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (!p) this.lastTime = performance.now();
  }

  public getTrackMinimapData() {
    return {
      points: this.track.minimapPoints,
      bounds: this.track.minimapBounds,
      hazards: this.config.map.hazards,
    };
  }

  /** Finds closest spline point within a local window around sIdx so multi-level tracks never jump floors */
  private projectOntoTrack(x: number, z: number) {
    const samples = this.track.samples;
    const start = Math.max(0, this.sIdx - 8);
    const end = Math.min(samples.length - 1, this.sIdx + 22);
    let bestIdx = this.sIdx;
    let bestDistSq = Infinity;

    for (let i = start; i <= end; i++) {
      const dx = x - samples[i].position.x;
      const dz = z - samples[i].position.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    this.sIdx = bestIdx;

    // Interpolate smoothly along segment [bestIdx, bestIdx+1]
    const i0 = Math.min(samples.length - 2, bestIdx);
    const s0 = samples[i0];
    const s1 = samples[i0 + 1];
    const segX = s1.position.x - s0.position.x;
    const segZ = s1.position.z - s0.position.z;
    const segLenSq = Math.max(0.001, segX * segX + segZ * segZ);
    const frac = Math.max(0, Math.min(1, ((x - s0.position.x) * segX + (z - s0.position.z) * segZ) / segLenSq));

    const pos = new THREE.Vector3().lerpVectors(s0.position, s1.position, frac);
    const tan = new THREE.Vector3().lerpVectors(s0.tangent, s1.tangent, frac).normalize();
    const right = new THREE.Vector3().lerpVectors(s0.right, s1.right, frac).normalize();
    const distAlong = s0.distance + frac * (s1.distance - s0.distance);
    const lateral = (x - pos.x) * right.x + (z - pos.z) * right.z;
    const roadYaw = Math.atan2(tan.x, tan.z);

    return { pos, tan, right, lateral, distAlong, roadYaw };
  }

  private sampleTrackAtDistance(dist: number) {
    const clamped = Math.max(0, Math.min(this.track.totalLength - 0.1, dist));
    const u = clamped / this.track.totalLength;
    const idxFloat = u * (this.track.samples.length - 1);
    const i0 = Math.floor(idxFloat);
    const i1 = Math.min(this.track.samples.length - 1, i0 + 1);
    const frac = idxFloat - i0;
    const s0 = this.track.samples[i0];
    const s1 = this.track.samples[i1];

    const pos = new THREE.Vector3().lerpVectors(s0.position, s1.position, frac);
    const tan = new THREE.Vector3().lerpVectors(s0.tangent, s1.tangent, frac).normalize();
    const right = new THREE.Vector3().lerpVectors(s0.right, s1.right, frac).normalize();
    const curvature = s0.curvature * (1 - frac) + s1.curvature * frac;
    return { pos, tan, right, curvature, u };
  }

  private spawnSmoke(worldPos: THREE.Vector3): void {
    const slot = this.smokePool.find((s) => s.life <= 0);
    if (!slot) return;
    slot.life = slot.maxLife;
    slot.mesh.visible = true;
    slot.mesh.position.copy(worldPos);
    slot.mesh.scale.setScalar(0.55);
    slot.vx = (Math.random() - 0.5) * 2.4;
    slot.vy = 1.2 + Math.random() * 1.1;
    slot.vz = (Math.random() - 0.5) * 2.4;
  }

  private stampSkidPair(cx: number, cy: number, cz: number, yaw: number): void {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = -fz;
    const rz = fx;
    for (const side of [-0.82, 0.82]) {
      const m = this.skidMeshes[this.skidCursor];
      this.skidCursor = (this.skidCursor + 1) % this.skidMeshes.length;
      m.visible = true;
      m.position.set(cx - fx * 1.35 + rx * side, cy + 0.06, cz - fz * 1.35 + rz * side);
      m.rotation.set(0, yaw, 0);
    }
  }

  private spawnCollisionChips(worldPos: THREE.Vector3, count: number): void {
    let spawned = 0;
    for (const c of this.chipPool) {
      if (c.life > 0) continue;
      c.life = 0.75 + Math.random() * 0.45;
      c.mesh.visible = true;
      c.mesh.position.copy(worldPos);
      c.mesh.position.y += 0.65;
      c.vx = (Math.random() - 0.5) * 14;
      c.vy = 4.5 + Math.random() * 6;
      c.vz = (Math.random() - 0.5) * 14;
      c.rx = (Math.random() - 0.5) * 12;
      c.ry = (Math.random() - 0.5) * 12;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private stepPhysics(dt: number, nowSec: number): void {
    if (this.countdownTimer > 0) {
      this.countdownTimer = Math.max(0, this.countdownTimer - dt);
      const cInt = Math.ceil(this.countdownTimer);
      if (cInt < this.lastCountdownInt) {
        this.lastCountdownInt = cInt;
        audioSynth.playBeep(cInt === 0);
      }
      audioSynth.updateEngine(0.25 + Math.sin(nowSec * 9) * 0.08, 0, 0, false);
      return;
    }

    if (this.finished) {
      this.speedMs = Math.max(0, this.speedMs - 20 * dt);
      this.posX += Math.sin(this.velYaw) * this.speedMs * dt;
      this.posZ += Math.cos(this.velYaw) * this.speedMs * dt;
      const proj = this.projectOntoTrack(this.posX, this.posZ);
      this.posY = proj.pos.y;
      audioSynth.updateEngine(0.15, this.speedMs * 3.6, 0, false);
      return;
    }

    this.elapsedSec += dt;
    if (this.resetCooldown > 0) this.resetCooldown = Math.max(0, this.resetCooldown - dt);
    if (this.wallImpactCooldown > 0) this.wallImpactCooldown = Math.max(0, this.wallImpactCooldown - dt);
    if (this.wallImpactTextTimer > 0) {
      this.wallImpactTextTimer -= dt;
      if (this.wallImpactTextTimer <= 0) this.wallImpactText = null;
    }

    const projBefore = this.projectOntoTrack(this.posX, this.posZ);

    // Steering Input (+1 = Right, -1 = Left)
    let steer = 0;
    if (this.config.mode === 'demo') {
      const lookAhead = this.sampleTrackAtDistance(projBefore.distAlong + 26);
      const targetPt = lookAhead.pos.clone().addScaledVector(
        lookAhead.right,
        Math.sign(lookAhead.curvature) * (this.track.roadWidth * 0.14)
      );
      const desiredYaw = Math.atan2(targetPt.x - this.posX, targetPt.z - this.posZ);
      const yawErr = wrapAngle(desiredYaw - this.carYaw);
      // Remember: yawErr < 0 means target is to screen RIGHT (steer > 0)
      steer = Math.max(-1, Math.min(1, -yawErr * 2.1));
      if (this.nitro >= 1.0 && Math.abs(yawErr) < 0.14) {
        this.nitroRequested = true;
      }
    } else {
      steer = (this.steerRight ? 1 : 0) - (this.steerLeft ? 1 : 0);
    }

    // Activate Nitro
    if (this.nitroRequested) {
      this.nitroRequested = false;
      this.nitro = Math.max(0, this.nitro - 1.0);
      this.nitroTimer = 2.6;
      this.nitroCount++;
      audioSynth.playNitro();
    }
    const isNitroActive = this.nitroTimer > 0;
    if (isNitroActive) this.nitroTimer = Math.max(0, this.nitroTimer - dt);

    // === TRUE HEADING + VELOCITY-VECTOR DRIFT DYNAMICS ===
    const slipBefore = wrapAngle(this.carYaw - this.velYaw);
    // Turning opposite to current slip angle is countersteering (反打)!
    const isCountersteering =
      Math.abs(slipBefore) > 0.25 && steer !== 0 && Math.sign(-steer) !== Math.sign(slipBefore);

    const speedRatio = Math.min(1, this.speedMs / 24);
    // Progressive yaw rate: crisp initial bite, deeper angle as you hold
    const maxYawRate = (1.58 * this.cornerPower + (isCountersteering ? 0.65 : 0)) * (0.45 + 0.55 * speedRatio);
    const targetYawRate = -steer * maxYawRate; // steer=+1 (right) -> negative yaw change in Three.js

    if (steer !== 0) {
      this.yawRate += (targetYawRate - this.yawRate) * Math.min(1, dt * 6.8 * this.driftResponse);
    } else {
      // Smooth rotational inertia on release (does NOT snap instantly!)
      this.yawRate *= Math.max(0, 1 - dt * 5.2 * this.driftResponse);
      // Gentle natural self-centering of nose toward velocity vector
      this.carYaw = lerpAngle(this.carYaw, this.velYaw, dt * 1.15 * this.driftResponse);
    }

    this.carYaw = wrapAngle(this.carYaw + this.yawRate * dt);

    // Velocity vector chases carYaw with lateral drift lag!
    // While holding steer at speed, tires break into a satisfying 18-40° drift arc.
    // On release, velYaw smoothly catches up to carYaw, carrying the car cleanly around the apex!
    const slipNow = wrapAngle(this.carYaw - this.velYaw);
    const absSlip = Math.abs(slipNow);
    const gripTrackRate =
      this.speedMs < 14
        ? 8.5
        : steer !== 0
        ? (isCountersteering ? 3.8 : 1.95) * this.cornerPower
        : 3.45 * this.driftResponse;

    this.velYaw = lerpAngle(this.velYaw, this.carYaw, dt * gripTrackRate);

    // Clamp extreme spin-out so arcade driving stays fun & controllable
    const clampedSlip = wrapAngle(this.carYaw - this.velYaw);
    const maxSlipRad = 0.86; // ~49 deg max
    if (Math.abs(clampedSlip) > maxSlipRad) {
      this.carYaw = wrapAngle(this.velYaw + Math.sign(clampedSlip) * maxSlipRad);
    }

    const finalSlip = wrapAngle(this.carYaw - this.velYaw);
    const absFinalSlip = Math.abs(finalSlip);
    const isDrifting = absFinalSlip > 0.16 && this.speedMs > 15;

    // Track sustained drift, Nitro charging & Exit Boost!
    if (isDrifting) {
      if (this.driftHoldTime === 0) this.driftCount++;
      this.driftHoldTime += dt;
      if (absFinalSlip > this.peakDriftRad) this.peakDriftRad = absFinalSlip;
      if (this.driftHoldTime > 0.4 && this.peakDriftRad > 0.24) {
        this.wasSustainedDrift = true;
      }
      const speedBonus = Math.min(1.5, this.speedMs / 34);
      this.nitro = Math.min(2.0, this.nitro + this.nitroChargeRate * speedBonus * (absFinalSlip / 0.42) * dt);
    } else {
      if (this.wasSustainedDrift && absFinalSlip < 0.12 && this.wallImpactCooldown <= 0) {
        const isPerfect = this.driftHoldTime >= 0.9;
        const bonusKmh = isPerfect ? 12 : 6;
        this.speedMs = Math.min(this.maxSpeedMs + this.nitroBoostMs + 4, this.speedMs + bonusKmh / 3.6);
        this.exitBoostBanner = {
          label: isPerfect ? 'PERFECT EXIT!' : 'GOOD EXIT!',
          bonus: bonusKmh,
          timestamp: performance.now(),
        };
        if (isPerfect) this.perfectExitCount++;
        audioSynth.playExitBoost(isPerfect);
      }
      this.driftHoldTime = 0;
      this.peakDriftRad = 0;
      this.wasSustainedDrift = false;
    }

    // Auto-acceleration & drift drag
    const driftDrag = isDrifting ? absFinalSlip * this.driftDragFactor : 0;
    const targetSpeed = (this.maxSpeedMs + (isNitroActive ? this.nitroBoostMs : 0)) * (1 - driftDrag);

    if (this.speedMs < targetSpeed) {
      const accel = isNitroActive ? this.accelMs2 * 1.65 : this.accelMs2;
      this.speedMs = Math.min(targetSpeed, this.speedMs + accel * dt);
    } else {
      this.speedMs = Math.max(targetSpeed, this.speedMs - 12 * dt);
    }

    // Move car in true 2D world space along velocity vector
    this.posX += Math.sin(this.velYaw) * this.speedMs * dt;
    this.posZ += Math.cos(this.velYaw) * this.speedMs * dt;

    // Project back onto 3D spline surface & resolve guardrail collisions
    const proj = this.projectOntoTrack(this.posX, this.posZ);
    this.posY = proj.pos.y;
    this.trackProgress = Math.min(1, Math.max(0, proj.distAlong / this.track.totalLength));

    const halfLimit = this.track.roadWidth * 0.5 - 1.15;
    if (Math.abs(proj.lateral) > halfLimit) {
      const side = Math.sign(proj.lateral); // +1 = right guardrail, -1 = left guardrail
      const clampedPos = proj.pos.clone().addScaledVector(proj.right, side * halfLimit);
      this.posX = clampedPos.x;
      this.posZ = clampedPos.z;

      const velRel = wrapAngle(this.velYaw - proj.roadYaw);
      // Right wall (+1) is toward negative yaw; heading into wall means side * velRel < 0
      const headingIntoWall = side * velRel < 0;
      const steeringAway = steer !== 0 && Math.sign(steer) === -side;

      if (headingIntoWall) {
        const impactAngle = Math.abs(velRel);
        // Deflect velocity cleanly INWARD (+side increases yaw left away from right wall!)
        const inwardYaw = wrapAngle(proj.roadYaw + side * 0.09);
        this.velYaw = lerpAngle(this.velYaw, inwardYaw, 0.85);
        if (!steeringAway) {
          this.carYaw = lerpAngle(this.carYaw, inwardYaw, 0.55);
          this.yawRate *= 0.3;
        }

        if (this.wallImpactCooldown <= 0) {
          if (impactAngle < 0.24) {
            this.speedMs *= 0.975;
            this.wallImpactText = '✨ 貼牆過彎';
            this.wallImpactTextTimer = 0.65;
            this.wallImpactCooldown = 0.45;
            this.spawnCollisionChips(new THREE.Vector3(this.posX, this.posY, this.posZ), 3);
          } else if (impactAngle < 0.55) {
            const retain = 1 - 0.16 * this.wallPenaltyMult;
            this.speedMs *= retain;
            this.wallImpactText = '⚡ 輕擦護欄';
            this.wallImpactTextTimer = 0.75;
            this.wallImpactCooldown = 0.5;
            this.spawnCollisionChips(new THREE.Vector3(this.posX, this.posY, this.posZ), 7);
            audioSynth.playImpact(false);
          } else {
            const retain = 1 - 0.42 * this.wallPenaltyMult;
            this.speedMs *= retain;
            this.wasSustainedDrift = false;
            this.wallImpactText = '💥 撞擊護欄減速！';
            this.wallImpactTextTimer = 0.95;
            this.wallImpactCooldown = 0.65;
            this.spawnCollisionChips(new THREE.Vector3(this.posX, this.posY, this.posZ), 12);
            audioSynth.playImpact(true);
          }
        }
      }
    }

    // Prevent driving backwards far down the track (auto-nudge if facing > 115 deg backward)
    const headingErr = Math.abs(wrapAngle(this.carYaw - proj.roadYaw));
    if (headingErr > 2.05) {
      this.carYaw = lerpAngle(this.carYaw, proj.roadYaw, dt * 4.5);
      this.velYaw = lerpAngle(this.velYaw, proj.roadYaw, dt * 4.5);
    }

    // Broken bridge speed check
    for (const h of this.config.map.hazards) {
      if (h.type === 'broken-bridge' && Math.abs(this.trackProgress - h.t) < 0.004 && this.wallImpactCooldown <= 0) {
        const kmh = this.speedMs * 3.6;
        if (kmh >= (h.minSpeedKmh ?? 120)) {
          this.speedMs += 4;
          this.wallImpactText = '🚀 飛躍斷橋成功！';
          this.wallImpactTextTimer = 1.1;
          this.wallImpactCooldown = 1.2;
          audioSynth.playExitBoost(true);
        } else {
          this.speedMs *= 0.72;
          this.wallImpactText = `⚠️ 速度不足 ${h.minSpeedKmh ?? 120} km/h`;
          this.wallImpactTextTimer = 1.1;
          this.wallImpactCooldown = 1.2;
          audioSynth.playImpact(false);
        }
      }
    }

    // AI Rival step (with realistic visible drifting, skidmarks & smoke!)
    if (this.rivalRig) {
      const rivalSample = this.sampleTrackAtDistance(this.rivalDistance + 20);
      const idealSpeed = this.track.totalLength / Math.max(30, this.config.map.targetTimeSec);
      const lvFactor = 0.85 + (this.config.aiLevel - 1) * 0.036;
      const curveSlow = 1 - Math.min(0.24, Math.abs(rivalSample.curvature) * 15);
      const gap = proj.distAlong - this.rivalDistance;
      const catchup = Math.max(-0.04, Math.min(0.06, gap * 0.0005));
      const desiredRivalSpeed = idealSpeed * (lvFactor + catchup) * curveSlow;

      this.rivalSpeedMs += (desiredRivalSpeed - this.rivalSpeedMs) * Math.min(1, dt * 2.5);
      this.rivalDistance += this.rivalSpeedMs * dt;
      const targetLat = Math.sign(rivalSample.curvature) * (this.track.roadWidth * 0.2);
      this.rivalLateral += (targetLat - this.rivalLateral) * dt * 2.2;
      this.rivalSlip += (Math.max(-0.55, Math.min(0.55, rivalSample.curvature * 32)) - this.rivalSlip) * dt * 4.5;

      if (this.rivalDistance >= this.track.totalLength - 4 && this.rivalFinishTime === null) {
        this.rivalFinishTime = this.elapsedSec;
      }
    }

    // Tire skidmarks & smoke VFX
    this.skidAccum += dt;
    if (isDrifting && this.skidAccum >= 0.035) {
      this.skidAccum = 0;
      this.stampSkidPair(this.posX, this.posY, this.posZ, this.carYaw);
      if (Math.random() < (this.quality === 'ultra' ? 0.85 : 0.45)) {
        this.spawnSmoke(new THREE.Vector3(this.posX, this.posY + 0.28, this.posZ));
      }
    }

    // Audio
    const kmh = this.speedMs * 3.6;
    const rpmRatio = Math.min(1, ((kmh % 32) / 32) * 0.72 + 0.28);
    audioSynth.updateEngine(rpmRatio, kmh, isDrifting ? Math.min(1, absFinalSlip / 0.55) : 0, isNitroActive);

    // Finish line check
    if (proj.distAlong >= this.track.totalLength - 8) {
      this.finished = true;
      this.finishTimeSec = this.elapsedSec;
      audioSynth.playExitBoost(true);
      const wonAi = !this.rivalRig || this.rivalFinishTime === null || this.finishTimeSec <= this.rivalFinishTime;
      this.callbacks.onFinish({
        timeSec: this.finishTimeSec,
        wonAi,
        driftCount: this.driftCount,
        perfectExitCount: this.perfectExitCount,
        nitroCount: this.nitroCount,
      });
    }
  }

  private placeCarsAndCamera(nowSec: number, dt: number, snap = false): void {
    const slip = wrapAngle(this.carYaw - this.velYaw);

    this.playerRig.root.position.set(this.posX, this.posY + 0.04, this.posZ);
    this.playerRig.root.rotation.y = this.carYaw;
    // Dynamic suspension roll & pitch squat
    this.playerRig.bodyGroup.rotation.z = slip * 0.13;
    this.playerRig.bodyGroup.rotation.x = this.nitroTimer > 0 ? -0.04 : 0;
    this.playerRig.setBraking(Math.abs(slip) > 0.28);

    for (const w of this.playerRig.allWheels) w.rotation.x += this.speedMs * dt * 2.5;
    const steerVisual = (this.steerLeft ? 1 : 0) - (this.steerRight ? 1 : 0);
    for (const fw of this.playerRig.frontWheels) fw.rotation.y = steerVisual * 0.38;

    const exhaustPower =
      this.nitroTimer > 0 ? 1.0 : Math.abs(slip) > 0.3 && this.speedMs > 26 ? 0.4 : 0;
    this.playerRig.setExhaustIntensity(exhaustPower, nowSec);

    // Rival placement + AI drift skidmarks & billowing tire smoke!
    if (this.rivalRig) {
      const rSample = this.sampleTrackAtDistance(this.rivalDistance);
      const rWorld = rSample.pos.clone().addScaledVector(rSample.right, this.rivalLateral);
      const rYaw = Math.atan2(rSample.tan.x, rSample.tan.z) + this.rivalSlip;
      this.rivalRig.root.position.set(rWorld.x, rWorld.y + 0.04, rWorld.z);
      this.rivalRig.root.rotation.y = rYaw;
      this.rivalRig.bodyGroup.rotation.z = this.rivalSlip * 0.14;
      for (const w of this.rivalRig.allWheels) w.rotation.x += this.rivalSpeedMs * dt * 2.5;
      this.rivalRig.setExhaustIntensity(this.rivalSpeedMs > 38 ? 0.32 : 0, nowSec);

      if (Math.abs(this.rivalSlip) > 0.2 && this.rivalSpeedMs > 18 && Math.random() < 0.35) {
        this.stampSkidPair(rWorld.x, rWorld.y, rWorld.z, rYaw);
        this.spawnSmoke(new THREE.Vector3(rWorld.x, rWorld.y + 0.3, rWorld.z));
      }
    }

    // Update smoke & collision chips
    for (const s of this.smokePool) {
      if (s.life > 0) {
        s.life -= dt;
        if (s.life <= 0) {
          s.mesh.visible = false;
        } else {
          s.mesh.position.x += s.vx * dt;
          s.mesh.position.y += s.vy * dt;
          s.mesh.position.z += s.vz * dt;
          const t = 1 - s.life / s.maxLife;
          s.mesh.scale.setScalar(0.55 + t * 2.4);
        }
      }
    }
    for (const c of this.chipPool) {
      if (c.life > 0) {
        c.life -= dt;
        if (c.life <= 0) {
          c.mesh.visible = false;
        } else {
          c.vy -= 18 * dt;
          c.mesh.position.x += c.vx * dt;
          c.mesh.position.y += c.vy * dt;
          c.mesh.position.z += c.vz * dt;
          c.mesh.rotation.x += c.rx * dt;
          c.mesh.rotation.y += c.ry * dt;
        }
      }
    }

    // === TIGHT CINEMATIC CHASE CAMERA (matches drift.kogfu.com framing!) ===
    // Camera tracks velYaw smoothly so the player sees their car's tail kick sideways mid-drift!
    this.camYaw = snap ? this.velYaw : lerpAngle(this.camYaw, this.velYaw, dt * 4.8);
    const camDist = this.nitroTimer > 0 ? 6.5 : 5.75;
    const camHeight = 2.38;
    const desiredCam = new THREE.Vector3(
      this.posX - Math.sin(this.camYaw) * camDist,
      this.posY + camHeight,
      this.posZ - Math.cos(this.camYaw) * camDist
    );

    if (snap) {
      this.camera.position.copy(desiredCam);
    } else {
      this.camera.position.lerp(desiredCam, Math.min(1, dt * 11));
    }

    const lookAhead = new THREE.Vector3(
      this.posX + Math.sin(this.camYaw) * 14,
      this.posY + 1.12,
      this.posZ + Math.cos(this.camYaw) * 14
    );
    this.camera.lookAt(lookAhead);

    const targetFov = this.nitroTimer > 0 ? 74 : 58 + Math.min(10, (this.speedMs * 3.6) / 20);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }
  }

  private emitHud(): void {
    const rivalProgress = Math.min(1, Math.max(0, this.rivalDistance / this.track.totalLength));
    const kmh = Math.round(this.speedMs * 3.6);
    const gear = Math.min(6, Math.max(1, Math.floor(kmh / 32) + 1));
    const rpmRatio = Math.min(1, ((kmh % 32) / 32) * 0.72 + (kmh > 2 ? 0.28 : 0.08));
    const slipRad = wrapAngle(this.carYaw - this.velYaw);
    const driftDeg = Math.round((slipRad * 180) / Math.PI);

    if (this.exitBoostBanner && performance.now() - this.exitBoostBanner.timestamp > 1300) {
      this.exitBoostBanner = null;
    }

    const rank = this.rivalRig ? (this.trackProgress >= rivalProgress ? 1 : 2) : 1;

    this.callbacks.onHudUpdate({
      speedKmh: kmh,
      gear,
      rpmRatio,
      nitro: this.nitro,
      isNitroActive: this.nitroTimer > 0,
      driftAngleDeg: driftDeg,
      isDrifting: Math.abs(slipRad) > 0.16 && this.speedMs > 15,
      countersteerWarning: Math.abs(slipRad) > 0.62,
      exitBoostBanner: this.exitBoostBanner,
      elapsedSec: this.elapsedSec,
      progress: this.trackProgress,
      rank,
      totalRacers: this.rivalRig ? 2 : 1,
      rivalProgress,
      paceNote: this.track.getPaceNoteAt(this.trackProgress),
      resetCooldown: this.resetCooldown,
      fps: this.currentFps,
      finished: this.finished,
      finishTimeSec: this.finishTimeSec,
      rivalFinishTimeSec: this.rivalFinishTime,
      countdown: Math.ceil(this.countdownTimer),
      wallImpactText: this.wallImpactText,
      playerMinimapPos: { x: this.posX, z: this.posZ },
      rivalMinimapPos: this.rivalRig
        ? { x: this.rivalRig.root.position.x, z: this.rivalRig.root.position.z }
        : { x: 0, z: 0 },
    });
  }

  private loop = (nowMs: number) => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (nowMs - this.lastTime) / 1000;
    this.lastTime = nowMs;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    this.fpsFrames++;
    this.fpsAccum += rawDt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    if (!this.paused) {
      this.stepPhysics(dt, nowMs / 1000);
      this.placeCarsAndCamera(nowMs / 1000, dt, false);
    }

    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('resize', this.boundResize);
    audioSynth.stopEngine();
    audioSynth.stopBgm();
    this.track.dispose();
    this.playerRig.dispose();
    this.rivalRig?.dispose();
    this.envTex.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.skidGeo.dispose();
    this.skidMat.dispose();
    this.chipGeo.dispose();
    this.chipMat.dispose();
    this.renderer.dispose();
  }
}
