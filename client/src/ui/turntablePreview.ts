/**
 * Lightweight, disposable Three.js 3D Car Turntable Preview for the Pre-Race Paddock.
 *
 * - Renders the actual low-poly car rig from `client/src/models` on a sunlit
 *   asphalt/timber plinth with bay lines & a mini orange VicRoads witch's hat.
 * - MacBook Neo budget friendly: dpr <= 1.5, zero post-processing, zero shadow maps,
 *   and completely halts its RAF loop when `pause()` is called during races.
 */

import * as THREE from "three";
import { getCarById, type CarColorId, type CarId } from "@dbr/shared";
import {
  createCommodore2006,
  createFalconUte,
  createFestiva,
  createHilux,
  createI30,
  createMx5,
  createSubaruXv,
  type CarRig,
} from "../models/index.js";

function buildCarRig(carId: CarId, colorId?: CarColorId): CarRig {
  switch (carId) {
    case "mx5_nd":
      return createMx5(colorId);
    case "subaru_xv":
      return createSubaruXv(colorId);
    case "commodore_2006":
      return createCommodore2006(colorId);
    case "hilux_2020":
      return createHilux(colorId);
    case "falcon_2012":
      return createFalconUte(colorId);
    case "festiva_1999":
      return createFestiva(colorId);
    case "i30_2015":
      return createI30(colorId);
    default:
      return createMx5(colorId);
  }
}

function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        for (const m of mesh.material) materials.add(m);
      } else {
        materials.add(mesh.material);
      }
    }
  });

  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
}

export interface CarTurntableOptions {
  carId?: CarId;
  colorId?: CarColorId;
}

export class CarTurntablePreview {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly turntableGroup: THREE.Group;
  private readonly carMount: THREE.Group;

  private carRig: CarRig | null = null;
  private currentCarId: CarId | null = null;
  private currentColorId: CarColorId | undefined;

  private running = false;
  private disposed = false;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedSec = 0;

  // Orbit & inertia state
  private orbitYaw = 0.62;
  private orbitPitch = 0.34;
  private yawVelocity = 0;
  private dragging = false;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private autoSpinResumeDelay = 0;

  // Springy drop-in & horn bounce state
  private dropPosY = 0;
  private dropVelY = 0;
  private antennaAngleX = 0;
  private antennaVelX = 0;
  private antennaAngleZ = 0;
  private antennaVelZ = 0;
  private hornFlashSec = 0;
  private baseCarScale = 1;

  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onResizeBound: () => void;

  constructor(canvas: HTMLCanvasElement, options?: CarTurntableOptions) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(34, 16 / 10, 0.2, 60);
    this.updateCameraFromOrbit();

