import * as THREE from 'three';
import { TrackSpline } from './TrackSpline';
import { GraphicsQuality, WeatherPreset } from '../types/game';

export class TrackEnvironment {
  public readonly group = new THREE.Group();
  public trackPhysicsVertices!: Float32Array;
  public trackPhysicsIndices!: Uint32Array;
  public barrierSegments: { start: THREE.Vector3; end: THREE.Vector3; height: number }[] = [];

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private skyMat!: THREE.MeshBasicMaterial;
  private sunDisc!: THREE.Mesh;
  private cloudDomeMat!: THREE.ShaderMaterial;
  private sunOffset = new THREE.Vector3(120, 180, 90);
  private currentWeather: WeatherPreset = 'golden_hour';
  private treesInstanced: THREE.InstancedMesh[] = [];
  private lampsInstanced: THREE.InstancedMesh[] = [];
  private flagsMesh: THREE.InstancedMesh | null = null;
  private flagBases: { pos: THREE.Vector3; yaw: number; phase: number }[] = [];
  private crowdBodyMesh: THREE.InstancedMesh | null = null;
  private crowdHeadMesh: THREE.InstancedMesh | null = null;
  private crowdBaseTransforms: { x: number; y: number; z: number; phase: number }[] = [];
  private readonly animDummy = new THREE.Object3D();

  constructor(private readonly spline: TrackSpline, private readonly scene: THREE.Scene) {
    this.buildSkyAndLighting();
    this.buildTerrain();
    this.buildTrackSurface();
    this.buildKerbs();
    this.buildBarriers();
    this.buildStartFinishGantry();
    this.buildGrandstandsAndBuildings();
    this.buildTreesAndVegetation();
    this.buildStreetlights();
    this.buildBrakingMarkersAndTires();
    this.buildDistantMountains();
    this.scene.add(this.group);
  }

