/**
 * Visual map builder for **Wodonga CBD — Full 3D Grand Tour (`wodonga-cbd-hd`)**.
 *
 * Loads the spatially chunked, vertex-colored, Draco-compressed glTF 2.0 export of
 * `Wodonga-CBD.blend` (`/maps/wodonga-cbd-hd.glb`) with 100% geometric fidelity
 * (zero decimation: all 63,904 source objects, 421 3D shop signs, and 6,845 beveled
 * curves merged into 200 m × 200 m frustum-culled spatial chunks using 4 shared PBR materials).
 *
 * Performance guarantees:
 *  - Offline local Draco WASM decoder served from `${BASE_URL}draco/` (zero CDN requests).
 *  - Module-level parsed-GLB template cache so track re-entry / race resets take 0 ms.
 *  - Ground, road, and backdrop chunks disable `castShadow` so only nearby building chunks
 *    inside the tight directional shadow frustum enter the shadow pass.
 */

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { DEFAULT_SCALE_OVERRIDES } from "@dbr/shared";
import type { BuiltMap, MapBuildOptions } from "../types";
import { createWodongaCbdHdTrackAndQuery } from "./trackData";

interface CachedCityTemplate {
  group: THREE.Group;
  totalMeshes: number;
  totalTriangles: number;
}

let cachedTemplatePromise: Promise<CachedCityTemplate> | null = null;
let sharedDracoLoader: DRACOLoader | null = null;

function resolvePublicUrl(relPath: string): string {
  const base = import.meta.env.BASE_URL || "/";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  const cleanRel = relPath.startsWith("/") ? relPath.slice(1) : relPath;
  return `${normalizedBase}${cleanRel}`;
}

function getCityTemplate(): Promise<CachedCityTemplate> {
  if (cachedTemplatePromise) return cachedTemplatePromise;

  const loader = new GLTFLoader();
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(resolvePublicUrl("draco/"));
    sharedDracoLoader.setDecoderConfig({ type: "wasm" });
    sharedDracoLoader.preload();
  }
  loader.setDRACOLoader(sharedDracoLoader);

  const glbUrl = resolvePublicUrl("maps/wodonga-cbd-hd.glb");

  cachedTemplatePromise = new Promise<CachedCityTemplate>((resolve, reject) => {
    loader.load(
      glbUrl,
      (gltf) => {
        const group = gltf.scene;
        group.name = "WodongaCbdHdCity";

        // Shared tuned PBR materials keyed by material bucket name so draw state changes stay minimal
        const tunedMats = new Map<string, THREE.MeshStandardMaterial>([
          [
            "asphalt",
            new THREE.MeshStandardMaterial({
              vertexColors: true,
              roughness: 0.88,
              metalness: 0.02,
              flatShading: false,
              // Subtle positive depth offset pushes base asphalt slightly behind coplanar
              // painted lane markings, zebra crossings, and teal bike lanes to eliminate z-fighting.
              polygonOffset: true,
              polygonOffsetFactor: 1,
              polygonOffsetUnits: 1,
            }),
          ],
          [
            "matte",
            new THREE.MeshStandardMaterial({
              vertexColors: true,
              roughness: 0.84,
              metalness: 0.03,
              flatShading: false,
            }),
          ],
          [
            "satin",
            new THREE.MeshStandardMaterial({
              vertexColors: true,
              roughness: 0.45,
              metalness: 0.14,
              flatShading: false,
            }),
          ],
          [
            "glass",
            new THREE.MeshStandardMaterial({
              vertexColors: true,
              roughness: 0.16,
              metalness: 0.3,
              flatShading: false,
            }),
          ],
        ]);

        let totalMeshes = 0;
        let totalTriangles = 0;

        group.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const mesh = obj;
          const name = mesh.name || "";

          // Determine material bucket from chunk name suffix (`chunk__bucket`)
          const parts = name.split("__");
          const bucket = parts[1] ?? "matte";
          const nextMat = tunedMats.get(bucket) ?? tunedMats.get("matte")!;

          // Dispose exporter-created duplicate material safely
          if (mesh.material && mesh.material !== nextMat) {
            if (Array.isArray(mesh.material)) {
              for (const m of mesh.material) m.dispose();
            } else {
              mesh.material.dispose();
            }
          }
          mesh.material = nextMat;

          // Ensure tight culling bounds for frustum & shadow-frustum culling
          const geo = mesh.geometry as THREE.BufferGeometry;
          if (!geo.boundingBox) geo.computeBoundingBox();
          if (!geo.boundingSphere) geo.computeBoundingSphere();

          const isBackdrop = name.startsWith("backdrop");
          const isGround = isBackdrop || name.startsWith("ground_net") || name.startsWith("gnd_");

          mesh.castShadow = !isGround;
          mesh.receiveShadow = !isBackdrop;
          mesh.frustumCulled = !name.startsWith("ground_net");

          if (isBackdrop) {
            // Keep backdrop safely below roads to prevent any depth-buffer z-fighting at long distances
            mesh.position.y -= 0.08;
          }

          totalMeshes++;
          const idx = geo.index;
          totalTriangles += idx ? idx.count / 3 : (geo.attributes.position?.count ?? 0) / 3;
        });

        resolve({
          group,
          totalMeshes,
          totalTriangles: Math.round(totalTriangles),
        });
      },
      undefined,
      (err) => {
        cachedTemplatePromise = null;
        console.error("[WodongaCbdHd] Failed to load GLB:", glbUrl, err);
        reject(err);
      }
    );
  });

  return cachedTemplatePromise;
}

