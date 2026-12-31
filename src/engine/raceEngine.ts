import * as THREE from 'three';
import {
  AutomotiveEnvironmentHandle,
  configureAutomotiveRenderer,
  setupAutomotiveEnvironment,
} from '../cars/automotiveEnvironment';
import { buildClassicCarRig, ClassicCarRig, WheelSlotKey } from '../cars/carRigBuilder';
import { CLASSIC_CARS, getCarById } from '../data/cars';
import { getFlameById, getLiveryById } from '../data/customization';
import { CameraMode, QualityMode, RaceConfig, RaceHudState } from '../types/game';
import { audioSynth } from './audioSynth';
import {
  buildTrack,
  BuiltTrack,
  getSkyAndLightPreset,
} from './trackGenerator';
import { PhysicsStepOutput, VehicleDynamics, VehicleTuning } from './vehiclePhysics';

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

const WHEEL_ORDER: WheelSlotKey[] = ['fl', 'fr', 'rl', 'rr'];
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

export class RaceEngine {
  private container: HTMLElement;
  private config: RaceConfig;
  private quality: QualityMode;
  private plateText: string;
  private isNightOrWet: boolean;
  private callbacks: RaceTelemetryCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envHandle: AutomotiveEnvironmentHandle;
  private track: BuiltTrack;
  private playerRig: ClassicCarRig;
  private rivalRig: ClassicCarRig | null = null;

  // Vehicle Dynamics & Tuning
  private dynamics = new VehicleDynamics();
  private tuning: VehicleTuning;
  private lastDyn: PhysicsStepOutput | null = null;
  private backfireFlashTimer = 0;
  private wheelSpinAngle = 0;
  private rivalWheelSpinAngle = 0;

  // Pre-allocated Math Objects (kept strictly outside requestAnimationFrame to prevent GC spikes)
  private readonly _chassisQuat = new THREE.Quaternion();
  private readonly _rivalQuat = new THREE.Quaternion();
  private readonly _wheelSteerQuat = new THREE.Quaternion();
  private readonly _wheelSpinQuat = new THREE.Quaternion();
  private readonly _rivalSpinQuat = new THREE.Quaternion();
  private readonly _projPos = new THREE.Vector3();
  private readonly _projTan = new THREE.Vector3();
  private readonly _projRight = new THREE.Vector3();
  private readonly _samplePos = new THREE.Vector3();
  private readonly _sampleTan = new THREE.Vector3();
  private readonly _sampleRight = new THREE.Vector3();
  private readonly _clampedPos = new THREE.Vector3();
  private readonly _vfxPos = new THREE.Vector3();
  private readonly _rivalWorldPos = new THREE.Vector3();
  private readonly _camDesiredPos = new THREE.Vector3();
  private readonly _camLookTarget = new THREE.Vector3();
  private readonly _shakeOffset = new THREE.Vector3();

  // Dynamic VFX Pools:
  // 1) Tire Smoke / Rain Water Spray
  private smokePool: Array<{ mesh: THREE.Mesh; life: number; maxLife: number; vx: number; vy: number; vz: number }> = [];
  private smokeGeo: THREE.SphereGeometry;
  private smokeMat: THREE.MeshBasicMaterial;

  // 2) Persistent Dual Black Drift Skidmarks & Amber Brake Heat Marks
  private skidMeshes: THREE.Mesh[] = [];
  private skidCursor = 0;
  private skidGeo: THREE.PlaneGeometry;
  private skidDriftMat: THREE.MeshBasicMaterial;
  private skidHeatMat: THREE.MeshBasicMaterial;
  private skidAccum = 0;

  // 3) Guardrail Chips & Kerb Grass/Gravel Debris
  private chipPool: Array<{ mesh: THREE.Mesh; life: number; vx: number; vy: number; vz: number; rx: number; ry: number }> = [];
  private chipGeo: THREE.BoxGeometry;
  private chipWallMat: THREE.MeshBasicMaterial;
  private chipGrassMat: THREE.MeshBasicMaterial;

  // 4) 3D Falling Rain Streaks (in Rain mode)
  private rainGroup: THREE.Group | null = null;
  private rainDrops: THREE.Mesh[] = [];
  private rainGeo: THREE.BoxGeometry | null = null;
  private rainMat: THREE.MeshBasicMaterial | null = null;

  // 5) 3D Slipstream Wind Ribbons (attached to car rig when drafting behind AI!)
  private slipstreamLines: THREE.Mesh[] = [];
  private slipstreamMat: THREE.MeshBasicMaterial;
  private slipstreamActive = false;

  // Controls
  private steerLeft = false;
  private steerRight = false;
  private brakePressed = false;
  private nitroRequested = false;
  private cameraMode: CameraMode = 'chase';
  private wheelDebugEnabled = false;

  // Camera Dynamic Lag, Brake Pitch & Curb/Impact Shake State
  private camLagDist = 0; // Spring-damped longitudinal lag (+ when accelerating, - when braking!)
  private camBrakePitch = 0; // Smooth forward pitch dip on hard braking
  private camShakeIntensity = 0; // Decaying restrained camera shake on curb/wall contact

  // World-Space Position & Heading State
  private posX = 0;
  private posY = 0;
  private posZ = 0;
  private sIdx = 2;
  private trackProgress = 0;
  private carYaw = 0;
  private velYaw = 0;
  private camYaw = 0;
  private driftHoldTime = 0;
  private peakDriftRad = 0;
  private wasSustainedDrift = false;
  private nitro = 0.65;
  private nitroTimer = 0;
  private nitroChargeRate: number;
  private resetCooldown = 0;
  private wallImpactCooldown = 0;
  private wallImpactText: string | null = null;
  private wallImpactTextTimer = 0;
  private exitBoostBanner: RaceHudState['exitBoostBanner'] = null;
  private lastWallProximity = 0;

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

  // Loop metrics
  private rafId: number | null = null;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundResize: () => void;

