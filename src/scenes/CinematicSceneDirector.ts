import * as THREE from 'three';
import type {
  CinematicDirectorState,
  CinematicPresetId,
  CityDefinition,
  GameMode,
  StreetPointOfInterest,
} from '../engine/types';

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _cityVec = new THREE.Vector3();
const _east = new THREE.Vector3();
const _north = new THREE.Vector3();

function latLonToVec3(lat: number, lon: number, radius: number, out: THREE.Vector3): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  out.set(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
  return out;
}

interface DocumentaryShot {
  label: string;
  camOffset: [number, number, number];
  lookAt: [number, number, number];
  orbitRadius: number;
  orbitSpeed: number;
  fov: number;
}

const DOCUMENTARY_SHOTS: DocumentaryShot[] = [
  {
    label: 'Plaza Cívica y Vida Urbana',
    camOffset: [36, 15, 36],
    lookAt: [0, 5.0, -6],
    orbitRadius: 38,
    orbitSpeed: 0.14,
    fov: 40,
  },
  {
    label: 'Nivel de Calle · Escaparates y Toldos',
    camOffset: [10, 4.2, 34],
    lookAt: [28, 7.0, 28],
    orbitRadius: 18,
    orbitSpeed: 0.12,
    fov: 38,
  },
  {
    label: 'Viaducto Ferroviario y Tráfico',
    camOffset: [-48, 22, -32],
    lookAt: [0, 8.5, -76],
    orbitRadius: 38,
    orbitSpeed: -0.11,
    fov: 42,
  },
  {
    label: 'Presa Hidroeléctrica y Embalse',
    camOffset: [-265, 36, -155],
    lookAt: [-330, 8, -228],
    orbitRadius: 52,
    orbitSpeed: 0.16,
    fov: 44,
  },
  {
    label: 'Bosque y Zona de Bomberos Aéreos',
    camOffset: [-285, 42, -165],
    lookAt: [-340, 10, -228],
    orbitRadius: 54,
    orbitSpeed: -0.13,
    fov: 44,
  },
  {
    label: 'Horizonte Metropolitano y Fauna',
    camOffset: [210, 110, 210],
    lookAt: [0, 28, 0],
    orbitRadius: 260,
    orbitSpeed: 0.08,
    fov: 45,
  },
];

export class CinematicSceneDirector {
  private preset: CinematicPresetId = 'NONE';
  private shotElapsed = 0;
  private docIndex = 0;
  private orbitalDiveTriggered = false;
  private currentLabel = '';

  public isActive(): boolean {
    return this.preset !== 'NONE';
  }

  public getState(): CinematicDirectorState {
    return {
      active: this.preset !== 'NONE',
      preset: this.preset,
      currentShotLabel: this.currentLabel,
      documentaryIndex: this.docIndex,
    };
  }

  public setPreset(preset: CinematicPresetId, cityName: string): void {
    this.preset = preset;
    this.shotElapsed = 0;
    this.docIndex = 0;
    this.orbitalDiveTriggered = false;

    if (preset === 'ORBITAL_EPIC') {
      this.currentLabel = `Órbita Épica · Aproximación a ${cityName}`;
    } else if (preset === 'DRONE_FOLLOW') {
      this.currentLabel = `Dron Cinematográfico · ${cityName}`;
    } else if (preset === 'DOCUMENTARY') {
      this.currentLabel = `Documental · ${DOCUMENTARY_SHOTS[0].label}`;
    } else {
      this.currentLabel = '';
    }
  }

  public cyclePreset(cityName: string): CinematicPresetId {
    const order: CinematicPresetId[] = ['NONE', 'ORBITAL_EPIC', 'DRONE_FOLLOW', 'DOCUMENTARY'];
    const next = order[(order.indexOf(this.preset) + 1) % order.length];
    this.setPreset(next, cityName);
    return next;
  }

  public update(
    dt: number,
    elapsed: number,
    scaleView: 'GLOBE' | 'CITY',
    mode: GameMode,
    city: CityDefinition,
    camera: THREE.PerspectiveCamera,
    subjectPos: THREE.Vector3,
    onRequestEnterCity: () => void,
    onRequestOrbital: () => void
  ): void {
    if (this.preset === 'NONE') return;

    this.shotElapsed += dt;

    if (this.preset === 'ORBITAL_EPIC') {
      if (scaleView !== 'GLOBE' && !this.orbitalDiveTriggered) {
        onRequestOrbital();
      }

      if (scaleView === 'GLOBE') {
        latLonToVec3(city.lat, city.lon, 1, _cityVec).normalize();
        _east.set(0, 1, 0).cross(_cityVec);
        if (_east.lengthSq() < 0.001) _east.set(1, 0, 0);
        _east.normalize();
        _north.crossVectors(_cityVec, _east).normalize();

        const sweep = this.shotElapsed * 0.24;
        const progress = THREE.MathUtils.clamp(this.shotElapsed / 9.0, 0, 1);
        const radius = THREE.MathUtils.lerp(248, 124, THREE.MathUtils.smoothstep(progress, 0, 1));
        const lateral = Math.sin(sweep) * (1 - progress * 0.72) * 58;
        const vertical = Math.cos(sweep * 0.7) * (1 - progress * 0.65) * 32;

        _targetPos
          .copy(_cityVec)
          .multiplyScalar(radius)
          .addScaledVector(_east, lateral)
          .addScaledVector(_north, vertical);

        _targetLook.copy(_cityVec).multiplyScalar(100 * progress);

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 3.8, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 3.8, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 3.8, dt);
        camera.lookAt(_targetLook);

        const targetFov = THREE.MathUtils.lerp(46, 37, progress);
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4, dt);
          camera.updateProjectionMatrix();
        }

