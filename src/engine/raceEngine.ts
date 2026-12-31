import * as THREE from 'three';
import { getCarById } from '../data/cars';
import { getFlameById, getLiveryById } from '../data/customization';
import { QualityMode, RaceConfig, RaceHudState } from '../types/game';
import { audioSynth } from './audioSynth';
import { buildCarRig, CarRig } from './carBuilder';
import { buildTrack, BuiltTrack, getSkyAndLightPreset } from './trackGenerator';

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

export class RaceEngine {
  private container: HTMLElement;
  private config: RaceConfig;
  private quality: QualityMode;
  private callbacks: RaceTelemetryCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private track: BuiltTrack;
  private playerRig: CarRig;
  private rivalRig: CarRig | null = null;

  // Smoke particle pool
  private smokeMeshes: Array<{ mesh: THREE.Mesh; life: number; vx: number; vy: number; vz: number }> = [];
  private smokeGeo: THREE.SphereGeometry;
  private smokeMat: THREE.MeshBasicMaterial;

  // Controls
  private steerLeft = false;
  private steerRight = false;
  private nitroRequested = false;

  // Player physics state (track-relative curvilinear coords)
  private distance = 12;
  private lateral = 0;
  private speedMs = 0; // meters/sec
  private driftAngle = 0; // radians
  private driftHoldTime = 0;
  private wasSustainedDrift = false;
  private nitro = 0.6; // 0..2 bars (start with small charge)
  private nitroTimer = 0;
  private resetCooldown = 0;
  private wallImpactCooldown = 0;
  private wallImpactText: string | null = null;
  private wallImpactTextTimer = 0;
  private exitBoostBanner: RaceHudState['exitBoostBanner'] = null;

  // Rival state
  private rivalDistance = 12;
  private rivalLateral = 2.8;
  private rivalSpeedMs = 0;
  private rivalFinishTime: number | null = null;

  // Session stats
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

  // Performance metrics
  private rafId: number | null = null;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;

  // Computed vehicle tuning parameters
  private maxSpeedMs: number;
  private accelMs2: number;
  private cornerPower: number;
  private driftLossFactor: number;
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

    // Derive tuned physics from Car stats + 5 Upgrade slots (Lv.0..5)
    const car = getCarById(config.carId);
    const up = config.upgrades;
    const baseTopKmh = 148 + (car.stats.topSpeed - 100) * 2.1;
    const topKmh = baseTopKmh * (1 + up.engine * 0.008 + 0.04); // tuned feel ~155-185 km/h
    this.maxSpeedMs = topKmh / 3.6;
    this.accelMs2 = (14.5 + (car.stats.accel - 100) * 0.45) * (1 + up.engine * 0.025);
    this.cornerPower = (1.0 + (car.stats.cornering - 100) * 0.015) * (1 + up.tires * 0.018);
    this.driftLossFactor = Math.max(0.05, 0.16 * (1 - up.tires * 0.04));
    this.nitroChargeRate = 0.24 * (1 + up.tires * 0.025);
    this.nitroBoostMs = (36 / 3.6) * (1 + up.engine * 0.02);
    this.driftResponse = 1.0 + up.suspension * 0.035;
    this.wallPenaltyMult = Math.max(0.55, 1.0 - up.underbody * 0.045);