export function buildWodongaCbdHdMap(options: MapBuildOptions = {}): BuiltMap {
  const ws = options.scale?.worldScale ?? DEFAULT_SCALE_OVERRIDES.worldScale;
  const { track, spatialQuery } = createWodongaCbdHdTrackAndQuery(options.scale);

  const root = new THREE.Group();
  root.name = "WodongaCbdHdRoot";

  // Lightweight instant fallback ground plane while the Draco GLB streams/decodes (< 0.5s)
  const fallbackGeo = new THREE.PlaneGeometry(1800 * ws, 1800 * ws);
  fallbackGeo.rotateX(-Math.PI / 2);
  const fallbackMat = new THREE.MeshStandardMaterial({
    color: "#3F4C5C",
    roughness: 0.9,
    metalness: 0.02,
  });
  const fallbackMesh = new THREE.Mesh(fallbackGeo, fallbackMat);
  fallbackMesh.position.set(-200 * ws, -0.22 * ws, 215 * ws);
  fallbackMesh.receiveShadow = true;
  root.add(fallbackMesh);

  const stats = {
    drawCalls: 1,
    triangles: 2,
    instanceCount: 0,
  };

  let disposed = false;
  let cityClone: THREE.Group | null = null;

  void getCityTemplate()
    .then((tpl) => {
      if (disposed) return;
      // Shallow-clone the scene hierarchy (shares decoded BufferGeometries & 4 PBR Materials — zero RAM duplication!)
      const clone = tpl.group.clone(true);
      clone.scale.setScalar(ws);
      clone.updateMatrixWorld(true);
      cityClone = clone;
      root.add(clone);

      // Remove fallback plane cleanly once real city geometry is mounted
      if (fallbackMesh.parent === root) {
        root.remove(fallbackMesh);
      }
      fallbackGeo.dispose();
      fallbackMat.dispose();

      stats.drawCalls = tpl.totalMeshes;
      stats.triangles = tpl.totalTriangles;
    })
    .catch(() => {
      // Keep fallback plane if load somehow failed
    });

  return {
    root,
    track,
    stats,
    getSurfaceAt(x: number, z: number, currentY?: number) {
      return spatialQuery.getSurfaceAt(x, z, currentY);
    },
    getGroundHeightAt(x: number, z: number, currentY?: number) {
      return spatialQuery.getGroundHeightAt(x, z, currentY);
    },
    getNearestRespawn(x: number, z: number) {
      return spatialQuery.getNearestRespawn(x, z);
    },
    update() {
      // Static full-fidelity city chunks require zero per-frame CPU traversal
    },
    dispose() {
      disposed = true;
      if (cityClone && cityClone.parent === root) {
        root.remove(cityClone);
      }
      cityClone = null;
      if (fallbackMesh.parent === root) {
        root.remove(fallbackMesh);
        fallbackGeo.dispose();
        fallbackMat.dispose();
      }
    },
  };
}
