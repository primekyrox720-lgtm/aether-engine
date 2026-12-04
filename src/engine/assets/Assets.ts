import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";

export interface LoadProgress {
  loaded: number;
  total: number;
  url: string;
}

/**
 * Chargement d'assets avec cache (une requête par URL), progression globale
 * et libération GPU explicite. Les textures couleur sont marquées sRGB.
 */
export class Assets {
  readonly manager = new THREE.LoadingManager();
  private cache = new Map<string, Promise<unknown>>();
  private gltf = new GLTFLoader(this.manager);
  private textures = new THREE.TextureLoader(this.manager);
  private hdr = new HDRLoader(this.manager);
  onProgress?: (p: LoadProgress) => void;

  constructor() {
    this.manager.onProgress = (url, loaded, total) => this.onProgress?.({ url, loaded, total });
  }

  private memo<T>(key: string, load: () => Promise<T>): Promise<T> {
    let p = this.cache.get(key) as Promise<T> | undefined;
    if (!p) {
      p = load();
      p.catch(() => this.cache.delete(key));
      this.cache.set(key, p);
    }
    return p;
  }

  model(url: string): Promise<GLTF> {
    return this.memo(`gltf:${url}`, () => this.gltf.loadAsync(url));
  }

  /** Clone une instance d'un modèle déjà chargé (géométrie et matériaux partagés). */
  async instance(url: string): Promise<THREE.Object3D> {
    const gltf = await this.model(url);
    return gltf.scene.clone(true);
  }

  texture(url: string, color = true): Promise<THREE.Texture> {
    return this.memo(`tex:${url}:${color}`, async () => {
      const tex = await this.textures.loadAsync(url);
      if (color) tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    });
  }

  /** Texture HDR équirectangulaire brute (utilisable comme ciel net). */
  hdrTexture(url: string): Promise<THREE.DataTexture> {
    return this.memo(`hdr:${url}`, async () => {
      const tex = await this.hdr.loadAsync(url);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      return tex;
    });
  }

  /** Convertit un HDR en environnement PMREM (éclairage et reflets physiques). */
  environment(url: string, renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
    return this.memo(`env:${url}`, async () => {
      const hdr = await this.hdrTexture(url);
      const pmrem = new THREE.PMREMGenerator(renderer);
      const env = pmrem.fromEquirectangular(hdr).texture;
      pmrem.dispose();
      return env;
    });
  }

  clear(): void {
    this.cache.clear();
  }
}

/** Libère géométries, matériaux et textures d'un sous-arbre. */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of materials) {
      for (const value of Object.values(m)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      m.dispose();
    }
  });
}