    // Three.js Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: quality === 'ultra',
      powerPreference: quality === 'ultra' ? 'high-performance' : 'low-power',
    });
    this.renderer.setPixelRatio(quality === 'ultra' ? Math.min(window.devicePixelRatio, 1.75) : 1.0);
    this.renderer.setSize(container.clientWidth || 800, container.clientHeight || 450);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // Scene & Lighting
    this.scene = new THREE.Scene();
    const skyPreset = getSkyAndLightPreset(config.timeOfDay, config.map.defaultTime);
    this.scene.background = skyPreset.sky;
    this.scene.fog = new THREE.FogExp2(skyPreset.fog.getHex(), quality === 'ultra' ? 0.0024 : 0.0032);

    this.camera = new THREE.PerspectiveCamera(
      64,
      (container.clientWidth || 800) / Math.max(1, container.clientHeight || 450),
      0.5,
      650
    );

    const hemi = new THREE.HemisphereLight(skyPreset.hemiSky, skyPreset.hemiGround, skyPreset.hemiIntensity);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(skyPreset.sunColor, skyPreset.sunIntensity);
    sun.position.set(120, 220, 90);
    this.scene.add(sun);

    // Build 3D Track
    this.track = buildTrack(config.map, config.direction, config.timeOfDay, quality === 'eco');
    this.scene.add(this.track.group);

    // Build Player Car Rig
    const livery = getLiveryById(config.liveryId);
    const flame = getFlameById(config.flameId);
    this.playerRig = buildCarRig(car, livery, flame, plateText);
    this.scene.add(this.playerRig.root);

    // Build AI Rival Car (in Solo mode)
    if (config.mode === 'solo') {
      const rivalCar = getCarById(config.aiLevel >= 6 ? 'zhanshen' : config.aiLevel >= 3 ? 'qingsun' : 'bairen');
      this.rivalRig = buildCarRig(
        rivalCar,
        getLiveryById(config.aiLevel >= 5 ? 'crimson-flame' : 'gt-stripes'),
        getFlameById('flame-blue'),
        `AI-LV${config.aiLevel}`
      );
      this.scene.add(this.rivalRig.root);
      this.lateral = -2.6;
      this.rivalLateral = 2.6;
    }

    // Smoke pool
    this.smokeGeo = new THREE.SphereGeometry(0.45, 6, 5);
    this.smokeMat = new THREE.MeshBasicMaterial({
      color: '#e2e8f0',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const poolSize = quality === 'ultra' ? 28 : 12;
    for (let i = 0; i < poolSize; i++) {
      const mesh = new THREE.Mesh(this.smokeGeo, this.smokeMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.smokeMeshes.push({ mesh, life: 0, vx: 0, vy: 0, vz: 0 });
    }

    // Input Listeners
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

    // Position cars initially
    this.placeCarsAndCamera(0, 0.016);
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
    this.lateral = 0;
    this.driftAngle = 0;
    this.speedMs = 0;
    this.driftHoldTime = 0;
    this.wasSustainedDrift = false;
    this.resetCooldown = 3.0;
    this.wallImpactText = '↺ 車輛已復位';
    this.wallImpactTextTimer = 1.2;
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (!p) {
      this.lastTime = performance.now();
    }
  }

  public getTrackMinimapData() {
    return {
      points: this.track.minimapPoints,
      bounds: this.track.minimapBounds,
      hazards: this.config.map.hazards,
    };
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
    const slot = this.smokeMeshes.find((s) => s.life <= 0);
    if (!slot) return;
    slot.life = 0.55;
    slot.mesh.visible = true;
    slot.mesh.position.copy(worldPos);
    slot.mesh.scale.setScalar(0.6);
    slot.vx = (Math.random() - 0.5) * 2.5;
    slot.vy = 1.4 + Math.random() * 1.2;
    slot.vz = (Math.random() - 0.5) * 2.5;
  }

  private stepPhysics(dt: number, nowSec: number): void {
    // Countdown phase
    if (this.countdownTimer > 0) {
      this.countdownTimer = Math.max(0, this.countdownTimer - dt);
      const cInt = Math.ceil(this.countdownTimer);
      if (cInt < this.lastCountdownInt) {
        this.lastCountdownInt = cInt;
        audioSynth.playBeep(cInt === 0);
      }
      audioSynth.updateEngine(0.25 + Math.sin(nowSec * 8) * 0.08, 0, 0, false);
      return;
    }

    if (this.finished) {
      this.speedMs = Math.max(0, this.speedMs - 18 * dt);
      this.distance = Math.min(this.track.totalLength - 1, this.distance + this.speedMs * dt);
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

    const trackSample = this.sampleTrackAtDistance(this.distance);
    const lookAheadSample = this.sampleTrackAtDistance(this.distance + 24);

    // Determine steering input (Demo mode uses smooth AI autopilot)
    let steer = 0;
    if (this.config.mode === 'demo') {
      const desiredLat = -Math.sign(lookAheadSample.curvature) * (this.track.roadWidth * 0.18);
      const latErr = desiredLat - this.lateral;
      const curvSteer = lookAheadSample.curvature * 92;
      steer = Math.max(-1, Math.min(1, curvSteer + latErr * 0.22));
      if (this.nitro >= 1.0 && Math.abs(lookAheadSample.curvature) < 0.005) {
        this.nitroRequested = true;
      }
    } else {
      steer = (this.steerRight ? 1 : 0) - (this.steerLeft ? 1 : 0);
    }

    // Activate Nitro if requested
    if (this.nitroRequested) {
      this.nitroRequested = false;
      this.nitro = Math.max(0, this.nitro - 1.0);
      this.nitroTimer = 2.6;
      this.nitroCount++;
      audioSynth.playNitro();
    }
    const isNitroActive = this.nitroTimer > 0;
    if (isNitroActive) {
      this.nitroTimer = Math.max(0, this.nitroTimer - dt);
    }

    // Drift physics: hold left/right deepens drift angle; releasing carries slight residual slide then straightens
    const maxDriftRad = 0.88; // ~50 deg
    const isCountersteering =
      Math.abs(this.driftAngle) > 0.35 && steer !== 0 && Math.sign(steer) !== Math.sign(this.driftAngle);

    if (steer !== 0) {
      const buildRate = (isCountersteering ? 3.4 : 1.75) * this.driftResponse;
      this.driftAngle += steer * buildRate * dt;
      this.driftAngle = Math.max(-maxDriftRad, Math.min(maxDriftRad, this.driftAngle));
    } else {
      // Smooth slide recovery when released early
      const recovery = 2.25 * this.driftResponse;
      if (Math.abs(this.driftAngle) < recovery * dt) {
        this.driftAngle = 0;
      } else {
        this.driftAngle -= Math.sign(this.driftAngle) * recovery * dt;
      }
    }

    const absDrift = Math.abs(this.driftAngle);
    const isDrifting = absDrift > 0.16 && this.speedMs > 14;

    if (isDrifting) {
      if (this.driftHoldTime === 0) this.driftCount++;
      this.driftHoldTime += dt;
      if (this.driftHoldTime > 0.42) {
        this.wasSustainedDrift = true;
      }
      // Charge Nitro faster at higher speeds
      const speedFactor = Math.min(1.5, this.speedMs / 35);
      this.nitro = Math.min(2.0, this.nitro + this.nitroChargeRate * speedFactor * (absDrift / 0.5) * dt);
    } else {
      // Check clean corner exit boost!
      if (this.wasSustainedDrift && absDrift < 0.11 && this.wallImpactCooldown <= 0) {
        const isPerfect = this.driftHoldTime >= 0.95;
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
      this.wasSustainedDrift = false;
    }

    // Target speed & acceleration
    const driftDrag = isDrifting ? absDrift * this.driftLossFactor : 0;
    const targetSpeed = (this.maxSpeedMs + (isNitroActive ? this.nitroBoostMs : 0)) * (1 - driftDrag);

    if (this.speedMs < targetSpeed) {
      const boostAccel = isNitroActive ? this.accelMs2 * 1.65 : this.accelMs2;
      this.speedMs = Math.min(targetSpeed, this.speedMs + boostAccel * dt);
    } else {
      this.speedMs = Math.max(targetSpeed, this.speedMs - 14 * dt);
    }

    // Advance along spline & compute lateral drift vs centrifugal road curvature force
    this.distance += this.speedMs * dt;
    // Road curving right pushes car to the outside (left: negative lateral)
    const centrifugal = -trackSample.curvature * this.speedMs * this.speedMs * 0.44;
    const steerLatVel = Math.sin(this.driftAngle * 1.15) * this.speedMs * 0.58 * this.cornerPower;
    this.lateral += (steerLatVel + centrifugal) * dt;

    // Guardrail collision handling
    const halfLimit = this.track.roadWidth * 0.5 - 1.25;
    if (Math.abs(this.lateral) > halfLimit) {
      const side = Math.sign(this.lateral);
      this.lateral = side * halfLimit;
      const pushingIntoWall = Math.sign(steerLatVel + centrifugal) === side;
      if (pushingIntoWall && this.wallImpactCooldown <= 0) {
        const impactSeverity = Math.abs(this.driftAngle);
        if (impactSeverity < 0.24) {
          // Grazing guardrail (貼牆) — preserves speed!
          this.speedMs *= 0.985;
          this.wallImpactText = '✨ 貼牆過彎';
          this.wallImpactTextTimer = 0.65;
          this.wallImpactCooldown = 0.45;
        } else if (impactSeverity < 0.58) {
          // Light rub
          const retain = 1 - 0.14 * this.wallPenaltyMult;
          this.speedMs *= retain;
          this.driftAngle *= 0.45;
          this.wallImpactText = '⚡ 輕擦護欄';
          this.wallImpactTextTimer = 0.75;
          this.wallImpactCooldown = 0.5;
          audioSynth.playImpact(false);
        } else {
          // Head-on / heavy crash
          const retain = 1 - 0.46 * this.wallPenaltyMult;
          this.speedMs *= retain;
          this.driftAngle = 0;
          this.wasSustainedDrift = false;
          this.wallImpactText = '💥 正面撞牆減速！';
          this.wallImpactTextTimer = 1.0;
          this.wallImpactCooldown = 0.65;
          audioSynth.playImpact(true);
        }
      }
    }

    // Broken bridge speed check
    const curProgress = this.distance / this.track.totalLength;
    for (const h of this.config.map.hazards) {
      if (h.type === 'broken-bridge' && Math.abs(curProgress - h.t) < 0.004 && this.wallImpactCooldown <= 0) {
        const kmh = this.speedMs * 3.6;
        if (kmh >= (h.minSpeedKmh ?? 120)) {
          this.speedMs += 4;
          this.wallImpactText = '🚀 飛躍斷橋成功！';
          this.wallImpactTextTimer = 1.1;
          this.wallImpactCooldown = 1.2;
          audioSynth.playExitBoost(true);
        } else {
          this.speedMs *= 0.68;
          this.wallImpactText = `⚠️ 速度不足 ${h.minSpeedKmh ?? 120} km/h，改走繞道`;
          this.wallImpactTextTimer = 1.2;
          this.wallImpactCooldown = 1.2;
          audioSynth.playImpact(false);
        }
      }
    }

    // AI Rival step (Solo mode)
    if (this.rivalRig) {
      const rivalSample = this.sampleTrackAtDistance(this.rivalDistance + 18);
      // Calibrate AI target pace around map targetTimeSec scaled by AI Lv.1..8
      const idealTrackSpeed = this.track.totalLength / Math.max(30, this.config.map.targetTimeSec);
      const lvFactor = 0.84 + (this.config.aiLevel - 1) * 0.036; // Lv1 ~84%, Lv5 ~98%, Lv8 ~109%
      const curveSlow = 1 - Math.min(0.24, Math.abs(rivalSample.curvature) * 16);
      // Gentle rubberband so races stay exciting
      const gap = this.distance - this.rivalDistance;
      const catchup = Math.max(-0.04, Math.min(0.06, gap * 0.0005));
      const desiredRivalSpeed = idealTrackSpeed * (lvFactor + catchup) * curveSlow;

      this.rivalSpeedMs += (desiredRivalSpeed - this.rivalSpeedMs) * Math.min(1, dt * 2.5);
      this.rivalDistance += this.rivalSpeedMs * dt;
      const targetRivalLat = -Math.sign(rivalSample.curvature) * (this.track.roadWidth * 0.22);
      this.rivalLateral += (targetRivalLat - this.rivalLateral) * dt * 2.2;

      if (this.rivalDistance >= this.track.totalLength - 4 && this.rivalFinishTime === null) {
        this.rivalFinishTime = this.elapsedSec;
      }
    }

    // Audio & tire smoke updates
    const kmh = this.speedMs * 3.6;
    const gear = Math.min(6, Math.max(1, Math.floor(kmh / 32) + 1));
    const rpmRatio = Math.min(1, ((kmh % 32) / 32) * 0.72 + 0.28);
    audioSynth.updateEngine(rpmRatio, kmh, isDrifting ? Math.min(1, absDrift / 0.65) : 0, isNitroActive);

    if (isDrifting && Math.random() < (this.quality === 'ultra' ? 0.65 : 0.3)) {
      const rearPos = this.playerRig.root.position.clone();
      rearPos.y += 0.25;
      this.spawnSmoke(rearPos);
    }

    // Check finish line
    if (this.distance >= this.track.totalLength - 4) {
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

  private placeCarsAndCamera(nowSec: number, dt: number): void {
    const pSample = this.sampleTrackAtDistance(this.distance);
    const pWorld = pSample.pos.clone().addScaledVector(pSample.right, this.lateral);
    pWorld.y += 0.08;

    this.playerRig.root.position.copy(pWorld);
    const roadYaw = Math.atan2(pSample.tan.x, pSample.tan.z);
    // Visual slip angle looks dramatic & readable during drifts
    this.playerRig.root.rotation.y = roadYaw + this.driftAngle * 0.68;
    // Slight body roll into the drift
    this.playerRig.bodyGroup.rotation.z = -this.driftAngle * 0.14;
    this.playerRig.bodyGroup.rotation.x = this.nitroTimer > 0 ? -0.045 : 0;

    // Spin & steer wheels
    for (const w of this.playerRig.allWheels) {
      w.rotation.x += this.speedMs * dt * 2.4;
    }
    for (const fw of this.playerRig.frontWheels) {
      fw.rotation.y = -this.driftAngle * 0.55;
    }

    const exhaustPower =
      this.nitroTimer > 0 ? 1.0 : Math.abs(this.driftAngle) > 0.28 && this.speedMs > 25 ? 0.45 : 0;
    this.playerRig.setExhaustIntensity(exhaustPower, nowSec);

    // Rival car visual placement
    if (this.rivalRig) {
      const rSample = this.sampleTrackAtDistance(this.rivalDistance);
      const rWorld = rSample.pos.clone().addScaledVector(rSample.right, this.rivalLateral);
      rWorld.y += 0.08;
      this.rivalRig.root.position.copy(rWorld);
      const rYaw = Math.atan2(rSample.tan.x, rSample.tan.z);
      this.rivalRig.root.rotation.y = rYaw + Math.max(-0.45, Math.min(0.45, rSample.curvature * 24));
      for (const w of this.rivalRig.allWheels) {
        w.rotation.x += this.rivalSpeedMs * dt * 2.4;
      }
      this.rivalRig.setExhaustIntensity(this.rivalSpeedMs > 38 ? 0.35 : 0, nowSec);
    }

    // Update smoke particles
    for (const s of this.smokeMeshes) {
      if (s.life > 0) {
        s.life -= dt;
        if (s.life <= 0) {
          s.mesh.visible = false;
        } else {
          s.mesh.position.x += s.vx * dt;
          s.mesh.position.y += s.vy * dt;
          s.mesh.position.z += s.vz * dt;
          const sc = 0.6 + (0.55 - s.life) * 2.6;
          s.mesh.scale.setScalar(sc);
        }
      }
    }

    // Smooth Chase Camera with speed/nitro FOV kick
    const camDist = this.nitroTimer > 0 ? 10.6 : 9.6;
    const camHeight = 4.1;
    const desiredCamPos = pWorld
      .clone()
      .addScaledVector(pSample.tan, -camDist)
      .addScaledVector(pSample.right, -this.driftAngle * 1.4);
    desiredCamPos.y += camHeight;

    if (this.elapsedSec < 0.05 && this.countdownTimer > 2.9) {
      this.camera.position.copy(desiredCamPos);
    } else {
      this.camera.position.lerp(desiredCamPos, Math.min(1, dt * 8.5));
    }

    const lookTarget = pWorld.clone().addScaledVector(pSample.tan, 14);
    lookTarget.y += 1.4;
    this.camera.lookAt(lookTarget);

    const targetFov = this.nitroTimer > 0 ? 78 : 62 + Math.min(10, (this.speedMs * 3.6) / 22);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }
  }

  private emitHud(): void {
    const progress = Math.min(1, Math.max(0, this.distance / this.track.totalLength));
    const rivalProgress = Math.min(1, Math.max(0, this.rivalDistance / this.track.totalLength));
    const kmh = Math.round(this.speedMs * 3.6);
    const gear = Math.min(6, Math.max(1, Math.floor(kmh / 32) + 1));
    const rpmRatio = Math.min(1, ((kmh % 32) / 32) * 0.72 + (kmh > 2 ? 0.28 : 0.08));
    const driftDeg = Math.round((this.driftAngle * 180) / Math.PI);

    // Expire exit boost banner after 1.3s
    if (this.exitBoostBanner && performance.now() - this.exitBoostBanner.timestamp > 1300) {
      this.exitBoostBanner = null;
    }

    const rank = this.rivalRig ? (this.distance >= this.rivalDistance ? 1 : 2) : 1;

    this.callbacks.onHudUpdate({
      speedKmh: kmh,
      gear,
      rpmRatio,
      nitro: this.nitro,
      isNitroActive: this.nitroTimer > 0,
      driftAngleDeg: driftDeg,
      isDrifting: Math.abs(this.driftAngle) > 0.16 && this.speedMs > 14,
      countersteerWarning: Math.abs(this.driftAngle) > 0.66,
      exitBoostBanner: this.exitBoostBanner,
      elapsedSec: this.elapsedSec,
      progress,
      rank,
      totalRacers: this.rivalRig ? 2 : 1,
      rivalProgress,
      paceNote: this.track.getPaceNoteAt(progress),
      resetCooldown: this.resetCooldown,
      fps: this.currentFps,
      finished: this.finished,
      finishTimeSec: this.finishTimeSec,
      rivalFinishTimeSec: this.rivalFinishTime,
      countdown: Math.ceil(this.countdownTimer),
      wallImpactText: this.wallImpactText,
      playerMinimapPos: {
        x: this.playerRig.root.position.x,
        z: this.playerRig.root.position.z,
      },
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
      this.placeCarsAndCamera(nowMs / 1000, dt);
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
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.renderer.dispose();
  }
}