  private computeTuningForCar(carId: string): VehicleTuning {
    const car = getCarById(carId);
    const up = this.config.upgrades;
    const baseTopKmh = 148 + (car.stats.topSpeed - 100) * 1.95;
    const topKmh = baseTopKmh * (1 + up.engine * 0.009);
    const massKg = 1240 * (1 + up.frame * 0.03);
    return {
      maxSpeedMs: topKmh / 3.6,
      baseTorqueN: massKg * (13.8 + (car.stats.accel - 100) * 0.42) * (1 + up.engine * 0.025),
      cornerGrip: (1.02 + (car.stats.cornering - 100) * 0.015) * (1 + up.tires * 0.022),
      driftDragFactor: Math.max(0.05, 0.16 * (1 - up.tires * 0.04)),
      nitroBoostMs: (38 / 3.6) * (1 + up.engine * 0.02),
      driftResponse: 1.0 + up.suspension * 0.04,
      wallPenaltyMult: Math.max(0.55, 1.0 - up.underbody * 0.045),
      massKg,
    };
  }

  constructor(
    container: HTMLElement,
    config: RaceConfig,
    quality: QualityMode,
    plateText: string,
    callbacks: RaceTelemetryCallbacks
  ) {
    this.container = container;
    this.config = { ...config };
    this.quality = quality;
    this.plateText = plateText;
    this.callbacks = callbacks;

    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debugWheels')) {
      this.wheelDebugEnabled = true;
    }

    const isWet = config.weather === 'rain';
    const car = getCarById(config.carId);
    const up = config.upgrades;

    this.tuning = this.computeTuningForCar(config.carId);
    this.nitroChargeRate = 0.28 * (1 + up.tires * 0.025);

    // WebGL Renderer configured for realistic automotive rendering (SRGB, ACESFilmic 1.05, PCFSoftShadowMap)
    this.renderer = new THREE.WebGLRenderer({
      antialias: quality === 'ultra',
      powerPreference: quality === 'ultra' ? 'high-performance' : 'low-power',
    });
    this.renderer.setPixelRatio(quality === 'ultra' ? Math.min(window.devicePixelRatio, 1.75) : 1.0);
    this.renderer.setSize(container.clientWidth || 800, container.clientHeight || 450);
    configureAutomotiveRenderer(this.renderer, isWet ? 1.02 : 1.05);
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // Scene, One-Time PMREM Environment (public/env/track.hdr or RoomEnvironment fallback), Lighting & Fog
    this.scene = new THREE.Scene();
    const skyPreset = getSkyAndLightPreset(config.timeOfDay, config.map.defaultTime);
    this.isNightOrWet = skyPreset.isNight || isWet;
    this.scene.background = isWet ? skyPreset.sky.clone().multiplyScalar(0.75) : skyPreset.sky;
    this.scene.fog = new THREE.Fog(
      isWet ? skyPreset.fog.clone().multiplyScalar(0.78).getHex() : skyPreset.fog.getHex(),
      isWet ? 120 : 180,
      quality === 'ultra' ? (isWet ? 620 : 920) : 540
    );
    this.envHandle = setupAutomotiveEnvironment(this.renderer, this.scene);