  private buildSkyAndLighting(): void {
    // Rich atmospheric sky gradient dome (deep zenith to warm golden horizon)
    const skyGeo = new THREE.SphereGeometry(1400, 32, 20);
    const skyTex = this.createSkyTexture('#0c2d5e', '#2463a8', '#68a8dc', '#f2dfc7');
    this.skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
    this.group.add(new THREE.Mesh(skyGeo, this.skyMat));

    // Horizon Sun Disc + soft atmospheric glare corona
    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(36, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff8e6, fog: false })
    );
    this.sunDisc.position.set(420, 145, -720);
    this.sunDisc.lookAt(0, 0, 0);
    this.group.add(this.sunDisc);

    const glareCanvas = document.createElement('canvas');
    glareCanvas.width = 128;
    glareCanvas.height = 128;
    const gctx = glareCanvas.getContext('2d')!;
    const gGrad = gctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    gGrad.addColorStop(0.0, 'rgba(255, 245, 214, 0.95)');
    gGrad.addColorStop(0.25, 'rgba(255, 224, 166, 0.45)');
    gGrad.addColorStop(0.65, 'rgba(255, 198, 130, 0.12)');
    gGrad.addColorStop(1.0, 'rgba(255, 198, 130, 0.0)');
    gctx.fillStyle = gGrad;
    gctx.fillRect(0, 0, 128, 128);
    const glareTex = new THREE.CanvasTexture(glareCanvas);
    glareTex.colorSpace = THREE.SRGBColorSpace;
    const sunGlare = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glareTex, blending: THREE.AdditiveBlending, transparent: true, fog: false, depthWrite: false })
    );
    sunGlare.scale.set(280, 280, 1);
    this.sunDisc.add(sunGlare);

    // Volumetric-Style Layered Drifting FBM Cloud Dome (1 draw call)
    const cloudGeo = new THREE.SphereGeometry(1250, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.48);
    this.cloudDomeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uCloudColor: { value: new THREE.Color(0xfff1de) },
        uSunColor: { value: new THREE.Color(0xffd7a3) },
        uOpacity: { value: 0.72 }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uCloudColor;
        uniform vec3 uSunColor;
        uniform float uOpacity;
        varying vec3 vWorldPos;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.03;
            a *= 0.5;
          }
          return v;
        }
        void main() {
          vec3 dir = normalize(vWorldPos);
          if (dir.y < 0.04) discard;
          vec2 uv = dir.xz / (dir.y + 0.18) * 1.45;
          float n1 = fbm(uv + vec2(uTime * 0.014, uTime * 0.008));
          float n2 = fbm(uv * 1.8 - vec2(uTime * 0.02, -uTime * 0.006));
          float density = smoothstep(0.46, 0.82, n1 * 0.65 + n2 * 0.35);
          float horizonFade = smoothstep(0.04, 0.25, dir.y);
          vec3 col = mix(uCloudColor, uSunColor, smoothstep(0.4, 0.85, n2) * 0.35);
          gl_FragColor = vec4(col, density * horizonFade * uOpacity);
        }
      `
    });
    this.group.add(new THREE.Mesh(cloudGeo, this.cloudDomeMat));

    this.scene.fog = new THREE.FogExp2(0xd8e2ea, 0.00078);

    this.hemiLight = new THREE.HemisphereLight(0xb8dcff, 0x4b5338, 0.78);
    this.group.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffedd2, 2.35);
    this.sunLight.position.set(160, 220, 110);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 650;
    const d = 140;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);
  }

  private createSkyTexture(c0: string, c1: string, c2: string, c3: string): THREE.CanvasTexture {
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 4;
    skyCanvas.height = 256;
    const ctx = skyCanvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, c0);
    grad.addColorStop(0.35, c1);
    grad.addColorStop(0.62, c2);
    grad.addColorStop(0.76, c3);
    grad.addColorStop(1.0, '#e8eef2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(skyCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public setWeather(weather: WeatherPreset): void {
    this.currentWeather = weather;

    if (weather === 'sunny') {
      this.skyMat.map?.dispose();
      this.skyMat.map = this.createSkyTexture('#0b3b75', '#2a75c7', '#7cc0f5', '#dff0fc');
      this.sunLight.color.setHex(0xfffaf0);
      this.sunLight.intensity = 2.55;
      this.hemiLight.intensity = 0.85;
      this.sunOffset.set(90, 290, 70);
      this.sunDisc.position.set(280, 420, -480);
      this.sunDisc.visible = true;
      this.cloudDomeMat.uniforms.uCloudColor.value.setHex(0xffffff);
      this.cloudDomeMat.uniforms.uSunColor.value.setHex(0xfff6e5);
      this.cloudDomeMat.uniforms.uOpacity.value = 0.55;
      this.scene.fog = new THREE.FogExp2(0xd6eaf8, 0.00055);
    } else if (weather === 'golden_hour') {
      this.skyMat.map?.dispose();
      this.skyMat.map = this.createSkyTexture('#0c2d5e', '#2463a8', '#68a8dc', '#f2dfc7');
      this.sunLight.color.setHex(0xffedd2);
      this.sunLight.intensity = 2.35;
      this.hemiLight.intensity = 0.78;
      this.sunOffset.set(160, 115, -140);
      this.sunDisc.position.set(420, 145, -720);
      this.sunDisc.visible = true;
      this.cloudDomeMat.uniforms.uCloudColor.value.setHex(0xf8ede0);
      this.cloudDomeMat.uniforms.uSunColor.value.setHex(0xffc98b);
      this.cloudDomeMat.uniforms.uOpacity.value = 0.72;
      this.scene.fog = new THREE.FogExp2(0xd8e2ea, 0.00078);
    } else if (weather === 'cloudy') {
      this.skyMat.map?.dispose();
      this.skyMat.map = this.createSkyTexture('#2b4568', '#4f7199', '#8aa3be', '#c7d2de');
      this.sunLight.color.setHex(0xeef4fa);
      this.sunLight.intensity = 1.55;
      this.hemiLight.intensity = 0.92;
      this.sunOffset.set(110, 210, 90);
      this.sunDisc.visible = false;
      this.cloudDomeMat.uniforms.uCloudColor.value.setHex(0xd0dae5);
      this.cloudDomeMat.uniforms.uSunColor.value.setHex(0xe2e8f0);
      this.cloudDomeMat.uniforms.uOpacity.value = 0.88;
      this.scene.fog = new THREE.FogExp2(0xc4d0dc, 0.00105);
    } else if (weather === 'overcast') {
      this.skyMat.map?.dispose();
      this.skyMat.map = this.createSkyTexture('#475569', '#64748b', '#94a3b8', '#cbd5e1');
      this.sunLight.color.setHex(0xdde6f0);
      this.sunLight.intensity = 1.05;
      this.hemiLight.intensity = 1.05;
      this.sunOffset.set(80, 240, 60);
      this.sunDisc.visible = false;
      this.cloudDomeMat.uniforms.uCloudColor.value.setHex(0x94a3b8);
      this.cloudDomeMat.uniforms.uSunColor.value.setHex(0xcbd5e1);
      this.cloudDomeMat.uniforms.uOpacity.value = 0.95;
      this.scene.fog = new THREE.FogExp2(0xb8c4d0, 0.00145);
    } else {
      // night stadium floodlit mode
      this.skyMat.map?.dispose();
      this.skyMat.map = this.createSkyTexture('#030712', '#0b1426', '#162440', '#1e293b');
      this.sunLight.color.setHex(0xcbe4ff);
      this.sunLight.intensity = 0.85;
      this.hemiLight.intensity = 0.55;
      this.sunOffset.set(100, 220, -80);
      this.sunDisc.visible = false;
      this.cloudDomeMat.uniforms.uCloudColor.value.setHex(0x162238);
      this.cloudDomeMat.uniforms.uSunColor.value.setHex(0x233657);
      this.cloudDomeMat.uniforms.uOpacity.value = 0.55;
      this.scene.fog = new THREE.FogExp2(0x0b1322, 0.0011);
    }
    this.skyMat.needsUpdate = true;
  }

  public updateSunTarget(vehiclePos: THREE.Vector3): void {
    this.sunLight.position.set(
      vehiclePos.x + this.sunOffset.x,
      vehiclePos.y + this.sunOffset.y,
      vehiclePos.z + this.sunOffset.z
    );
    this.sunLight.target.position.copy(vehiclePos);
    this.sunLight.target.updateMatrixWorld();
  }

  public setGraphicsQuality(quality: GraphicsQuality, camera?: THREE.PerspectiveCamera): void {
    if (quality === 'low') {
      this.sunLight.castShadow = false;
      this.scene.fog = new THREE.FogExp2(0xc8ddf0, 0.0016);
      if (this.crowdBodyMesh) this.crowdBodyMesh.visible = false;
      if (this.crowdHeadMesh) this.crowdHeadMesh.visible = false;
      if (camera) {
        camera.far = 850;
        camera.updateProjectionMatrix();
      }
    } else if (quality === 'medium') {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      if (this.crowdBodyMesh) this.crowdBodyMesh.visible = true;
      if (this.crowdHeadMesh) this.crowdHeadMesh.visible = true;
      this.scene.fog = new THREE.FogExp2(0xc8ddf0, 0.001);
      if (camera) {
        camera.far = 1400;
        camera.updateProjectionMatrix();
      }
    } else {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      if (this.crowdBodyMesh) this.crowdBodyMesh.visible = true;
      if (this.crowdHeadMesh) this.crowdHeadMesh.visible = true;
      this.scene.fog = new THREE.FogExp2(0xc8ddf0, 0.00075);
      if (camera) {
        camera.far = 2200;
        camera.updateProjectionMatrix();
      }
    }
  }

  private createGrassTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#3c5e2d';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4500; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      ctx.fillStyle = Math.random() > 0.5 ? '#466c35' : '#315024';
      ctx.fillRect(x, y, 2, 2);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(90, 90);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createAsphaltTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    // Dark asphalt base
    ctx.fillStyle = '#25272b';
    ctx.fillRect(0, 0, 512, 512);

    // Asphalt grain
    for (let i = 0; i < 12000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const v = 30 + Math.floor(Math.random() * 24);
      ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Subtle racing line rubber
    const rubberGrad = ctx.createLinearGradient(0, 0, 512, 0);
    rubberGrad.addColorStop(0.25, 'rgba(15,15,18,0)');
    rubberGrad.addColorStop(0.38, 'rgba(12,12,15,0.28)');
    rubberGrad.addColorStop(0.62, 'rgba(12,12,15,0.28)');
    rubberGrad.addColorStop(0.75, 'rgba(15,15,18,0)');
    ctx.fillStyle = rubberGrad;
    ctx.fillRect(0, 0, 512, 512);

    // Crisp white edge lines
    ctx.fillStyle = '#e8edf2';
    ctx.fillRect(14, 0, 10, 512);
    ctx.fillRect(488, 0, 10, 512);

    // Dashed center line
    ctx.fillStyle = 'rgba(235, 240, 245, 0.55)';
    for (let y = 16; y < 512; y += 64) {
      ctx.fillRect(253, y, 6, 32);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createAsphaltBumpTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 6000; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const v = 90 + Math.floor(Math.random() * 90);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  private createKerbTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 64, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildTerrain(): void {
    const geo = new THREE.PlaneGeometry(1800, 1800, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      map: this.createGrassTexture(),
      roughness: 0.95,
      metalness: 0.0
    });
    const ground = new THREE.Mesh(geo, mat);
    ground.position.y = -0.35;
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  private buildTrackSurface(): void {
    const samples = this.spline.samples;
    const count = samples.length;
    const halfW = this.spline.trackWidth / 2;
    const runoffW = halfW + 4.5; // Gravel/runoff shoulder

    // Build asphalt ribbon + physics trimesh
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const runoffPositions: number[] = [];
    const runoffUvs: number[] = [];
    const runoffIndices: number[] = [];

    for (let i = 0; i <= count; i++) {
      const s = samples[i % count];
      const vCoord = (i / count) * (this.spline.totalLength / 14);

      const left = s.position.clone().addScaledVector(s.right, -halfW);
      const right = s.position.clone().addScaledVector(s.right, halfW);
      positions.push(left.x, left.y + 0.02, left.z, right.x, right.y + 0.02, right.z);
      uvs.push(0, vCoord, 1, vCoord);

      const rLeft = s.position.clone().addScaledVector(s.right, -runoffW);
      const rRight = s.position.clone().addScaledVector(s.right, runoffW);
      runoffPositions.push(rLeft.x, rLeft.y - 0.04, rLeft.z, rRight.x, rRight.y - 0.04, rRight.z);
      runoffUvs.push(0, vCoord, 1, vCoord);

      if (i < count) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        runoffIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }

    const trackGeo = new THREE.BufferGeometry();
    trackGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    trackGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    trackGeo.setIndex(indices);
    trackGeo.computeVertexNormals();

    const asphaltBump = this.createAsphaltBumpTexture();
    const asphaltNormal = this.createAsphaltNormalMap();
    const trackMat = new THREE.MeshStandardMaterial({
      map: this.createAsphaltTexture(),
      normalMap: asphaltNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: asphaltBump,
      roughness: 0.58,
      metalness: 0.14
    });
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    trackMesh.receiveShadow = true;
    this.group.add(trackMesh);

    // Runoff shoulder mesh (also used as wider drivable physics surface!)
    const runoffGeo = new THREE.BufferGeometry();
    runoffGeo.setAttribute('position', new THREE.Float32BufferAttribute(runoffPositions, 3));
    runoffGeo.setAttribute('uv', new THREE.Float32BufferAttribute(runoffUvs, 2));
    runoffGeo.setIndex(runoffIndices);
    runoffGeo.computeVertexNormals();

    const runoffMat = new THREE.MeshStandardMaterial({
      color: 0xa3926f,
      roughness: 0.96
    });
    const runoffMesh = new THREE.Mesh(runoffGeo, runoffMat);
    runoffMesh.receiveShadow = true;
    this.group.add(runoffMesh);

    // Racing-line chevron guide (1 instanced draw call)
    const chevGeo = new THREE.PlaneGeometry(1.15, 1.8);
    chevGeo.rotateX(-Math.PI / 2);
    const chevMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    });
    const chevStep = 4;
    const chevCount = Math.floor(count / chevStep);
    const chevMesh = new THREE.InstancedMesh(chevGeo, chevMat, chevCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < chevCount; i++) {
      const s = samples[i * chevStep];
      dummy.position.set(s.position.x, s.position.y + 0.045, s.position.z);
      dummy.rotation.set(0, Math.atan2(s.tangent.x, s.tangent.z), 0);
      dummy.updateMatrix();
      chevMesh.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(chevMesh);

    // Physics trimesh uses the wider track+runoff ribbon so cars smoothly climb/descend elevation
    this.trackPhysicsVertices = new Float32Array(runoffPositions.map((v, idx) => (idx % 3 === 1 ? v + 0.05 : v)));
    this.trackPhysicsIndices = new Uint32Array(runoffIndices);

    // Start/Finish checkered line
    const checkerCanvas = document.createElement('canvas');
    checkerCanvas.width = 256;
    checkerCanvas.height = 64;
    const cctx = checkerCanvas.getContext('2d')!;
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 16; x++) {
        cctx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#111111';
        cctx.fillRect(x * 16, y * 16, 16, 16);
      }
    }
    const checkerTex = new THREE.CanvasTexture(checkerCanvas);
    checkerTex.colorSpace = THREE.SRGBColorSpace;
    const startPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(this.spline.trackWidth - 0.6, 3.2),
      new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.65 })
    );
    const s0 = samples[0];
    startPlane.position.copy(s0.position).add(new THREE.Vector3(0, 0.04, 0));
    startPlane.rotation.x = -Math.PI / 2;
    this.group.add(startPlane);
  }

  private buildKerbs(): void {
    const samples = this.spline.samples;
    const count = samples.length;
    const halfW = this.spline.trackWidth / 2;
    const kw = this.spline.kerbWidth;
    const kerbMat = new THREE.MeshStandardMaterial({ map: this.createKerbTexture(), roughness: 0.65 });

    for (const side of [-1, 1]) {
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];

      for (let i = 0; i <= count; i++) {
        const s = samples[i % count];
        const inner = s.position.clone().addScaledVector(s.right, side * halfW);
        const outer = s.position.clone().addScaledVector(s.right, side * (halfW + kw));
        const vCoord = (i / count) * (this.spline.totalLength / 3.5);

        if (side === 1) {
          positions.push(inner.x, inner.y + 0.035, inner.z, outer.x, outer.y + 0.07, outer.z);
        } else {
          positions.push(outer.x, outer.y + 0.07, outer.z, inner.x, inner.y + 0.035, inner.z);
        }
        uvs.push(0, vCoord, 1, vCoord);

        if (i < count) {
          const b = i * 2;
          indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, kerbMat);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private buildBarriers(): void {
    const samples = this.spline.samples;
    const count = samples.length;
    const offset = this.spline.barrierOffset;
    const wallHeight = 1.25;

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xd0d5dd,
      roughness: 0.7,
      metalness: 0.15
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x00b8d9,
      roughness: 0.45,
      metalness: 0.35
    });

    // Build continuous barrier ribbons + record physics segments
    const step = 4;
    for (const side of [-1, 1]) {
      const positions: number[] = [];
      const indices: number[] = [];
      const topPositions: number[] = [];
      const topIndices: number[] = [];

      let segIdx = 0;
      for (let i = 0; i <= count; i += step) {
        const s = samples[i % count];
        const p = s.position.clone().addScaledVector(s.right, side * offset);
        positions.push(p.x, p.y - 0.3, p.z, p.x, p.y + wallHeight, p.z);
        topPositions.push(p.x, p.y + wallHeight, p.z, p.x, p.y + wallHeight + 0.25, p.z);

        if (i < count) {
          const nextS = samples[(i + step) % count];
          const nextP = nextS.position.clone().addScaledVector(nextS.right, side * offset);
          this.barrierSegments.push({ start: p, end: nextP, height: wallHeight + 0.5 });

          const b = segIdx * 2;
          if (side === 1) {
            indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
            topIndices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
          } else {
            indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
            topIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
          }
        }
        segIdx++;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, wallMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);

      const topGeo = new THREE.BufferGeometry();
      topGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPositions, 3));
      topGeo.setIndex(topIndices);
      topGeo.computeVertexNormals();
      const topMesh = new THREE.Mesh(topGeo, railMat);
      this.group.add(topMesh);
    }
  }

  private buildStartFinishGantry(): void {
    const s0 = this.spline.samples[0];
    const gantry = new THREE.Group();
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.35 });
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.4, roughness: 0.4 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00a8cc,
      emissiveIntensity: 0.7
    });

    const span = this.spline.trackWidth + 3.2;
    const pillarGeo = new THREE.BoxGeometry(0.8, 7.2, 0.8);
    const pLeft = new THREE.Mesh(pillarGeo, pillarMat);
    pLeft.position.set(-span / 2, 3.6, 0);
    pLeft.castShadow = true;

    const pRight = new THREE.Mesh(pillarGeo, pillarMat);
    pRight.position.set(span / 2, 3.6, 0);
    pRight.castShadow = true;

    const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 1.2, 1.5, 1.1), bannerMat);
    beam.position.set(0, 6.7, 0);
    beam.castShadow = true;

    const neonStrip = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.22, 1.18), accentMat);
    neonStrip.position.set(0, 6.1, 0);

    // Starting lights (5 red pods)
    const lightPodMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xff1e38, emissiveIntensity: 0.9 });
    for (let i = -2; i <= 2; i++) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.2, 12), lightPodMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(i * 0.9, 5.75, 0.56);
      gantry.add(pod);
    }

    gantry.add(pLeft, pRight, beam, neonStrip);
    gantry.position.copy(s0.position);
    this.group.add(gantry);
  }

  private buildGrandstandsAndBuildings(): void {
    const standMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 });
    const seatBlueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.58 });
    const seatAccentMat = new THREE.MeshStandardMaterial({ color: 0xff465a, roughness: 0.58 });
    const vipGlassMat = new THREE.MeshStandardMaterial({
      color: 0x28d7ff,
      emissive: 0x0f2d44,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.85
    });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.25 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.7 });

    const spectatorSpecs: { x: number; y: number; z: number; phase: number }[] = [];

    const createStadiumStand = (x: number, y: number, z: number, rotY: number, length = 54, tiers = 6) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(length, 2.6, 14), standMat);
      base.position.y = 1.3;
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);

      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);

      for (let t = 0; t < tiers; t++) {
        const mat = t % 3 === 1 ? seatAccentMat : seatBlueMat;
        const localY = 2.9 + t * 0.95;
        const localZ = -4.8 + t * 1.9;
        const tier = new THREE.Mesh(new THREE.BoxGeometry(length - 0.8, 0.95, 2.0), mat);
        tier.position.set(0, localY, localZ);
        tier.castShadow = true;
        g.add(tier);

        // Populate spectators along this tier
        for (let sx = -length * 0.45; sx <= length * 0.45; sx += 1.45) {
          if (Math.random() > 0.72) continue; // Natural gaps
          const wx = x + sx * cosR + localZ * sinR;
          const wz = z - sx * sinR + localZ * cosR;
          spectatorSpecs.push({ x: wx, y: y + localY + 0.55, z: wz, phase: Math.random() * Math.PI * 2 });
        }
      }

      // Glass-fronted VIP Hospitality Suite Box along top rear
      const vipY = 3.2 + tiers * 0.95;
      const vipBox = new THREE.Mesh(new THREE.BoxGeometry(length - 2.0, 2.3, 3.2), vipGlassMat);
      vipBox.position.set(0, vipY, 5.2);
      g.add(vipBox);

      // Cantilevered stadium roof canopy + support trusses
      const roofY = vipY + 2.1;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 2.5, 0.42, 16.5), roofMat);
      roof.position.set(0, roofY, 0.4);
      roof.rotation.x = 0.14;
      roof.castShadow = true;
      g.add(roof);

      for (const sx of [-length * 0.42, 0, length * 0.42]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, roofY, 0.75), steelMat);
        pillar.position.set(sx, roofY * 0.5, 6.8);
        g.add(pillar);
      }

      g.position.set(x, y, z);
      g.rotation.y = rotY;
      this.group.add(g);
    };

    // Main Straight Mega F1 Grandstands
    createStadiumStand(-26, 0, -24, Math.PI / 2, 68, 7);
    createStadiumStand(-26, 0, -98, Math.PI / 2, 64, 7);
    // Turn 1 & Uphill Arena Stands
    createStadiumStand(10, 0.8, -262, -0.35, 58, 6);
    createStadiumStand(128, 3.8, -308, 0.15, 60, 6);
    // Chicane & Back Straight Stadium Bowl
    createStadiumStand(308, 7.5, -205, -Math.PI / 2, 56, 6);
    createStadiumStand(362, 2.0, 55, -Math.PI / 2, 64, 6);
    // Hairpin & Final Stadium Section
    createStadiumStand(275, 0.5, 198, Math.PI * 0.78, 60, 7);
    createStadiumStand(172, 0.2, 232, Math.PI, 68, 7);
    createStadiumStand(45, 2.2, 218, Math.PI, 54, 6);
    createStadiumStand(-48, 0.5, 145, Math.PI / 2.2, 54, 6);

    // Stadium Floodlight Towers (InstancedMesh = 2 draw calls)
    const towerPositions: [number, number, number][] = [
      [-36, 0, -60],
      [25, 1, -275],
      [295, 8, -240],
      [372, 2, 60],
      [172, 0, 246],
      [-55, 0, 150]
    ];
    const mastGeo = new THREE.CylinderGeometry(0.4, 0.75, 28, 8);
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });
    const headGeo = new THREE.BoxGeometry(7.5, 3.0, 0.8);
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe6f4ff,
      emissiveIntensity: 1.15
    });
    const masts = new THREE.InstancedMesh(mastGeo, mastMat, towerPositions.length);
    const heads = new THREE.InstancedMesh(headGeo, headMat, towerPositions.length);
    const dummy = new THREE.Object3D();
    towerPositions.forEach(([tx, ty, tz], idx) => {
      const yaw = Math.atan2(-tx + 130, -tz - 20);
      dummy.position.set(tx, ty + 14, tz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      masts.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tx, ty + 28.5, tz);
      dummy.rotation.set(0.22, yaw, 0);
      dummy.updateMatrix();
      heads.setMatrixAt(idx, dummy.matrix);
    });
    this.group.add(masts, heads);

    // Overhead F1 Pedestrian / Sponsor Bridge across back straight (sample 320)
    const bridgeSample = this.spline.samples[320];
    const bridgeGroup = new THREE.Group();
    const span = this.spline.trackWidth + 5;
    const bDeck = new THREE.Mesh(new THREE.BoxGeometry(span, 1.8, 3.2), standMat);
    bDeck.position.y = 6.8;
    bDeck.castShadow = true;
    const bTrim = new THREE.Mesh(
      new THREE.BoxGeometry(span + 0.4, 0.35, 3.4),
      new THREE.MeshStandardMaterial({ color: 0x28d7ff, emissive: 0x0b5f75, emissiveIntensity: 0.6 })
    );
    bTrim.position.y = 6.0;
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 7.2, 3.0), steelMat);
      leg.position.set(side * (span * 0.5), 3.6, 0);
      bridgeGroup.add(leg);
    }
    bridgeGroup.add(bDeck, bTrim);
    bridgeGroup.position.copy(bridgeSample.position);
    bridgeGroup.rotation.y = Math.atan2(bridgeSample.tangent.x, bridgeSample.tangent.z);
    this.group.add(bridgeGroup);

    // Pitlane / Paddock Control Tower & Team Garages on right of main straight
    const buildingMat = new THREE.MeshStandardMaterial({ color: 0x101927, roughness: 0.5, metalness: 0.3 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x28d7ff, roughness: 0.12, metalness: 0.85 });

    const paddock = new THREE.Mesh(new THREE.BoxGeometry(14, 7.5, 86), buildingMat);
    paddock.position.set(25, 3.75, -55);
    paddock.castShadow = true;
    paddock.receiveShadow = true;
    this.group.add(paddock);

    const glassStrip = new THREE.Mesh(new THREE.BoxGeometry(14.3, 2.2, 78), glassMat);
    glassStrip.position.set(25, 5.2, -55);
    this.group.add(glassStrip);

    // Race control tower
    const tower = new THREE.Mesh(new THREE.BoxGeometry(9, 21, 9), buildingMat);
    tower.position.set(27, 10.5, -8);
    tower.castShadow = true;
    this.group.add(tower);

    const towerDeck = new THREE.Mesh(new THREE.BoxGeometry(11.5, 3.6, 11.5), glassMat);
    towerDeck.position.set(27, 18.2, -8);
    this.group.add(towerDeck);

    // Instanced Spectators (2 draw calls for ~2500 spectators with varied team colors)
    if (spectatorSpecs.length > 0) {
      const bodyGeo = new THREE.BoxGeometry(0.42, 0.62, 0.28);
      const headGeo = new THREE.SphereGeometry(0.16, 6, 5);
      const crowdMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
      const headMat = new THREE.MeshStandardMaterial({ color: 0xd9b391, roughness: 0.8 });

      this.crowdBodyMesh = new THREE.InstancedMesh(bodyGeo, crowdMat, spectatorSpecs.length);
      this.crowdHeadMesh = new THREE.InstancedMesh(headGeo, headMat, spectatorSpecs.length);
      const palette = [0x28d7ff, 0x3478f6, 0xff465a, 0xffd34e, 0x32d69a, 0xf4f7fb, 0xff9d35];
      const col = new THREE.Color();

      spectatorSpecs.forEach((sp, i) => {
        this.crowdBaseTransforms.push(sp);
        dummy.position.set(sp.x, sp.y + 0.31, sp.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.crowdBodyMesh!.setMatrixAt(i, dummy.matrix);
        col.setHex(palette[i % palette.length]);
        this.crowdBodyMesh!.setColorAt(i, col);

        dummy.position.set(sp.x, sp.y + 0.76, sp.z);
        dummy.updateMatrix();
        this.crowdHeadMesh!.setMatrixAt(i, dummy.matrix);
      });
      this.group.add(this.crowdBodyMesh, this.crowdHeadMesh);
    }

    // Giant Trackside LED Jumbotrons (3 locations)
    const jumboCanvas = document.createElement('canvas');
    jumboCanvas.width = 512;
    jumboCanvas.height = 256;
    const jctx = jumboCanvas.getContext('2d')!;
    jctx.fillStyle = '#090e1a';
    jctx.fillRect(0, 0, 512, 256);
    jctx.strokeStyle = '#28D7FF';
    jctx.lineWidth = 6;
    jctx.strokeRect(8, 8, 496, 240);
    jctx.fillStyle = '#FFD34E';
    jctx.font = 'bold 34px sans-serif';
    jctx.fillText('GARDEN INTERNATIONAL CIRCUIT', 28, 56);
    jctx.fillStyle = '#32D69A';
    jctx.font = 'bold 26px monospace';
    jctx.fillText('P1  APEX F1-26     1:18.420', 28, 114);
    jctx.fillStyle = '#F4F7FB';
    jctx.fillText('P2  FORTUNER 4x4   1:42.110', 28, 154);
    jctx.fillStyle = '#FF9D35';
    jctx.fillText('P3  BULLET 350     1:48.890', 28, 194);
    jctx.fillStyle = '#28D7FF';
    jctx.font = 'bold 20px sans-serif';
    jctx.fillText('TRACK TEMP 41°C   •   LIVE TELEMETRY', 28, 232);

    const jumboTex = new THREE.CanvasTexture(jumboCanvas);
    jumboTex.colorSpace = THREE.SRGBColorSpace;
    const jumboScreenMat = new THREE.MeshStandardMaterial({
      map: jumboTex,
      emissiveMap: jumboTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.75,
      roughness: 0.2
    });
    const jumboLocs: [number, number, number, number][] = [
      [-18, 8.5, -132, 0.45],
      [195, 8.5, 218, Math.PI],
      [338, 9.0, -30, -Math.PI / 2]
    ];
    for (const [jx, jy, jz, jrot] of jumboLocs) {
      const jGroup = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(14.5, 7.6, 0.9), standMat);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 6.8), jumboScreenMat);
      scr.position.z = 0.48;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 7.0, 8), steelMat);
      post.position.y = -5.5;
      jGroup.add(frame, scr, post);
      jGroup.position.set(jx, jy, jz);
      jGroup.rotation.y = jrot;
      this.group.add(jGroup);
    }

    // Starting Grid Boxes behind Start/Finish Line
    const gridMat = new THREE.MeshBasicMaterial({ color: 0xf4f7fb });
    for (let slot = 0; slot < 6; slot++) {
      const side = slot % 2 === 0 ? -2.8 : 2.8;
      const zOff = 8 + slot * 7.5;
      const box = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.28), gridMat);
      box.rotation.x = -Math.PI / 2;
      box.position.set(side, 0.045, zOff);
      this.group.add(box);
    }

    // Trackside Marshal Posts with Animated Waving Flags
    const flagColors = [0x32d69a, 0xffd34e, 0x28d7ff];
    const flagGeo = new THREE.PlaneGeometry(1.4, 0.9, 1, 1);
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.6 });
    const marshalIndices = [25, 85, 165, 240, 310, 395, 445];
    this.flagsMesh = new THREE.InstancedMesh(flagGeo, flagMat, marshalIndices.length);
    const postGeo = new THREE.CylinderGeometry(0.05, 0.06, 3.2, 6);
    const postsMesh = new THREE.InstancedMesh(postGeo, steelMat, marshalIndices.length);
    const fCol = new THREE.Color();

    marshalIndices.forEach((sIdx, i) => {
      const s = this.spline.samples[sIdx % this.spline.samples.length];
      const p = s.position.clone().addScaledVector(s.right, -(this.spline.barrierOffset + 0.6));
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      dummy.position.set(p.x, p.y + 1.6, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postsMesh.setMatrixAt(i, dummy.matrix);

      this.flagBases.push({ pos: new THREE.Vector3(p.x, p.y + 2.7, p.z), yaw, phase: i * 1.1 });
      fCol.setHex(flagColors[i % flagColors.length]);
      this.flagsMesh!.setColorAt(i, fCol);
    });
    this.group.add(postsMesh, this.flagsMesh);
  }

  private createAsphaltNormalMap(): THREE.DataTexture {
    const size = 256;
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      const nx = 128 + (Math.random() - 0.5) * 42;
      const ny = 128 + (Math.random() - 0.5) * 42;
      data[i * 4] = nx;
      data[i * 4 + 1] = ny;
      data[i * 4 + 2] = 248;
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 48);
    tex.needsUpdate = true;
    return tex;
  }

  public updateAnimations(timeSec: number): void {
    if (this.cloudDomeMat) {
      this.cloudDomeMat.uniforms.uTime.value = timeSec;
    }
    // Animate waving marshal flags
    if (this.flagsMesh) {
      for (let i = 0; i < this.flagBases.length; i++) {
        const fb = this.flagBases[i];
        this.animDummy.position.set(fb.pos.x + 0.65, fb.pos.y, fb.pos.z);
        this.animDummy.rotation.set(
          Math.sin(timeSec * 4.5 + fb.phase) * 0.14,
          fb.yaw + Math.sin(timeSec * 3.2 + fb.phase) * 0.25,
          Math.cos(timeSec * 3.8 + fb.phase) * 0.08
        );
        this.animDummy.scale.set(1, 1, 1);
        this.animDummy.updateMatrix();
        this.flagsMesh.setMatrixAt(i, this.animDummy.matrix);
      }
      this.flagsMesh.instanceMatrix.needsUpdate = true;
    }

    // Subtle crowd cheering wave on Medium/High
    if (this.crowdBodyMesh && this.crowdHeadMesh && this.crowdBodyMesh.visible) {
      const step = 4; // Update 25% of spectators per frame for ultra-low CPU cost
      const start = Math.floor(timeSec * 60) % step;
      for (let i = start; i < this.crowdBaseTransforms.length; i += step) {
        const c = this.crowdBaseTransforms[i];
        const hop = Math.max(0, Math.sin(timeSec * 3.4 + c.phase)) * 0.16;
        this.animDummy.position.set(c.x, c.y + 0.31 + hop, c.z);
        this.animDummy.rotation.set(0, 0, 0);
        this.animDummy.scale.set(1, 1, 1);
        this.animDummy.updateMatrix();
        this.crowdBodyMesh.setMatrixAt(i, this.animDummy.matrix);

        this.animDummy.position.set(c.x, c.y + 0.76 + hop, c.z);
        this.animDummy.updateMatrix();
        this.crowdHeadMesh.setMatrixAt(i, this.animDummy.matrix);
      }
      this.crowdBodyMesh.instanceMatrix.needsUpdate = true;
      this.crowdHeadMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private buildTreesAndVegetation(): void {
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 3.6, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4e3524, roughness: 0.95 });
    // Organic leafy canopy clusters (LibreCorsa-style broad trees instead of cones)
    const crownGeo = new THREE.IcosahedronGeometry(2.7, 1);
    crownGeo.scale(1.25, 0.78, 1.15);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x355e28, roughness: 0.88, flatShading: true });
    const shrubGeo = new THREE.IcosahedronGeometry(0.95, 1);
    shrubGeo.scale(1.2, 0.7, 1.1);
    const shrubMat = new THREE.MeshStandardMaterial({ color: 0x447232, roughness: 0.9, flatShading: true });

    const treePositions: { x: number; y: number; z: number; scale: number }[] = [];
    const samples = this.spline.samples;

    // Scatter trees outside the track barriers
    for (let i = 0; i < 240; i++) {
      const rx = (Math.random() - 0.5) * 850 + 130;
      const rz = (Math.random() - 0.5) * 750 - 30;
      let tooClose = false;
      for (let j = 0; j < samples.length; j += 6) {
        const sp = samples[j].position;
        const dx = rx - sp.x;
        const dz = rz - sp.z;
        if (dx * dx + dz * dz < 26 * 26) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        treePositions.push({ x: rx, y: -0.35, z: rz, scale: 0.8 + Math.random() * 0.95 });
      }
    }

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length * 2);
    const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, Math.min(140, treePositions.length));
    // Skip shadow casting on 240+ trees to keep mobile & integrated GPUs smooth
    trunks.castShadow = false;
    crowns.castShadow = false;

    const dummy = new THREE.Object3D();
    treePositions.forEach((tp, idx) => {
      dummy.position.set(tp.x, tp.y + 1.8 * tp.scale, tp.z);
      dummy.scale.setScalar(tp.scale);
      dummy.rotation.y = Math.random() * Math.PI * 2;
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      // Primary & secondary organic canopy puffs
      dummy.position.set(tp.x, tp.y + 4.2 * tp.scale, tp.z);
      dummy.scale.setScalar(tp.scale);
      dummy.updateMatrix();
      crowns.setMatrixAt(idx * 2, dummy.matrix);

      dummy.position.set(tp.x + 1.1 * tp.scale, tp.y + 3.6 * tp.scale, tp.z - 0.8 * tp.scale);
      dummy.scale.setScalar(tp.scale * 0.72);
      dummy.updateMatrix();
      crowns.setMatrixAt(idx * 2 + 1, dummy.matrix);

      if (idx < shrubs.count) {
        dummy.position.set(tp.x + (Math.random() - 0.5) * 8, tp.y + 0.35, tp.z + (Math.random() - 0.5) * 8);
        dummy.scale.setScalar(0.7 + Math.random() * 0.7);
        dummy.updateMatrix();
        shrubs.setMatrixAt(idx, dummy.matrix);
      }
    });

    this.treesInstanced.push(trunks, crowns, shrubs);
    this.group.add(trunks, crowns, shrubs);
  }

  private buildStreetlights(): void {
    const samples = this.spline.samples;
    const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 7.5, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.6, roughness: 0.4 });
    const bulbGeo = new THREE.BoxGeometry(1.4, 0.2, 0.45);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff0cc,
      emissiveIntensity: 0.85
    });

    const lampIndices: number[] = [];
    for (let i = 0; i < samples.length; i += 20) {
      lampIndices.push(i);
    }

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampIndices.length);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampIndices.length);
    const dummy = new THREE.Object3D();

    lampIndices.forEach((sIdx, idx) => {
      const s = samples[sIdx];
      const side = idx % 2 === 0 ? 1 : -1;
      const p = s.position.clone().addScaledVector(s.right, side * (this.spline.barrierOffset + 1.2));
      const yaw = Math.atan2(s.right.x, s.right.z);

      dummy.position.set(p.x, p.y + 3.75, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);

      const bulbPos = p.clone().addScaledVector(s.right, -side * 0.7);
      dummy.position.set(bulbPos.x, p.y + 7.45, bulbPos.z);
      dummy.updateMatrix();
      bulbs.setMatrixAt(idx, dummy.matrix);
    });

    this.lampsInstanced.push(poles, bulbs);
    this.group.add(poles, bulbs);
  }

  private buildBrakingMarkersAndTires(): void {
    // Braking distance boards (150m, 100m, 50m) before Turn 1 & Hairpin
    const boardZones = [
      { idx: 42, label: '150' },
      { idx: 50, label: '100' },
      { idx: 58, label: '50' },
      { idx: 268, label: '150' },
      { idx: 276, label: '100' },
      { idx: 284, label: '50' }
    ];
    const samples = this.spline.samples;
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });

    for (const bz of boardZones) {
      const s = samples[bz.idx % samples.length];
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 64;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 128, 64);
      ctx.strokeStyle = '#28D7FF';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 124, 60);
      ctx.fillStyle = '#F4F7FB';
      ctx.font = 'bold 38px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bz.label, 64, 34);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.8, 0.08),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 })
      );
      const pos = s.position.clone().addScaledVector(s.right, -(this.spline.barrierOffset - 1.5));
      board.position.set(pos.x, pos.y + 1.25, pos.z);
      board.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);
      this.group.add(board);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 6), postMat);
      post.position.set(pos.x, pos.y + 0.6, pos.z);
      this.group.add(post);
    }

    // Instanced tire barrier stacks at key corners (1 draw call)
    const tireGeo = new THREE.TorusGeometry(0.36, 0.14, 6, 12);
    tireGeo.rotateX(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.9 });
    const cornerIndices = [70, 72, 74, 150, 152, 294, 296, 298, 390, 392];
    const tires = new THREE.InstancedMesh(tireGeo, tireMat, cornerIndices.length * 3);
    const dummy = new THREE.Object3D();
    let tIdx = 0;
    for (const cIdx of cornerIndices) {
      const s = samples[cIdx % samples.length];
      const base = s.position.clone().addScaledVector(s.right, this.spline.barrierOffset - 0.8);
      for (let stack = 0; stack < 3; stack++) {
        dummy.position.set(base.x, base.y + 0.2 + stack * 0.26, base.z);
        dummy.updateMatrix();
        tires.setMatrixAt(tIdx++, dummy.matrix);
      }
    }
    this.group.add(tires);

    // Instanced orange traffic cones at pit entry/exit & chicane edges (1 draw call)
    const coneGeo = new THREE.ConeGeometry(0.22, 0.65, 8);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6b1a, roughness: 0.45 });
    const coneSpots = [12, 16, 146, 154, 466, 470];
    const cones = new THREE.InstancedMesh(coneGeo, coneMat, coneSpots.length);
    coneSpots.forEach((sIdx, i) => {
      const s = samples[sIdx % samples.length];
      const p = s.position.clone().addScaledVector(s.right, this.spline.trackWidth * 0.5 + 0.6);
      dummy.position.set(p.x, p.y + 0.32, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cones.setMatrixAt(i, dummy.matrix);
    });
    this.group.add(cones);
  }

  private buildDistantMountains(): void {
    const mountainMat = new THREE.MeshStandardMaterial({
      color: 0x4b6377,
      roughness: 0.95,
      flatShading: true
    });
    const peaks = 24;
    const radius = 680;
    for (let i = 0; i < peaks; i++) {
      const angle = (i / peaks) * Math.PI * 2;
      const h = 65 + Math.random() * 95;
      const w = 95 + Math.random() * 80;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(w, h, 6), mountainMat);
      cone.position.set(
        Math.cos(angle) * radius + 120,
        h * 0.42 - 5,
        Math.sin(angle) * radius - 30
      );
      cone.rotation.y = Math.random() * Math.PI;
      this.group.add(cone);
    }
  }
}
