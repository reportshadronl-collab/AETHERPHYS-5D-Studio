import * as THREE from 'three';
import { sampleBaseTerrainHeight, TERRAIN_SIZE } from './terrain';

export interface SkyAtmosphereMood {
  zenith: THREE.Color;
  horizon: THREE.Color;
  sunColor: THREE.Color;
  sunDir: THREE.Vector3;
  fogColor: THREE.Color;
  fogDensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  sunIntensity: number;
}

const MOODS: ReadonlyArray<{
  zenith: number;
  horizon: number;
  sunColor: number;
  sunElevation: number;
  sunAzimuth: number;
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunIntensity: number;
}> = [
  // 0: Alba Cerúleo (Sun-drenched Mediterranean morning)
  {
    zenith: 0x2271b3,
    horizon: 0xaadbf5,
    sunColor: 0xfff3d6,
    sunElevation: 0.56,
    sunAzimuth: -0.78,
    fogColor: 0xa7d7f0,
    fogDensity: 0.00145,
    hemiSky: 0x8fd0ff,
    hemiGround: 0x9b825d,
    hemiIntensity: 0.92,
    sunIntensity: 2.35,
  },
  // 1: Mediodía Brillante (High Aegean clarity)
  {
    zenith: 0x1664a8,
    horizon: 0x8ecbe8,
    sunColor: 0xfff6e2,
    sunElevation: 0.82,
    sunAzimuth: -0.45,
    fogColor: 0x8ecbe8,
    fogDensity: 0.00125,
    hemiSky: 0x96d5ff,
    hemiGround: 0xa18863,
    hemiIntensity: 0.98,
    sunIntensity: 2.55,
  },
  // 2: Atardecer Ámbar (Warm golden hour Porco Rosso mood)
  {
    zenith: 0x2d4b88,
    horizon: 0xf4a97d,
    sunColor: 0xffb36c,
    sunElevation: 0.27,
    sunAzimuth: -1.18,
    fogColor: 0xe6a682,
    fogDensity: 0.00155,
    hemiSky: 0xffbfa0,
    hemiGround: 0x6b564e,
    hemiIntensity: 0.82,
    sunIntensity: 2.15,
  },
  // 3: Solsticio Crepuscular (Coral-violet twilight celebration)
  {
    zenith: 0x1b2654,
    horizon: 0xe87d76,
    sunColor: 0xff985a,
    sunElevation: 0.13,
    sunAzimuth: -1.35,
    fogColor: 0xbe727e,
    fogDensity: 0.0016,
    hemiSky: 0x9e7aa8,
    hemiGround: 0x383a54,
    hemiIntensity: 0.68,
    sunIntensity: 1.75,
  },
];

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _dummy = new THREE.Object3D();

