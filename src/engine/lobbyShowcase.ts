import * as THREE from 'three';
import { getCarById } from '../data/cars';
import { getFlameById, getLiveryById } from '../data/customization';
import { QualityMode } from '../types/game';
import { buildCarRig, CarRig } from './carBuilder';
import { buildRichEnvironmentMap } from './pbrTextures';

/**
 * Interactive 3D rotating showroom turntable used in the Lobby & Garage
 * so players can admire their car, liveries, and exhaust flames in real time.
 */
export class LobbyShowcase {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envTex: THREE.Texture;
  private carRig: CarRig | null = null;
  private turntable: THREE.Group;
  private rafId: number | null = null;
  private disposed = false;
  private angle = 0.55;
  private dragging = false;
  private lastX = 0;
  private previewFlame = false;

  private boundResize: () => void;
  private boundDown: (e: PointerEvent) => void;
  private boundMove: (e: PointerEvent) => void;
  private boundUp: () => void;

  constructor(container: HTMLElement, quality: QualityMode) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: quality === 'ultra',
      alpha: true,
      powerPreference: quality === 'ultra' ? 'high-performance' : 'low-power',
    });
    this.renderer.setPixelRatio(quality === 'ultra' ? Math.min(window.devicePixelRatio, 1.5) : 1);
    this.renderer.setSize(container.clientWidth || 640, container.clientHeight || 360);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.envTex = buildRichEnvironmentMap(this.renderer, 'studio');
    this.scene.environment = this.envTex;
    this.camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 360),
      0.1,
      100
    );
    this.camera.position.set(0, 2.05, 6.4);
    this.camera.lookAt(0, 0.68, 0);

    // Showroom studio lighting
    this.scene.add(new THREE.HemisphereLight('#93c5fd', '#1e1b4b', 1.05));
    const keyLight = new THREE.DirectionalLight('#fff7ed', 1.8);
    keyLight.position.set(6, 10, 8);
    this.scene.add(keyLight);

    const rimLight = new THREE.PointLight('#ff3d68', 4.5, 18);
    rimLight.position.set(-5, 3, -5);
    this.scene.add(rimLight);

    const cyanRim = new THREE.PointLight('#38bdf8', 4.0, 18);
    cyanRim.position.set(5, 2.5, -4);
    this.scene.add(cyanRim);

    // Glowing neon showroom pedestal
    this.turntable = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.65, 0.25, 48),
      new THREE.MeshStandardMaterial({ color: '#18181b', metalness: 0.7, roughness: 0.25 })
    );
    base.position.y = -0.14;
    this.turntable.add(base);

    const neonRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.45, 0.05, 10, 64),
      new THREE.MeshBasicMaterial({ color: '#ff3d68' })
    );
    neonRing.rotation.x = Math.PI / 2;
    neonRing.position.y = 0;
    this.turntable.add(neonRing);

    const grid = new THREE.GridHelper(24, 24, '#334155', '#1e293b');
    grid.position.y = -0.26;
    this.scene.add(grid);
    this.scene.add(this.turntable);

    this.boundResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || 640;
      const h = this.container.clientHeight || 360;
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    this.boundDown = (e: PointerEvent) => {
      this.dragging = true;
      this.lastX = e.clientX;
    };
    this.boundMove = (e: PointerEvent) => {
      if (!this.dragging) return;
      this.angle += (e.clientX - this.lastX) * 0.01;
      this.lastX = e.clientX;
    };
    this.boundUp = () => {
      this.dragging = false;
    };

    window.addEventListener('resize', this.boundResize);
    this.renderer.domElement.addEventListener('pointerdown', this.boundDown);
    window.addEventListener('pointermove', this.boundMove);
    window.addEventListener('pointerup', this.boundUp);

    this.loop(performance.now());
  }

  public setCar(carId: string, liveryId: string, flameId: string, plate = 'KGF-0000', showFlame = false): void {
    this.previewFlame = showFlame;
    if (this.carRig) {
      this.turntable.remove(this.carRig.root);
      this.carRig.dispose();
    }
    const car = getCarById(carId);
    const livery = getLiveryById(liveryId);
    const flame = getFlameById(flameId);
    this.carRig = buildCarRig(car, livery, flame, plate);
    this.turntable.add(this.carRig.root);
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    if (!this.dragging) {
      this.angle += 0.0045;
    }
    this.turntable.rotation.y = this.angle;
    if (this.carRig) {
      this.carRig.setExhaustIntensity(this.previewFlame ? 0.95 : 0.22, now / 1000);
    }
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.boundResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.boundDown);
    window.removeEventListener('pointermove', this.boundMove);
    window.removeEventListener('pointerup', this.boundUp);
    this.carRig?.dispose();
    this.envTex.dispose();
    this.renderer.dispose();
  }
}