        if (progress >= 0.98 && !this.orbitalDiveTriggered) {
          this.orbitalDiveTriggered = true;
          this.currentLabel = `Órbita Épica · Descenso sobre ${city.name}`;
          onRequestEnterCity();
        }
      } else {
        // Descending gracefully over expanded city skyline
        const ang = elapsed * 0.14;
        const desc = THREE.MathUtils.clamp((this.shotElapsed - 9.0) / 7.5, 0, 1);
        const rad = THREE.MathUtils.lerp(360, 135, desc);
        const alt = THREE.MathUtils.lerp(210, 74, desc);
        _targetPos.set(Math.cos(ang) * rad, alt, Math.sin(ang) * rad);
        _targetLook.set(0, 20, 0);

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 3.2, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 3.2, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 3.2, dt);
        camera.lookAt(_targetLook);
      }
      return;
    }

    if (this.preset === 'DRONE_FOLLOW') {
      if (scaleView !== 'CITY') {
        onRequestEnterCity();
        return;
      }

      const orbitAng = elapsed * 0.34;
      const isPilot = mode === 'PILOT';
      const rad = isPilot ? 21 : 12.5;
      const height = isPilot ? 6.5 + Math.sin(elapsed * 0.7) * 2.5 : 4.2 + Math.sin(elapsed * 0.6) * 1.4;

      _targetPos.set(
        subjectPos.x + Math.cos(orbitAng) * rad,
        Math.max(2.2, subjectPos.y + height),
        subjectPos.z + Math.sin(orbitAng) * rad
      );
      _targetLook.set(subjectPos.x, subjectPos.y + (isPilot ? 0.8 : 1.5), subjectPos.z);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 4.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 4.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 4.2, dt);
      camera.lookAt(_targetLook);

      const targetFov = 36;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4, dt);
        camera.updateProjectionMatrix();
      }
      this.currentLabel = `Dron Cine · ${isPilot ? 'Vuelo de Hidroavión' : city.name}`;
      return;
    }

    if (this.preset === 'DOCUMENTARY') {
      if (scaleView !== 'CITY') {
        onRequestEnterCity();
        return;
      }

      const shotDuration = 6.5;
      const nextIdx = Math.floor(this.shotElapsed / shotDuration) % DOCUMENTARY_SHOTS.length;
      if (nextIdx !== this.docIndex) {
        this.docIndex = nextIdx;
      }

      const shot = DOCUMENTARY_SHOTS[this.docIndex];
      this.currentLabel = `Documental (${this.docIndex + 1}/${DOCUMENTARY_SHOTS.length}) · ${shot.label}`;

      const localT = this.shotElapsed % shotDuration;
      const ang = localT * shot.orbitSpeed;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);

      const relX = shot.camOffset[0] - shot.lookAt[0];
      const relZ = shot.camOffset[2] - shot.lookAt[2];
      const rotX = relX * cosA - relZ * sinA;
      const rotZ = relX * sinA + relZ * cosA;

      _targetPos.set(
        shot.lookAt[0] + rotX,
        shot.camOffset[1] + Math.sin(localT * 0.5) * 1.1,
        shot.lookAt[2] + rotZ
      );
      _targetLook.set(shot.lookAt[0], shot.lookAt[1], shot.lookAt[2]);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 3.0, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 3.0, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 3.0, dt);
      camera.lookAt(_targetLook);

      if (Math.abs(camera.fov - shot.fov) > 0.1) {
        camera.fov = THREE.MathUtils.damp(camera.fov, shot.fov, 3.5, dt);
        camera.updateProjectionMatrix();
      }
    }
  }
}

export function computeStreetInspectionFrame(
  poi: StreetPointOfInterest,
  outPos: THREE.Vector3,
  outTarget: THREE.Vector3
): void {
  outPos.set(poi.x, 2.5, poi.z);
  outTarget.set(poi.lookAtX, poi.lookAtY, poi.lookAtZ);
}
