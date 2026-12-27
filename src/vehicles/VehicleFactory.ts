import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VehicleId, VehicleSpec } from '../types/game';
import { buildF1CarModel } from './models/F1Car';
import { buildSwiftDzireModel } from './models/SwiftDzire';
import { buildFortunerSUVModel } from './models/FortunerSUV';
import { buildBulletMotorcycleModel } from './models/BulletMotorcycle';
import { buildMountainBicycleModel } from './models/MountainBicycle';
import { buildTractorModel } from './models/Tractor';
import { createWheelMesh, WheelMeshGroup } from './models/wheelHelper';

export interface BuiltVehicleVisual {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: WheelMeshGroup[];
}

export class VehicleFactory {
  private static gltfLoader = new GLTFLoader();

  public static createVehicleVisual(spec: VehicleSpec): BuiltVehicleVisual {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const model = this.buildBodyById(spec.id);
    bodyGroup.add(model);

    const wheels: WheelMeshGroup[] = spec.wheels.map((w) => {
      const opts = this.getWheelOptions(spec.id);
      const wg = createWheelMesh(w, opts);
      wg.steerPivot.position.set(w.offsetX, w.offsetY, w.offsetZ);
      root.add(wg.steerPivot);
      return wg;
    });

    return { root, bodyGroup, wheels };
  }

  /**
   * Optional Blender .glb override loader (/public/models/<id>.glb).
   * Safely checks Content-Type before parsing so missing files never throw Vite HTML-fallback errors.
   */
  public static async tryLoadBlenderModel(spec: VehicleSpec, bodyGroup: THREE.Group): Promise<boolean> {
    const url = `./models/${spec.id}.glb`;
    try {
      const res = await fetch(url, { method: 'HEAD' });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || ct.includes('text/html')) return false;

      const gltf = await this.gltfLoader.loadAsync(url);
      const model = gltf.scene;
      model.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      // Normalize scale to match chassis length
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.z > 0.01) {
        const scale = spec.chassisSize.z / size.z;
        model.scale.setScalar(scale);
      }

      while (bodyGroup.children.length > 0) {
        bodyGroup.remove(bodyGroup.children[0]);
      }
      bodyGroup.add(model);
      return true;
    } catch {
      return false;
    }
  }

  private static buildBodyById(id: VehicleId): THREE.Group {
    switch (id) {
      case 'f1':
        return buildF1CarModel();
      case 'swift':
        return buildSwiftDzireModel();
      case 'fortuner':
        return buildFortunerSUVModel();
      case 'bullet':
        return buildBulletMotorcycleModel();
      case 'bicycle':
        return buildMountainBicycleModel();
      case 'tractor':
        return buildTractorModel();
    }
  }

  private static getWheelOptions(id: VehicleId) {
    switch (id) {
      case 'f1':
        return { rimColor: 0x262b34, tireColor: 0x14161a, stripeColor: 0xff2a4b, spokes: 8 };
      case 'tractor':
        return { rimColor: 0xfacc15, tireColor: 0x15171a, spokes: 6, lugged: true };
      case 'bullet':
        return { rimColor: 0xe2e8f0, tireColor: 0x181a1f, spokes: 12 };
      case 'bicycle':
        return { rimColor: 0x475569, tireColor: 0x181a1f, spokes: 14 };
      default:
        return { rimColor: 0xcbd5e1, tireColor: 0x181a1f, spokes: 5 };
    }
  }
}