export interface SkyAndOceanBundle {
  group: THREE.Group;
  mood: SkyAtmosphereMood;
  update: (timeSec: number, dt: number, targetMoodIdx: number, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
}

function buildDepthTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const vz = (y / (size - 1) - 0.5) * TERRAIN_SIZE;
    for (let x = 0; x < size; x++) {
      const vx = (x / (size - 1) - 0.5) * TERRAIN_SIZE;
      const h = sampleBaseTerrainHeight(vx, vz);
      // 0 = deep sea (-6.8m), 1 = shoreline/land (>=0)
      const shallow = THREE.MathUtils.clamp((h + 6.8) / 6.8, 0, 1);
      const foam = h > -1.35 && h < 0.75 ? 1 - Math.abs(h + 0.3) / 1.05 : 0;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(shallow * 255);
      data[idx + 1] = Math.round(THREE.MathUtils.clamp(foam, 0, 1) * 255);
      data[idx + 2] = 0;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createSkyAndOcean(): SkyAndOceanBundle {
  const group = new THREE.Group();
  let blendMood = 0;

  const mood: SkyAtmosphereMood = {
    zenith: new THREE.Color(MOODS[0].zenith),
    horizon: new THREE.Color(MOODS[0].horizon),
    sunColor: new THREE.Color(MOODS[0].sunColor),
    sunDir: new THREE.Vector3(-0.55, 0.56, -0.62).normalize(),
    fogColor: new THREE.Color(MOODS[0].fogColor),
    fogDensity: MOODS[0].fogDensity,
    hemiSky: new THREE.Color(MOODS[0].hemiSky),
    hemiGround: new THREE.Color(MOODS[0].hemiGround),
    hemiIntensity: MOODS[0].hemiIntensity,
    sunIntensity: MOODS[0].sunIntensity,
  };

  // 1. Dynamic Sky Dome
  const skyGeo = new THREE.SphereGeometry(1400, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: mood.zenith.clone() },
      uHorizon: { value: mood.horizon.clone() },
      uSunColor: { value: mood.sunColor.clone() },
      uSunDir: { value: mood.sunDir.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 sky = mix(uHorizon, uZenith, pow(h, 0.58));
        // Below horizon stays softly hazy to blend ocean edge
        float lower = smoothstep(0.0, -0.22, d.y);
        sky = mix(sky, uHorizon * 0.9, lower);
        // Sun disk + atmospheric Mie glow
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        sky += uSunColor * pow(sunDot, 10.0) * 0.34;
        sky += uSunColor * pow(sunDot, 120.0) * 0.62;
        float disk = smoothstep(0.9985, 0.9994, sunDot);
        sky = mix(sky, uSunColor * 1.45, disk);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

  // 2. Animated Coastal Ocean Shader
  const depthTex = buildDepthTexture();
  const oceanGeo = new THREE.PlaneGeometry(2400, 2400, 130, 130);
  oceanGeo.rotateX(-Math.PI / 2);

  const oceanMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: mood.sunDir.clone() },
      uSunColor: { value: mood.sunColor.clone() },
      uSkyZenith: { value: mood.zenith.clone() },
      uSkyHorizon: { value: mood.horizon.clone() },
      uFogColor: { value: mood.fogColor.clone() },
      uFogDensity: { value: mood.fogDensity },
      uDepthMap: { value: depthTex },
      uTerrainSize: { value: TERRAIN_SIZE },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vNormalEst;
      void main() {
        vec3 p = position;
        float w1 = sin(p.x * 0.055 + uTime * 1.35) * 0.34;
        float w2 = cos(p.z * 0.048 - uTime * 1.1) * 0.28;
        float w3 = sin((p.x + p.z) * 0.095 + uTime * 1.85) * 0.12;
        p.y += w1 + w2 + w3;

        float dx = cos(p.x * 0.055 + uTime * 1.35) * 0.055 * 0.34
                 + cos((p.x + p.z) * 0.095 + uTime * 1.85) * 0.095 * 0.12;
        float dz = -sin(p.z * 0.048 - uTime * 1.1) * 0.048 * 0.28
                 + cos((p.x + p.z) * 0.095 + uTime * 1.85) * 0.095 * 0.12;
        vNormalEst = normalize(vec3(-dx, 1.0, -dz));

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform sampler2D uDepthMap;
      uniform float uTerrainSize;
      varying vec3 vWorldPos;
      varying vec3 vNormalEst;

      void main() {
        vec2 uv = vWorldPos.xz / uTerrainSize + 0.5;
        vec2 depthSample = (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0)
          ? texture2D(uDepthMap, uv).rg
          : vec2(0.0, 0.0);
        float shallow = depthSample.x;
        float shoreBand = depthSample.y;

        // Animated fine capillary ripples
        float r1 = sin(vWorldPos.x * 0.37 + uTime * 1.6) * cos(vWorldPos.z * 0.31 - uTime * 1.4);
        float r2 = sin((vWorldPos.x - vWorldPos.z) * 0.26 - uTime * 2.1);
        vec3 N = normalize(vNormalEst + vec3(r1 * 0.055 + r2 * 0.035, 0.0, r1 * 0.045 - r2 * 0.045));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);

        vec3 deepCol = mix(vec3(0.04, 0.21, 0.42), uSkyZenith * 0.42, 0.22);
        vec3 shallowCol = vec3(0.08, 0.62, 0.67);
        vec3 waterCol = mix(deepCol, shallowCol, smoothstep(0.08, 0.92, shallow));

        // Sky reflection tint
        vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, 0.38);
        waterCol = mix(waterCol, skyRefl, fresnel * 0.68);

        // Sparkling sun specular path
        vec3 H = normalize(L + V);
        float specTight = pow(max(dot(N, H), 0.0), 190.0) * 1.2;
        float specBroad = pow(max(dot(N, H), 0.0), 22.0) * 0.18;
        waterCol += uSunColor * (specTight + specBroad);

        // Animated shoreline surf foam + wave crest flecks
        float foamWave = sin(shallow * 28.0 - uTime * 2.6 + r1 * 1.6) * 0.5 + 0.5;
        float foamMask = smoothstep(0.28, 0.92, shoreBand * (0.65 + 0.55 * foamWave));
        float crestMask = smoothstep(0.56, 0.78, vWorldPos.y) * smoothstep(0.2, 0.9, r1 * 0.5 + 0.5) * 0.32;
        waterCol = mix(waterCol, vec3(0.95, 0.98, 1.0), clamp(foamMask * 0.78 + crestMask, 0.0, 0.82));

        // Distance exponential fog matching scene.fog
        float dist = length(cameraPosition - vWorldPos);
        float fogAmt = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        waterCol = mix(waterCol, uFogColor, clamp(fogAmt, 0.0, 1.0));

        gl_FragColor = vec4(waterCol, 1.0);
      }
    `,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.frustumCulled = false;
  group.add(oceanMesh);

  // 3. Soft drifting cumulus cloud clusters (InstancedMesh)
  const cloudPuffGeo = new THREE.IcosahedronGeometry(1, 2);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0,
    emissive: 0xffe8d2,
    emissiveIntensity: 0.08,
  });
  const cloudClusters = 18;
  const puffsPerCluster = 4;
  const totalPuffs = cloudClusters * puffsPerCluster;
  const cloudsMesh = new THREE.InstancedMesh(cloudPuffGeo, cloudMat, totalPuffs);
  cloudsMesh.frustumCulled = false;
  cloudsMesh.castShadow = false;
  cloudsMesh.receiveShadow = false;

  const cloudData: Array<{
    cx: number;
    cy: number;
    cz: number;
    ox: number;
    oy: number;
    oz: number;
    sx: number;
    sy: number;
    sz: number;
    speed: number;
  }> = [];

  for (let i = 0; i < cloudClusters; i++) {
    const a = (i / cloudClusters) * Math.PI * 2 + (i % 3) * 0.25;
    const rad = 180 + ((i * 83) % 340);
    const cx = Math.cos(a) * rad;
    const cz = Math.sin(a) * rad;
    const cy = 92 + ((i * 19) % 52);
    const speed = 2.2 + (i % 5) * 0.7;
    for (let p = 0; p < puffsPerCluster; p++) {
      const ang = (p / puffsPerCluster) * Math.PI * 2 + i;
      const dist = p === 0 ? 0 : 12 + (p % 2) * 8;
      cloudData.push({
        cx,
        cy,
        cz,
        ox: Math.cos(ang) * dist,
        oy: p === 0 ? 4.5 : -1.2 + (p % 2) * 2.1,
        oz: Math.sin(ang) * dist * 0.7,
        sx: p === 0 ? 22 : 13 + (p % 3) * 3,
        sy: p === 0 ? 9.5 : 6 + (p % 2) * 2,
        sz: p === 0 ? 15 : 10 + (p % 2) * 3,
        speed,
      });
    }
  }
  group.add(cloudsMesh);

  // 4. Flocks of white coastal seabirds spiraling above landmarks
  const birdCount = 28;
  const wingGeo = new THREE.BufferGeometry();
  const wingVerts = new Float32Array([
    0, 0, -0.45,
    1.15, 0.22, 0.12,
    0, 0, 0.42,
    0, 0, -0.45,
    0, 0, 0.42,
    -1.15, 0.22, 0.12,
  ]);
  wingGeo.setAttribute('position', new THREE.BufferAttribute(wingVerts, 3));
  wingGeo.computeVertexNormals();
  const birdMat = new THREE.MeshStandardMaterial({
    color: 0xfefefe,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  const birdsMesh = new THREE.InstancedMesh(wingGeo, birdMat, birdCount);
  birdsMesh.frustumCulled = false;
  const birdAnchors: Array<{ ax: number; ay: number; az: number; r: number; speed: number; phase: number }> = [];
  for (let i = 0; i < birdCount; i++) {
    const cluster = i % 3;
    const ax = cluster === 0 ? 0 : cluster === 1 ? 26 : -198;
    const az = cluster === 0 ? -14 : cluster === 1 ? -206 : -28;
    const ay = (cluster === 0 ? 46 : cluster === 1 ? 38 : 48) + (i % 5) * 3.5;
    birdAnchors.push({
      ax,
      ay,
      az,
      r: 22 + (i % 7) * 5.5,
      speed: 0.26 + (i % 4) * 0.06,
      phase: i * 1.13,
    });
  }
  group.add(birdsMesh);

  const update = (timeSec: number, dt: number, targetMoodIdx: number, cameraPos: THREE.Vector3) => {
    const clampedTarget = THREE.MathUtils.clamp(targetMoodIdx, 0, MOODS.length - 1);
    blendMood = THREE.MathUtils.damp(blendMood, clampedTarget, 0.85, Math.max(dt, 0.001));
    const idx0 = Math.floor(blendMood);
    const idx1 = Math.min(MOODS.length - 1, idx0 + 1);
    const f = blendMood - idx0;
    const m0 = MOODS[idx0];
    const m1 = MOODS[idx1];

    mood.zenith.copy(_cA.setHex(m0.zenith)).lerp(_cB.setHex(m1.zenith), f);
    mood.horizon.copy(_cA.setHex(m0.horizon)).lerp(_cB.setHex(m1.horizon), f);
    mood.sunColor.copy(_cA.setHex(m0.sunColor)).lerp(_cB.setHex(m1.sunColor), f);
    mood.fogColor.copy(_cA.setHex(m0.fogColor)).lerp(_cB.setHex(m1.fogColor), f);
    mood.hemiSky.copy(_cA.setHex(m0.hemiSky)).lerp(_cB.setHex(m1.hemiSky), f);
    mood.hemiGround.copy(_cA.setHex(m0.hemiGround)).lerp(_cB.setHex(m1.hemiGround), f);
    mood.fogDensity = THREE.MathUtils.lerp(m0.fogDensity, m1.fogDensity, f);
    mood.hemiIntensity = THREE.MathUtils.lerp(m0.hemiIntensity, m1.hemiIntensity, f);
    mood.sunIntensity = THREE.MathUtils.lerp(m0.sunIntensity, m1.sunIntensity, f);

    const elev = THREE.MathUtils.lerp(m0.sunElevation, m1.sunElevation, f);
    const azim = THREE.MathUtils.lerp(m0.sunAzimuth, m1.sunAzimuth, f);
    const cosE = Math.cos(elev);
    mood.sunDir.set(Math.sin(azim) * cosE, Math.sin(elev), Math.cos(azim) * cosE).normalize();

    skyMesh.position.copy(cameraPos);
    skyMat.uniforms.uZenith.value.copy(mood.zenith);
    skyMat.uniforms.uHorizon.value.copy(mood.horizon);
    skyMat.uniforms.uSunColor.value.copy(mood.sunColor);
    skyMat.uniforms.uSunDir.value.copy(mood.sunDir);

    oceanMat.uniforms.uTime.value = timeSec;
    oceanMat.uniforms.uSunDir.value.copy(mood.sunDir);
    oceanMat.uniforms.uSunColor.value.copy(mood.sunColor);
    oceanMat.uniforms.uSkyZenith.value.copy(mood.zenith);
    oceanMat.uniforms.uSkyHorizon.value.copy(mood.horizon);
    oceanMat.uniforms.uFogColor.value.copy(mood.fogColor);
    oceanMat.uniforms.uFogDensity.value = mood.fogDensity;

    // Tint clouds subtly toward horizon warmth
    cloudMat.color.copy(mood.horizon).lerp(_cA.setHex(0xffffff), 0.72);
    cloudMat.emissive.copy(mood.sunColor);
    cloudMat.emissiveIntensity = 0.08 + f * 0.08 + (idx0 >= 2 ? 0.14 : 0);

    for (let i = 0; i < totalPuffs; i++) {
      const cd = cloudData[i];
      const wrappedX = (((cd.cx + timeSec * cd.speed + 550) % 1100) + 1100) % 1100 - 550;
      _dummy.position.set(wrappedX + cd.ox, cd.cy + cd.oy, cd.cz + cd.oz);
      _dummy.rotation.set(0, (i % 5) * 0.3, 0);
      _dummy.scale.set(cd.sx, cd.sy, cd.sz);
      _dummy.updateMatrix();
      cloudsMesh.setMatrixAt(i, _dummy.matrix);
    }
    cloudsMesh.instanceMatrix.needsUpdate = true;

    // Birds flapping gracefully in circles
    for (let i = 0; i < birdCount; i++) {
      const b = birdAnchors[i];
      const t = timeSec * b.speed + b.phase;
      const bx = b.ax + Math.cos(t) * b.r;
      const bz = b.az + Math.sin(t) * b.r;
      const by = b.ay + Math.sin(t * 2.2) * 1.8;
      const flap = 0.8 + Math.sin(timeSec * 6.5 + b.phase * 3.0) * 0.42;
      _dummy.position.set(bx, by, bz);
      _dummy.rotation.set(0, -t, 0.22);
      _dummy.scale.set(1.15, flap, 1.0);
      _dummy.updateMatrix();
      birdsMesh.setMatrixAt(i, _dummy.matrix);
    }
    birdsMesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = () => {
    skyGeo.dispose();
    skyMat.dispose();
    oceanGeo.dispose();
    oceanMat.dispose();
    depthTex.dispose();
    cloudPuffGeo.dispose();
    cloudMat.dispose();
    wingGeo.dispose();
    birdMat.dispose();
  };

  return { group, mood, update, dispose };
}