    this.camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || 800) / Math.max(1, container.clientHeight || 450),
      0.25,
      2400
    );

    const hemi = new THREE.HemisphereLight(
      skyPreset.hemiSky,
      skyPreset.hemiGround,
      isWet ? skyPreset.hemiIntensity * 0.85 : skyPreset.hemiIntensity
    );
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(
      skyPreset.sunColor,
      isWet ? skyPreset.sunIntensity * 0.72 : skyPreset.sunIntensity
    );
    sun.position.set(160, 260, 120);
    this.scene.add(sun);

    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.48);
    fillLight.position.set(-140, 110, -120);
    this.scene.add(fillLight);

    // Build Track (pass wet flag for mirror rain puddles!)
    this.track = buildTrack(config.map, config.direction, config.timeOfDay, quality === 'eco', isWet);
    this.scene.add(this.track.group);

    // Build Player & Rival Classic Car Rigs via carRigBuilder
    const livery = getLiveryById(config.liveryId);
    const flame = getFlameById(config.flameId);
    this.playerRig = buildClassicCarRig(car, livery, flame, plateText, this.isNightOrWet);
    this.scene.add(this.playerRig.root);

    // Attach 3D Slipstream Wind Ribbons to Player Car
    this.slipstreamMat = new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const slipOffsets: Array<[number, number, number]> = [
      [-1.08, 0.85, 0.2],
      [1.08, 0.85, 0.2],
      [-0.72, 1.48, -0.3],
      [0.72, 1.48, -0.3],
    ];
    for (const [sx, sy, sz] of slipOffsets) {
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 4.6), this.slipstreamMat);
      ribbon.position.set(sx, sy, sz);
      ribbon.visible = false;
      this.playerRig.root.add(ribbon);
      this.slipstreamLines.push(ribbon);
    }

    if (config.mode === 'solo') {
      const rivalPool = CLASSIC_CARS.filter((c) => c.id !== car.id);
      const rivalCar = rivalPool[(config.aiLevel - 1) % Math.max(1, rivalPool.length)] ?? CLASSIC_CARS[0];
      this.rivalRig = buildClassicCarRig(
        rivalCar,
        getLiveryById('stock-clean'),
        getFlameById('flame-blue'),
        `AI-LV${config.aiLevel}`,
        isWet
      );
      this.scene.add(this.rivalRig.root);
    }

    // Initialize Player Position & Heading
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

    // VFX Pool 1: Tire Smoke / Rain Water Spray
    this.smokeGeo = new THREE.SphereGeometry(isWet ? 0.28 : 0.32, 7, 6);
    this.smokeMat = new THREE.MeshBasicMaterial({
      color: isWet ? '#bae6fd' : '#e5e7eb',
      transparent: true,
      opacity: isWet ? 0.32 : 0.26,
      depthWrite: false,
    });
    const smokeCount = quality === 'ultra' ? 48 : 22;
    for (let i = 0; i < smokeCount; i++) {
      const mesh = new THREE.Mesh(this.smokeGeo, this.smokeMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.smokePool.push({ mesh, life: 0, maxLife: 0.6, vx: 0, vy: 0, vz: 0 });
    }

    // VFX Pool 2: Dual Skidmarks (Drift Black + Brake Heat Dark-Amber)
    this.skidGeo = new THREE.PlaneGeometry(0.32, 1.35);
    this.skidGeo.rotateX(-Math.PI / 2);
    this.skidDriftMat = new THREE.MeshBasicMaterial({
      color: '#0b0c0e',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.skidHeatMat = new THREE.MeshBasicMaterial({
      color: '#7c2d12',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const skidCount = quality === 'ultra' ? 240 : 120;
    for (let i = 0; i < skidCount; i++) {
      const m = new THREE.Mesh(this.skidGeo, this.skidDriftMat);
      m.visible = false;
      this.scene.add(m);
      this.skidMeshes.push(m);
    }

    // VFX Pool 3: Wall Chips & Kerb Grass/Gravel Debris
    this.chipGeo = new THREE.BoxGeometry(0.24, 0.08, 0.36);
    this.chipWallMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
    this.chipGrassMat = new THREE.MeshBasicMaterial({ color: '#4d7c0f' });
    for (let i = 0; i < 32; i++) {
      const mesh = new THREE.Mesh(this.chipGeo, this.chipWallMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.chipPool.push({ mesh, life: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0 });
    }

    // VFX Pool 4: 3D Falling Rain Streaks when weather === 'rain'
    if (isWet) {
      this.rainGroup = new THREE.Group();
      this.rainGeo = new THREE.BoxGeometry(0.03, 1.8, 0.03);
      this.rainMat = new THREE.MeshBasicMaterial({
        color: '#e0f2fe',
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const dropCount = quality === 'ultra' ? 140 : 65;
      for (let i = 0; i < dropCount; i++) {
        const drop = new THREE.Mesh(this.rainGeo, this.rainMat);
        drop.position.set((Math.random() - 0.5) * 44, Math.random() * 22, (Math.random() - 0.5) * 44);
        this.rainGroup.add(drop);
        this.rainDrops.push(drop);
      }
      this.scene.add(this.rainGroup);
    }

    // Input Listeners
    this.boundKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.steerLeft = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.steerRight = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        this.brakePressed = true;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        this.triggerNitro();
      }
      if (e.code === 'KeyC') this.toggleCamera();
      if (e.code === 'KeyR') this.resetCar();
      if (e.code === 'KeyG') this.toggleWheelDebug();
    };
    this.boundKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.steerLeft = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.steerRight = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.brakePressed = false;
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

  public setTouchBrake(pressed: boolean): void {
    this.brakePressed = pressed;
  }

  public toggleCamera(): void {
    this.cameraMode = this.cameraMode === 'chase' ? 'cockpit' : 'chase';
  }

  /** Step 6: Toggle wheel-to-chassis alignment debug readout (key 'G' or ?debugWheels=1) */
  public toggleWheelDebug(): void {
    this.wheelDebugEnabled = !this.wheelDebugEnabled;
    if (this.wheelDebugEnabled) {
      const coords = this.playerRig.getWheelWorldPositionsRelativeToChassis();
      console.info(
        `[WheelDebug] ${this.playerRig.car.label} (${this.playerRig.source}) wheel offsets relative to chassis origin (m):`,
        coords
      );
    }
  }

  /**
   * Step 4: Live car switcher inside the race.
   * Properly disposes previous car rig geometries/materials/textures to prevent WebGL memory leaks,
   * swaps the active rig from carRigBuilder, updates tuning, and preserves track position cleanly.
   */
  public switchCar(carId: string): void {
    if (this.disposed || this.config.carId === carId) return;
    const nextCar = getCarById(carId);
    this.config.carId = nextCar.id;
    this.tuning = this.computeTuningForCar(nextCar.id);

    // Detach slipstream ribbons before disposing previous car rig
    for (const ribbon of this.slipstreamLines) {
      this.playerRig.root.remove(ribbon);
    }
    this.scene.remove(this.playerRig.root);
    this.playerRig.dispose();

    const livery = getLiveryById(this.config.liveryId);
    const flame = getFlameById(this.config.flameId);
    this.playerRig = buildClassicCarRig(nextCar, livery, flame, this.plateText, this.isNightOrWet);
    this.scene.add(this.playerRig.root);

    for (const ribbon of this.slipstreamLines) {
      this.playerRig.root.add(ribbon);
    }

    // Place switched car cleanly at current track position & orientation
    this.playerRig.root.position.set(this.posX, this.posY + 0.04, this.posZ);
    this._chassisQuat.setFromAxisAngle(Y_AXIS, this.carYaw);
    this.playerRig.root.quaternion.copy(this._chassisQuat);

    this.wallImpactText = `🏎️ 已切換：${nextCar.label}`;
    this.wallImpactTextTimer = 1.4;
    if (this.wheelDebugEnabled) {
      console.info(
        `[WheelDebug] Switched to ${nextCar.label} (${this.playerRig.source}):`,
        this.playerRig.getWheelWorldPositionsRelativeToChassis()
      );
    }
    this.emitHud();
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
    this.dynamics.reset();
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

    const i0 = Math.min(samples.length - 2, bestIdx);
    const s0 = samples[i0];
    const s1 = samples[i0 + 1];
    const segX = s1.position.x - s0.position.x;
    const segZ = s1.position.z - s0.position.z;
    const segLenSq = Math.max(0.001, segX * segX + segZ * segZ);
    const frac = Math.max(0, Math.min(1, ((x - s0.position.x) * segX + (z - s0.position.z) * segZ) / segLenSq));

    this._projPos.lerpVectors(s0.position, s1.position, frac);
    this._projTan.lerpVectors(s0.tangent, s1.tangent, frac).normalize();
    this._projRight.lerpVectors(s0.right, s1.right, frac).normalize();
    const distAlong = s0.distance + frac * (s1.distance - s0.distance);
    const lateral = (x - this._projPos.x) * this._projRight.x + (z - this._projPos.z) * this._projRight.z;
    const roadYaw = Math.atan2(this._projTan.x, this._projTan.z);

    return {
      pos: this._projPos,
      tan: this._projTan,
      right: this._projRight,
      lateral,
      distAlong,
      roadYaw,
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

    this._samplePos.lerpVectors(s0.position, s1.position, frac);
    this._sampleTan.lerpVectors(s0.tangent, s1.tangent, frac).normalize();
    this._sampleRight.lerpVectors(s0.right, s1.right, frac).normalize();
    const curvature = s0.curvature * (1 - frac) + s1.curvature * frac;
    return {
      pos: this._samplePos,
      tan: this._sampleTan,
      right: this._sampleRight,
      curvature,
      u,
    };
  }

  private spawnSmokeOrSpray(worldPos: THREE.Vector3, isSpray: boolean): void {
    const slot = this.smokePool.find((s) => s.life <= 0);
    if (!slot) return;
    slot.life = isSpray ? 0.38 : 0.6;
    slot.maxLife = slot.life;
    slot.mesh.visible = true;
    slot.mesh.position.copy(worldPos);
    slot.mesh.scale.setScalar(isSpray ? 0.45 : 0.52);
    slot.vx = (Math.random() - 0.5) * (isSpray ? 3.5 : 2.2);
    slot.vy = isSpray ? 2.4 + Math.random() * 1.6 : 1.1 + Math.random() * 1.0;
    slot.vz = (Math.random() - 0.5) * (isSpray ? 3.5 : 2.2);
  }

  private stampSkidPair(cx: number, cy: number, cz: number, yaw: number, isBrakeHeat = false): void {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = -fz;
    const rz = fx;
    for (const side of [-0.82, 0.82]) {
      const m = this.skidMeshes[this.skidCursor];
      this.skidCursor = (this.skidCursor + 1) % this.skidMeshes.length;
      m.material = isBrakeHeat ? this.skidHeatMat : this.skidDriftMat;
      m.visible = true;
      m.position.set(cx - fx * 1.35 + rx * side, cy + 0.06, cz - fz * 1.35 + rz * side);
      m.rotation.set(0, yaw, 0);
    }
  }

  private spawnDebris(worldPos: THREE.Vector3, count: number, isGrass = false): void {
    let spawned = 0;
    for (const c of this.chipPool) {
      if (c.life > 0) continue;
      c.life = isGrass ? 0.5 + Math.random() * 0.3 : 0.75 + Math.random() * 0.45;
      c.mesh.material = isGrass ? this.chipGrassMat : this.chipWallMat;
      c.mesh.visible = true;
      c.mesh.position.copy(worldPos);
      c.mesh.position.y += isGrass ? 0.25 : 0.65;
      c.vx = (Math.random() - 0.5) * (isGrass ? 7 : 14);
      c.vy = isGrass ? 2.8 + Math.random() * 3.5 : 4.5 + Math.random() * 6;
      c.vz = (Math.random() - 0.5) * (isGrass ? 7 : 14);
      c.rx = (Math.random() - 0.5) * 14;
      c.ry = (Math.random() - 0.5) * 14;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private stepPhysics(dt: number, nowSec: number): void {
    const isWet = this.config.weather === 'rain';

    if (this.countdownTimer > 0) {
      this.countdownTimer = Math.max(0, this.countdownTimer - dt);
      const cInt = Math.ceil(this.countdownTimer);
      if (cInt < this.lastCountdownInt) {
        this.lastCountdownInt = cInt;
        audioSynth.playBeep(cInt === 0);
      }
      audioSynth.updateEngine({
        rpmRatio: 0.14 + Math.sin(nowSec * 9) * 0.06,
        throttleLoad: 0.25,
        speedKmh: 0,
        tireSlip: 0,
        isNitro: false,
        onKerb: false,
        wallProximity: 0,
        cockpitCam: this.cameraMode === 'cockpit',
      });
      return;
    }

    if (this.finished) {
      this.dynamics.speedMs = Math.max(0, this.dynamics.speedMs - 20 * dt);
      this.posX += Math.sin(this.velYaw) * this.dynamics.speedMs * dt;
      this.posZ += Math.cos(this.velYaw) * this.dynamics.speedMs * dt;
      const proj = this.projectOntoTrack(this.posX, this.posZ);
      this.posY = proj.pos.y;
      audioSynth.updateEngine({
        rpmRatio: 0.12,
        throttleLoad: 0,
        speedKmh: this.dynamics.speedMs * 3.6,
        tireSlip: 0,
        isNitro: false,
        onKerb: false,
        wallProximity: 0,
        cockpitCam: this.cameraMode === 'cockpit',
      });
      return;
    }

    this.elapsedSec += dt;
    if (this.resetCooldown > 0) this.resetCooldown = Math.max(0, this.resetCooldown - dt);
    if (this.wallImpactCooldown > 0) this.wallImpactCooldown = Math.max(0, this.wallImpactCooldown - dt);
    if (this.backfireFlashTimer > 0) this.backfireFlashTimer = Math.max(0, this.backfireFlashTimer - dt);
    if (this.wallImpactTextTimer > 0) {
      this.wallImpactTextTimer -= dt;
      if (this.wallImpactTextTimer <= 0) this.wallImpactText = null;
    }

    const projBefore = this.projectOntoTrack(this.posX, this.posZ);

    // Steering & Brake Input (Demo autopilot also brakes slightly before hairpins!)
    let steer = 0;
    let brake = this.brakePressed ? 1.0 : 0.0;
    if (this.config.mode === 'demo') {
      const lookAhead = this.sampleTrackAtDistance(projBefore.distAlong + 28);
      const targetPt = lookAhead.pos.clone().addScaledVector(
        lookAhead.right,
        Math.sign(lookAhead.curvature) * (this.track.roadWidth * 0.14)
      );
      const desiredYaw = Math.atan2(targetPt.x - this.posX, targetPt.z - this.posZ);
      const yawErr = wrapAngle(desiredYaw - this.carYaw);
      steer = Math.max(-1, Math.min(1, -yawErr * 2.15));
      brake = Math.abs(lookAhead.curvature) > 0.015 && this.dynamics.speedMs > 30 ? 0.5 : 0;
      if (this.nitro >= 1.0 && Math.abs(yawErr) < 0.12 && brake === 0) {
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

    // Check Aerodynamic Slipstream / Draft behind AI Rival (6m..42m ahead & laterally aligned!)
    this.slipstreamActive = false;
    if (this.rivalRig && this.dynamics.speedMs > 22) {
      const distGap = this.rivalDistance - projBefore.distAlong;
      const latGap = Math.abs(this.rivalLateral - projBefore.lateral);
      if (distGap > 6 && distGap < 42 && latGap < 3.8) {
        this.slipstreamActive = true;
      }
    }

    // === RUN FULL SIM-ARCADE VEHICLE DYNAMICS STEP ===
    const dyn = this.dynamics.step(
      {
        dt,
        steer,
        throttle: brake > 0.15 ? 0 : 1,
        brake,
        nitroActive: isNitroActive,
        wetRoad: isWet,
        slipstreamActive: this.slipstreamActive,
        lateralOffset: projBefore.lateral,
        halfRoadWidth: this.track.roadWidth * 0.5,
        distanceAlong: projBefore.distAlong,
        carYaw: this.carYaw,
        velYaw: this.velYaw,
      },
      this.tuning
    );
    this.lastDyn = dyn;
    this.carYaw = dyn.carYaw;
    this.velYaw = dyn.velYaw;

    // Exhaust Backfire Trigger (pop-bang SFX + tailpipe flash!)
    if (dyn.backfireTriggered) {
      this.backfireFlashTimer = 0.16;
      audioSynth.playBackfire();
    }

    const absSlip = dyn.rearSlipAngle;
    const isDrifting = absSlip > 0.16 && dyn.speedMs > 15;

    // Sustained Drift -> Nitro Charge & Exit Boost!
    if (isDrifting) {
      if (this.driftHoldTime === 0) this.driftCount++;
      this.driftHoldTime += dt;
      if (absSlip > this.peakDriftRad) this.peakDriftRad = absSlip;
      if (this.driftHoldTime > 0.4 && this.peakDriftRad > 0.24) {
        this.wasSustainedDrift = true;
      }
      const speedBonus = Math.min(1.5, dyn.speedMs / 34);
      this.nitro = Math.min(2.0, this.nitro + this.nitroChargeRate * speedBonus * (absSlip / 0.42) * dt);
    } else {
      if (this.wasSustainedDrift && absSlip < 0.12 && this.wallImpactCooldown <= 0) {
        const isPerfect = this.driftHoldTime >= 0.9;
        const bonusKmh = isPerfect ? 12 : 6;
        this.dynamics.speedMs = Math.min(
          this.tuning.maxSpeedMs + this.tuning.nitroBoostMs + 4,
          this.dynamics.speedMs + bonusKmh / 3.6
        );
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

    // Move Car in World Space along Velocity Vector
    this.posX += Math.sin(this.velYaw) * this.dynamics.speedMs * dt;
    this.posZ += Math.cos(this.velYaw) * this.dynamics.speedMs * dt;

    // Project onto 3D Track & Resolve Guardrail Collisions
    const proj = this.projectOntoTrack(this.posX, this.posZ);
    this.posY = proj.pos.y;
    this.trackProgress = Math.min(1, Math.max(0, proj.distAlong / this.track.totalLength));

    const halfW = this.track.roadWidth * 0.5;
    // Wall proximity [0..1] drives real-time Convolver Reverb wall reflections!
    this.lastWallProximity = Math.max(0, Math.min(1, (Math.abs(proj.lateral) - (halfW - 4.2)) / 3.0));

    const halfLimit = halfW - 1.15;
    if (Math.abs(proj.lateral) > halfLimit) {
      const side = Math.sign(proj.lateral);
      this._clampedPos.copy(proj.pos).addScaledVector(proj.right, side * halfLimit);
      this.posX = this._clampedPos.x;
      this.posZ = this._clampedPos.z;

      const velRel = wrapAngle(this.velYaw - proj.roadYaw);
      const headingIntoWall = side * velRel < 0;
      const steeringAway = steer !== 0 && Math.sign(steer) === -side;

      if (headingIntoWall) {
        const impactAngle = Math.abs(velRel);
        const inwardYaw = wrapAngle(proj.roadYaw + side * 0.09);
        this.velYaw = lerpAngle(this.velYaw, inwardYaw, 0.85);
        if (!steeringAway) {
          this.carYaw = lerpAngle(this.carYaw, inwardYaw, 0.55);
          this.dynamics.yawRate *= 0.3;
        }

        if (this.wallImpactCooldown <= 0) {
          this._vfxPos.set(this.posX, this.posY, this.posZ);
          if (impactAngle < 0.24) {
            this.dynamics.speedMs *= 0.975;
            this.wallImpactText = '✨ 貼牆過彎';
            this.wallImpactTextTimer = 0.65;
            this.wallImpactCooldown = 0.45;
            this.camShakeIntensity = Math.max(this.camShakeIntensity, 0.08);
            this.spawnDebris(this._vfxPos, 3, false);
          } else if (impactAngle < 0.55) {
            this.dynamics.speedMs *= 1 - 0.16 * this.tuning.wallPenaltyMult;
            this.wallImpactText = '⚡ 輕擦護欄';
            this.wallImpactTextTimer = 0.75;
            this.wallImpactCooldown = 0.5;
            this.camShakeIntensity = Math.max(this.camShakeIntensity, 0.22);
            this.spawnDebris(this._vfxPos, 7, false);
            audioSynth.playImpact(false);
          } else {
            this.dynamics.speedMs *= 1 - 0.42 * this.tuning.wallPenaltyMult;
            this.wasSustainedDrift = false;
            this.wallImpactText = '💥 撞擊護欄減速！';
            this.wallImpactTextTimer = 0.95;
            this.wallImpactCooldown = 0.65;
            this.camShakeIntensity = Math.max(this.camShakeIntensity, 0.42);
            this.spawnDebris(this._vfxPos, 12, false);
            audioSynth.playImpact(true);
          }
        }
      }
    }

    // Prevent driving backwards
    const headingErr = Math.abs(wrapAngle(this.carYaw - proj.roadYaw));
    if (headingErr > 2.05) {
      this.carYaw = lerpAngle(this.carYaw, proj.roadYaw, dt * 4.5);
      this.velYaw = lerpAngle(this.velYaw, proj.roadYaw, dt * 4.5);
    }

    // Broken bridge speed check
    for (const h of this.config.map.hazards) {
      if (h.type === 'broken-bridge' && Math.abs(this.trackProgress - h.t) < 0.004 && this.wallImpactCooldown <= 0) {
        const kmh = this.dynamics.speedMs * 3.6;
        if (kmh >= (h.minSpeedKmh ?? 120)) {
          this.dynamics.speedMs += 4;
          this.wallImpactText = '🚀 飛躍斷橋成功！';
          this.wallImpactTextTimer = 1.1;
          this.wallImpactCooldown = 1.2;
          audioSynth.playExitBoost(true);
        } else {
          this.dynamics.speedMs *= 0.72;
          this.wallImpactText = `⚠️ 速度不足 ${h.minSpeedKmh ?? 120} km/h`;
          this.wallImpactTextTimer = 1.1;
          this.wallImpactCooldown = 1.2;
          this.camShakeIntensity = Math.max(this.camShakeIntensity, 0.3);
          audioSynth.playImpact(false);
        }
      }
    }

    // AI Rival Step
    if (this.rivalRig) {
      const rivalSample = this.sampleTrackAtDistance(this.rivalDistance + 20);
      const idealSpeed = this.track.totalLength / Math.max(30, this.config.map.targetTimeSec);
      const lvFactor = 0.85 + (this.config.aiLevel - 1) * 0.036;
      const curveSlow = 1 - Math.min(0.24, Math.abs(rivalSample.curvature) * 15);
      const gap = proj.distAlong - this.rivalDistance;
      const catchup = Math.max(-0.04, Math.min(0.06, gap * 0.0005));
      const desiredRivalSpeed = idealSpeed * (lvFactor + catchup) * curveSlow * (isWet ? 0.92 : 1.0);

      this.rivalSpeedMs += (desiredRivalSpeed - this.rivalSpeedMs) * Math.min(1, dt * 2.5);
      this.rivalDistance += this.rivalSpeedMs * dt;
      const targetLat = Math.sign(rivalSample.curvature) * (this.track.roadWidth * 0.2);
      this.rivalLateral += (targetLat - this.rivalLateral) * dt * 2.2;
      this.rivalSlip += (Math.max(-0.55, Math.min(0.55, rivalSample.curvature * 32)) - this.rivalSlip) * dt * 4.5;

      if (this.rivalDistance >= this.track.totalLength - 4 && this.rivalFinishTime === null) {
        this.rivalFinishTime = this.elapsedSec;
      }
    }

    // Dynamic Track VFX: Drift Skidmarks, Brake Heat Marks, Rain Water Spray & Kerb Grass/Gravel!
    this.skidAccum += dt;
    if ((isDrifting || dyn.heavyBraking) && this.skidAccum >= 0.035) {
      this.skidAccum = 0;
      this.stampSkidPair(this.posX, this.posY, this.posZ, this.carYaw, dyn.heavyBraking && !isDrifting);
      if (Math.random() < (this.quality === 'ultra' ? 0.85 : 0.45)) {
        this._vfxPos.set(this.posX, this.posY + 0.28, this.posZ);
        this.spawnSmokeOrSpray(this._vfxPos, isWet);
      }
    }
    // Rain tire water spray roosting behind car proportional to speed!
    if (isWet && this.dynamics.speedMs > 18 && Math.random() < (this.quality === 'ultra' ? 0.65 : 0.3)) {
      const fx = Math.sin(this.carYaw);
      const fz = Math.cos(this.carYaw);
      this._vfxPos.set(
        this.posX - fx * 1.9 + (Math.random() - 0.5) * 1.6,
        this.posY + 0.25,
        this.posZ - fz * 1.9
      );
      this.spawnSmokeOrSpray(this._vfxPos, true);
    }
    // Kerb grass/gravel debris + brief restrained curb rumble camera shake!
    if (dyn.onKerbAny && this.dynamics.speedMs > 14) {
      this.camShakeIntensity = Math.max(this.camShakeIntensity, Math.min(0.11, this.dynamics.speedMs * 0.0022));
      if (Math.random() < 0.38) {
        this._vfxPos.set(this.posX, this.posY, this.posZ);
        this.spawnDebris(this._vfxPos, 2, true);
      }
    }

    // Update 4-Layer Dynamic Motorsport Audio!
    const combinedSlip = Math.max(dyn.oversteerIntensity, dyn.understeerIntensity * 0.75, dyn.heavyBraking ? 0.55 : 0);
    audioSynth.updateEngine({
      rpmRatio: dyn.rpmRatio,
      throttleLoad: dyn.throttleLoad,
      speedKmh: this.dynamics.speedMs * 3.6,
      tireSlip: combinedSlip,
      isNitro: isNitroActive,
      onKerb: dyn.onKerbAny,
      wallProximity: this.lastWallProximity,
      cockpitCam: this.cameraMode === 'cockpit',
    });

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
    const dyn = this.lastDyn;
    const isCockpit = this.cameraMode === 'cockpit';

    // Step 4: Sync chassis position and quaternion every frame using pre-allocated math objects
    this.playerRig.root.position.set(this.posX, this.posY + 0.04, this.posZ);
    this._chassisQuat.setFromAxisAngle(Y_AXIS, this.carYaw);
    this.playerRig.root.quaternion.copy(this._chassisQuat);

    // Apply 4-Corner Independent Spring-Damper Chassis Heave, Pitch (Squat/Dive) & Roll!
    this.playerRig.bodyGroup.position.y = dyn ? dyn.heaveM : 0;
    this.playerRig.bodyGroup.rotation.x = dyn ? dyn.pitchRad : 0;
    this.playerRig.bodyGroup.rotation.z = dyn ? dyn.rollRad : 0;

    // Step 5: Smooth Brake & Reverse Taillight Emissive Feedback
    const brakeIntensity = this.brakePressed ? 1.0 : dyn && dyn.heavyBraking ? 0.85 : dyn && dyn.rearSlipAngle > 0.34 ? 0.45 : 0;
    const reverseIntensity = this.brakePressed && this.dynamics.speedMs < 0.8 ? 1.0 : 0;
    this.playerRig.setLights(brakeIntensity, reverseIntensity, dt);

    // Step 4: Sync all 4 neutral wheel pivot groups (suspension offset, front steering Y, rolling spin X)
    // All rotations use pre-allocated quaternions outside requestAnimationFrame (zero GC churn!)
    const steerVisual = (this.steerLeft ? 1 : 0) - (this.steerRight ? 1 : 0);
    this._wheelSteerQuat.setFromAxisAngle(Y_AXIS, steerVisual * 0.38);
    const avgRadius = this.playerRig.wheels.fl.radius || 0.35;
    this.wheelSpinAngle = (this.wheelSpinAngle + (this.dynamics.speedMs / avgRadius) * dt) % (Math.PI * 2);
    this._wheelSpinQuat.setFromAxisAngle(X_AXIS, this.wheelSpinAngle);

    for (let i = 0; i < WHEEL_ORDER.length; i++) {
      const key = WHEEL_ORDER[i];
      const slot = this.playerRig.wheels[key];
      const suspOffset = dyn ? dyn.wheelOffsets[i] * 0.65 : 0;
      slot.pivot.position.set(slot.baseLocalPos.x, slot.baseLocalPos.y + suspOffset, slot.baseLocalPos.z);
      if (i < 2) {
        slot.pivot.quaternion.copy(this._wheelSteerQuat);
      } else {
        slot.pivot.quaternion.identity();
      }
      slot.spinGroup.quaternion.copy(this._wheelSpinQuat);
    }

    // Exhaust flames: Nitro burst OR Shift Backfire Pop OR High-speed Drift!
    const exhaustPower =
      this.nitroTimer > 0
        ? 1.0
        : this.backfireFlashTimer > 0
        ? 0.92
        : dyn && dyn.rearSlipAngle > 0.3 && dyn.speedMs > 26
        ? 0.4
        : 0;
    this.playerRig.setExhaustIntensity(exhaustPower, nowSec);

    // Slipstream Wind Ribbons Animation
    for (let i = 0; i < this.slipstreamLines.length; i++) {
      const line = this.slipstreamLines[i];
      line.visible = this.slipstreamActive && !isCockpit;
      if (line.visible) {
        line.position.z = ((nowSec * 28 + i * 1.4) % 4.6) - 2.3;
      }
    }

    // Rival Car Placement (zero-GC pre-allocated vectors & quaternions)
    if (this.rivalRig) {
      const rSample = this.sampleTrackAtDistance(this.rivalDistance);
      this._rivalWorldPos.copy(rSample.pos).addScaledVector(rSample.right, this.rivalLateral);
      const rYaw = Math.atan2(rSample.tan.x, rSample.tan.z) + this.rivalSlip;
      this.rivalRig.root.position.set(this._rivalWorldPos.x, this._rivalWorldPos.y + 0.04, this._rivalWorldPos.z);
      this._rivalQuat.setFromAxisAngle(Y_AXIS, rYaw);
      this.rivalRig.root.quaternion.copy(this._rivalQuat);
      this.rivalRig.bodyGroup.rotation.z = this.rivalSlip * 0.14;
      this.rivalWheelSpinAngle = (this.rivalWheelSpinAngle + (this.rivalSpeedMs / 0.35) * dt) % (Math.PI * 2);
      this._rivalSpinQuat.setFromAxisAngle(X_AXIS, this.rivalWheelSpinAngle);
      for (const key of WHEEL_ORDER) {
        this.rivalRig.wheels[key].spinGroup.quaternion.copy(this._rivalSpinQuat);
      }
      this.rivalRig.setLights(Math.abs(this.rivalSlip) > 0.3 ? 0.7 : 0, 0, dt);
      this.rivalRig.setExhaustIntensity(this.rivalSpeedMs > 38 ? 0.32 : 0, nowSec);

      if (Math.abs(this.rivalSlip) > 0.2 && this.rivalSpeedMs > 18 && Math.random() < 0.35) {
        this.stampSkidPair(this._rivalWorldPos.x, this._rivalWorldPos.y, this._rivalWorldPos.z, rYaw, false);
        this._vfxPos.set(this._rivalWorldPos.x, this._rivalWorldPos.y + 0.3, this._rivalWorldPos.z);
        this.spawnSmokeOrSpray(this._vfxPos, this.config.weather === 'rain');
      }
    }

    // Update Smoke / Spray / Debris Pools
    for (const s of this.smokePool) {
      if (s.life > 0) {
        s.life -= dt;
        if (s.life <= 0) s.mesh.visible = false;
        else {
          s.mesh.position.x += s.vx * dt;
          s.mesh.position.y += s.vy * dt;
          s.mesh.position.z += s.vz * dt;
          const t = 1 - s.life / s.maxLife;
          s.mesh.scale.setScalar(0.5 + t * 2.1);
        }
      }
    }
    for (const c of this.chipPool) {
      if (c.life > 0) {
        c.life -= dt;
        if (c.life <= 0) c.mesh.visible = false;
        else {
          c.vy -= 18 * dt;
          c.mesh.position.x += c.vx * dt;
          c.mesh.position.y += c.vy * dt;
          c.mesh.position.z += c.vz * dt;
          c.mesh.rotation.x += c.rx * dt;
          c.mesh.rotation.y += c.ry * dt;
        }
      }
    }

    // Update 3D Falling Rain around Player
    if (this.rainGroup) {
      this.rainGroup.position.set(this.posX, this.posY, this.posZ);
      for (const drop of this.rainDrops) {
        drop.position.y -= 36 * dt;
        if (drop.position.y < 0) drop.position.y = 20 + Math.random() * 4;
      }
    }

    // === STEP 5: DYNAMIC CAMERA FEEL (Accel Lag, Hard-Braking Forward Pitch, Restrained Curb/Impact Shake & Clamped Speed FOV) ===
    const longG = dyn ? dyn.longitudinalG : 0;
    const targetLag = Math.max(-0.82, Math.min(1.12, longG * 0.7 + (this.nitroTimer > 0 ? 0.6 : 0)));
    this.camLagDist += (targetLag - this.camLagDist) * Math.min(1, dt * 6.5);

    const targetBrakePitch = this.brakePressed && this.dynamics.speedMs > 8 ? 0.24 : Math.max(0, -longG * 0.14);
    this.camBrakePitch += (targetBrakePitch - this.camBrakePitch) * Math.min(1, dt * 8.0);

    // Exponentially decay restrained camera shake
    this.camShakeIntensity *= Math.exp(-dt * 11);
    if (this.camShakeIntensity < 0.004) this.camShakeIntensity = 0;
    if (this.camShakeIntensity > 0) {
      this._shakeOffset.set(
        Math.sin(nowSec * 67) * this.camShakeIntensity * 0.28,
        Math.cos(nowSec * 83) * this.camShakeIntensity * 0.22,
        0
      );
    } else {
      this._shakeOffset.set(0, 0, 0);
    }

    if (isCockpit) {
      const fx = Math.sin(this.carYaw);
      const fz = Math.cos(this.carYaw);
      this._camDesiredPos.set(
        this.posX + fx * 0.32 + this._shakeOffset.x * 0.5,
        this.posY + 1.24 + (dyn ? dyn.heaveM * 0.9 : 0) + this._shakeOffset.y * 0.5,
        this.posZ + fz * 0.32
      );
      this.camera.position.copy(this._camDesiredPos);
      const lookPitchDrop = (dyn ? dyn.pitchRad * 6.5 : 0) + this.camBrakePitch * 1.4;
      this._camLookTarget.set(
        this.posX + fx * 24,
        this.posY + 1.18 - lookPitchDrop,
        this.posZ + fz * 24
      );
      this.camera.lookAt(this._camLookTarget);
      this.camera.rotation.z += dyn ? -dyn.rollRad * 0.45 : 0;
    } else {
      this.camYaw = snap ? this.velYaw : lerpAngle(this.camYaw, this.velYaw, dt * 4.8);
      const camDist = 5.65 + this.camLagDist;
      const camHeight = 2.34 - Math.max(-0.16, Math.min(0.18, longG * 0.14)) - this.camBrakePitch * 0.32;
      this._camDesiredPos.set(
        this.posX - Math.sin(this.camYaw) * camDist + this._shakeOffset.x,
        this.posY + camHeight + this._shakeOffset.y,
        this.posZ - Math.cos(this.camYaw) * camDist
      );
      if (snap) this.camera.position.copy(this._camDesiredPos);
      else this.camera.position.lerp(this._camDesiredPos, Math.min(1, dt * 11));

      this._camLookTarget.set(
        this.posX + Math.sin(this.camYaw) * 14,
        this.posY + 1.12 - this.camBrakePitch * 0.55,
        this.posZ + Math.cos(this.camYaw) * 14
      );
      this.camera.lookAt(this._camLookTarget);
    }

    // Subtle speed-based FOV expansion clamped safely so perspective never distorts
    const kmh = this.dynamics.speedMs * 3.6;
    const baseFov = isCockpit ? 64 : 56;
    const maxFov = isCockpit ? 78 : 74;
    const rawTargetFov =
      baseFov +
      Math.min(11, (kmh / 185) * 11) +
      (this.nitroTimer > 0 ? 5.5 : 0) +
      (this.slipstreamActive ? 2.5 : 0);
    const clampedFov = Math.max(baseFov, Math.min(maxFov, rawTargetFov));
    if (Math.abs(this.camera.fov - clampedFov) > 0.08) {
      this.camera.fov += (clampedFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }
  }

  private emitHud(): void {
    const rivalProgress = Math.min(1, Math.max(0, this.rivalDistance / this.track.totalLength));
    const dyn = this.lastDyn;
    const kmh = Math.round(this.dynamics.speedMs * 3.6);
    const slipRad = wrapAngle(this.carYaw - this.velYaw);
    const driftDeg = Math.round((slipRad * 180) / Math.PI);

    if (this.exitBoostBanner && performance.now() - this.exitBoostBanner.timestamp > 1300) {
      this.exitBoostBanner = null;
    }

    const rank = this.rivalRig ? (this.trackProgress >= rivalProgress ? 1 : 2) : 1;

    this.callbacks.onHudUpdate({
      speedKmh: kmh,
      gear: dyn?.gear ?? 1,
      rpm: dyn?.rpm ?? 1150,
      rpmRatio: dyn?.rpmRatio ?? 0.08,
      nitro: this.nitro,
      isNitroActive: this.nitroTimer > 0,
      driftAngleDeg: driftDeg,
      isDrifting: Math.abs(slipRad) > 0.16 && this.dynamics.speedMs > 15,
      countersteerWarning: Math.abs(slipRad) > 0.62,
      understeerWarning: (dyn?.understeerIntensity ?? 0) > 0.55,
      slipstreamActive: this.slipstreamActive,
      weightFrontRatio: dyn?.weightFrontRatio ?? 0.5,
      cameraMode: this.cameraMode,
      weather: this.config.weather,
      isBraking: this.brakePressed,
      activeCarId: this.playerRig.car.id,
      activeCarLabel: this.playerRig.car.label,
      wheelDebug: this.wheelDebugEnabled ? this.playerRig.getWheelWorldPositionsRelativeToChassis() : null,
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
    this.envHandle.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.skidGeo.dispose();
    this.skidDriftMat.dispose();
    this.skidHeatMat.dispose();
    this.chipGeo.dispose();
    this.chipWallMat.dispose();
    this.chipGrassMat.dispose();
    this.rainGeo?.dispose();
    this.rainMat?.dispose();
    this.slipstreamMat.dispose();
    this.renderer.dispose();
  }
}