    // Soft sunlit Belvoir Park daylight recipe
    const hemi = new THREE.HemisphereLight(0xf3faff, 0x98b367, 1.08);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5dc, 1.48);
    keyLight.position.set(6.5, 9.5, 6.0);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffe1a8, 0.45);
    rimLight.position.set(-6.0, 4.5, -5.5);
    this.scene.add(rimLight);

    this.turntableGroup = new THREE.Group();
    this.scene.add(this.turntableGroup);

    this.buildPlinth(this.turntableGroup);

    this.carMount = new THREE.Group();
    this.turntableGroup.add(this.carMount);

    this.onPointerDownBound = (e) => this.handlePointerDown(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerUpBound = (e) => this.handlePointerUp(e);
    this.onResizeBound = () => this.resize();

    canvas.addEventListener("pointerdown", this.onPointerDownBound);
    window.addEventListener("pointermove", this.onPointerMoveBound);
    window.addEventListener("pointerup", this.onPointerUpBound);
    window.addEventListener("pointercancel", this.onPointerUpBound);
    window.addEventListener("resize", this.onResizeBound);

    this.resize();
    this.setCar(options?.carId ?? "mx5_nd", options?.colorId);
  }

  private buildPlinth(parent: THREE.Group): void {
    // Low-poly timber rim base
    const timberMat = new THREE.MeshStandardMaterial({
      color: 0x77573d,
      flatShading: true,
      roughness: 0.88,
      metalness: 0.02,
    });
    const timberRim = new THREE.Mesh(
      new THREE.CylinderGeometry(3.48, 3.68, 0.28, 24),
      timberMat
    );
    timberRim.position.y = -0.17;
    parent.add(timberRim);

    // Asphalt circular turntable top
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x4b545f,
      flatShading: true,
      roughness: 0.9,
      metalness: 0.02,
    });
    const topDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(3.26, 3.3, 0.1, 24),
      asphaltMat
    );
    topDisk.position.y = -0.05;
    parent.add(topDisk);

    // Warm wattle yellow outer safety ring
    const yellowMat = new THREE.MeshStandardMaterial({
      color: 0xf4c430,
      flatShading: true,
      roughness: 0.65,
      metalness: 0.02,
    });
    const safetyRing = new THREE.Mesh(
      new THREE.RingGeometry(3.04, 3.18, 24),
      yellowMat
    );
    safetyRing.rotation.x = -Math.PI / 2;
    safetyRing.position.y = 0.006;
    parent.add(safetyRing);

    // Subtle crisp white parking bay lines
    const lineMat = new THREE.MeshStandardMaterial({
      color: 0xfaf7ee,
      flatShading: true,
      roughness: 0.78,
      metalness: 0.0,
    });
    const leftBay = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 3.9), lineMat);
    leftBay.position.set(-1.35, 0.006, 0);
    parent.add(leftBay);

    const rightBay = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 3.9), lineMat);
    rightBay.position.set(1.35, 0.006, 0);
    parent.add(rightBay);

    const frontStop = new THREE.Mesh(new THREE.BoxGeometry(2.81, 0.015, 0.11), lineMat);
    frontStop.position.set(0, 0.006, -1.92);
    parent.add(frontStop);

    // Mini VicRoads orange witch's hat sitting on the corner of the turntable
    const coneGroup = new THREE.Group();
    coneGroup.position.set(2.08, 0.0, -1.62);
    coneGroup.rotation.y = 0.35;

    const coneBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.06, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x262c34, flatShading: true, roughness: 0.88 })
    );
    coneBase.position.y = 0.03;
    coneGroup.add(coneBase);

    const coneOrangeMat = new THREE.MeshStandardMaterial({
      color: 0xff5a26,
      flatShading: true,
      roughness: 0.55,
      metalness: 0.02,
    });
    const coneBody = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.56, 7), coneOrangeMat);
    coneBody.position.y = 0.34;
    coneGroup.add(coneBody);

    const coneStripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.125, 0.12, 7),
      lineMat
    );
    coneStripe.position.y = 0.38;
    coneGroup.add(coneStripe);

    parent.add(coneGroup);
  }

  /** Swap the displayed 3D car & paint color with a springy drop-in bounce. */
  setCar(carId: CarId, colorId?: CarColorId): void {
    if (this.disposed) return;
    if (this.currentCarId === carId && this.currentColorId === colorId && this.carRig) {
      return;
    }

    if (this.carRig) {
      this.carMount.remove(this.carRig.root);
      disposeObject3D(this.carRig.root);
      this.carRig = null;
    }

    const carDef = getCarById(carId);
    const rig = buildCarRig(carId, colorId);

    // Gentle length normalization so 3.8m hatch and 5.4m ute both frame crisply
    this.baseCarScale = Math.max(0.84, Math.min(1.06, 4.4 / Math.max(3.5, carDef.canonicalLength)));
    rig.root.scale.setScalar(this.baseCarScale);

    this.carMount.add(rig.root);
    this.carRig = rig;
    this.currentCarId = carId;
    this.currentColorId = colorId;

    // Trigger juicy springy drop-in + antenna whip wobble
    this.dropPosY = 0.58;
    this.dropVelY = -1.8;
    this.antennaAngleX = -0.32;
    this.antennaVelX = 5.4;
    this.antennaAngleZ = 0.24;
    this.antennaVelZ = -4.2;

    if (!this.running) {
      this.renderOnce();
    }
  }

  /** Triggers a cheerful horn suspension hop, brake/tail pulse & whip-antenna wobble. */
  triggerHornBounce(): void {
    if (this.disposed || !this.carRig) return;
    this.dropVelY = Math.max(this.dropVelY, 2.45);
    this.antennaVelX += 6.2;
    this.antennaVelZ += (Math.random() > 0.5 ? 1 : -1) * 5.0;
    this.hornFlashSec = 0.42;
    if (!this.running) {
      this.renderOnce();
    }
  }

  start(): void {
    if (this.disposed || this.running) return;
    this.running = true;
    this.lastTimestamp = performance.now();
    this.resize();
    this.rafId = requestAnimationFrame((ts) => this.tick(ts));
  }

  pause(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resize(): void {
    if (this.disposed) return;
    const parent = this.canvas.parentElement;
    const width = Math.max(200, Math.floor(parent ? parent.clientWidth : this.canvas.clientWidth || 420));
    const height = Math.max(180, Math.floor(parent ? parent.clientHeight : this.canvas.clientHeight || 300));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (!this.running) {
      this.renderOnce();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.pause();
    this.disposed = true;

    this.canvas.removeEventListener("pointerdown", this.onPointerDownBound);
    window.removeEventListener("pointermove", this.onPointerMoveBound);
    window.removeEventListener("pointerup", this.onPointerUpBound);
    window.removeEventListener("pointercancel", this.onPointerUpBound);
    window.removeEventListener("resize", this.onResizeBound);

    disposeObject3D(this.scene);
    this.carRig = null;
    this.renderer.dispose();
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.dragging = true;
    this.activePointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.yawVelocity = 0;
    this.autoSpinResumeDelay = 1.6;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without capture
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.dragging || (this.activePointerId !== null && e.pointerId !== this.activePointerId)) {
      return;
    }
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    const deltaYaw = -dx * 0.0085;
    this.orbitYaw += deltaYaw;
    this.yawVelocity = deltaYaw * 42;
    this.orbitPitch = Math.max(0.18, Math.min(0.76, this.orbitPitch + dy * 0.0055));
    this.autoSpinResumeDelay = 1.6;
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.dragging || (this.activePointerId !== null && e.pointerId !== this.activePointerId)) {
      return;
    }
    this.dragging = false;
    this.activePointerId = null;
  }

  private updateCameraFromOrbit(): void {
    const radius = 8.15;
    const targetY = 0.62;
    const horiz = Math.cos(this.orbitPitch) * radius;
    const y = targetY + Math.sin(this.orbitPitch) * radius;
    const x = Math.sin(this.orbitYaw) * horiz;
    const z = Math.cos(this.orbitYaw) * horiz;
    this.camera.position.set(x, y, z);
    this.camera.lookAt(0, targetY, 0);
  }

  private stepAnimation(dt: number): void {
    this.elapsedSec += dt;

    // Auto-spin or coasting inertia
    if (!this.dragging) {
      if (Math.abs(this.yawVelocity) > 0.01) {
        this.orbitYaw += this.yawVelocity * dt;
        this.yawVelocity *= Math.exp(-5.5 * dt);
      }
      if (this.autoSpinResumeDelay > 0) {
        this.autoSpinResumeDelay = Math.max(0, this.autoSpinResumeDelay - dt);
      } else {
        this.orbitYaw += 0.42 * dt;
      }
    }

    // Damped vertical spring for drop-in / horn hop
    const kY = 145;
    const cY = 14;
    const accY = -kY * this.dropPosY - cY * this.dropVelY;
    this.dropVelY += accY * dt;
    this.dropPosY += this.dropVelY * dt;
    if (this.dropPosY < 0) {
      // Soft rubber tyre landing rebound
      this.dropPosY = 0;
      if (this.dropVelY < -0.55) {
        this.dropVelY = -this.dropVelY * 0.36;
        this.antennaVelX += 3.2;
      } else {
        this.dropVelY = 0;
      }
    }

    // Damped whip-antenna wobble
    const kA = 110;
    const cA = 6.5;
    this.antennaVelX += (-kA * this.antennaAngleX - cA * this.antennaVelX) * dt;
    this.antennaAngleX += this.antennaVelX * dt;
    this.antennaVelZ += (-kA * this.antennaAngleZ - cA * this.antennaVelZ) * dt;
    this.antennaAngleZ += this.antennaVelZ * dt;

    if (this.carRig) {
      this.carRig.root.position.y = this.dropPosY;

      // Subtle squash/stretch when bouncing
      const stretch = 1 + Math.max(-0.07, Math.min(0.08, this.dropVelY * 0.02));
      const xz = 1 / Math.sqrt(stretch);
      this.carRig.root.scale.set(
        this.baseCarScale * xz,
        this.baseCarScale * stretch,
        this.baseCarScale * xz
      );

      // Keep blob shadow glued to the turntable surface
      this.carRig.blobShadow.position.y = -this.dropPosY / (this.baseCarScale * stretch) + 0.025;

      // Gentle idle sway + spring wobble on RC whip antenna
      const idleSway = Math.sin(this.elapsedSec * 2.4) * 0.035;
      this.carRig.antennaPivot.rotation.x = this.antennaAngleX + idleSway;
      this.carRig.antennaPivot.rotation.z = this.antennaAngleZ + Math.cos(this.elapsedSec * 1.9) * 0.025;

      // Horn brake/tail light flash
      if (this.hornFlashSec > 0) {
        this.hornFlashSec = Math.max(0, this.hornFlashSec - dt);
        this.carRig.effects?.lights(true, false, true, this.elapsedSec);
      } else {
        this.carRig.effects?.lights(false, false, false, this.elapsedSec);
      }
    }

    this.updateCameraFromOrbit();
  }

  private renderOnce(): void {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  private tick(timestamp: number): void {
    if (!this.running || this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;
    this.stepAnimation(dt);
    this.renderOnce();
    this.rafId = requestAnimationFrame((ts) => this.tick(ts));
  }
}
