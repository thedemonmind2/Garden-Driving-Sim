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
  private cloudsMesh!: THREE.InstancedMesh;
  private sunOffset = new THREE.Vector3(120, 180, 90);
  private currentWeather: WeatherPreset = 'golden_hour';
  private treesInstanced: THREE.InstancedMesh[] = [];
  private lampsInstanced: THREE.InstancedMesh[] = [];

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

    // Procedural Instanced Clouds (1 draw call)
    const cloudGeo = new THREE.SphereGeometry(18, 10, 8);
    cloudGeo.scale(2.6, 0.45, 1.4);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.85
    });
    const cloudCount = 34;
    this.cloudsMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < cloudCount; i++) {
      const ang = (i / cloudCount) * Math.PI * 2 + Math.random() * 0.3;
      const dist = 320 + Math.random() * 520;
      dummy.position.set(Math.cos(ang) * dist + 100, 125 + Math.random() * 65, Math.sin(ang) * dist - 40);
      dummy.rotation.y = Math.random() * Math.PI;
      dummy.scale.setScalar(0.8 + Math.random() * 1.4);
      dummy.updateMatrix();
      this.cloudsMesh.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(this.cloudsMesh);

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
    const cloudMat = this.cloudsMesh.material as THREE.MeshStandardMaterial;

    if (weather === 'sunny') {
      this.skyMat.map?.dispose();
      this.skyMat.map = this.createSkyTexture('#0b3b75', '#2a75c7', '#7cc0f5', '#dff0fc');
      this.sunLight.color.setHex(0xfffaf0);
      this.sunLight.intensity = 2.55;
      this.hemiLight.intensity = 0.85;
      this.sunOffset.set(90, 290, 70);
      this.sunDisc.position.set(280, 420, -480);
      this.sunDisc.visible = true;
      cloudMat.color.setHex(0xffffff);
      cloudMat.opacity = 0.72;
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
      cloudMat.color.setHex(0xfff1de);
      cloudMat.opacity = 0.85;
      this.scene.fog = new THREE.FogExp2(0xd8e2ea, 0.00078);
    } else if (weather === 'cloudy') {
      this.skyMat.map?.dispose();
      this.skyMat.map = this.createSkyTexture('#2b4568', '#4f7199', '#8aa3be', '#c7d2de');
      this.sunLight.color.setHex(0xeef4fa);
      this.sunLight.intensity = 1.55;
      this.hemiLight.intensity = 0.92;
      this.sunOffset.set(110, 210, 90);
      this.sunDisc.visible = false;
      cloudMat.color.setHex(0xdce4ee);
      cloudMat.opacity = 0.92;
      this.scene.fog = new THREE.FogExp2(0xc4d0dc, 0.00105);
    } else {
      // overcast
      this.skyMat.map?.dispose();
      this.skyMat.map = this.createSkyTexture('#475569', '#64748b', '#94a3b8', '#cbd5e1');
      this.sunLight.color.setHex(0xdde6f0);
      this.sunLight.intensity = 1.05;
      this.hemiLight.intensity = 1.05;
      this.sunOffset.set(80, 240, 60);
      this.sunDisc.visible = false;
      cloudMat.color.setHex(0xb8c4d0);
      cloudMat.opacity = 0.96;
      this.scene.fog = new THREE.FogExp2(0xb8c4d0, 0.00145);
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
    const trackMat = new THREE.MeshStandardMaterial({
      map: this.createAsphaltTexture(),
      bumpMap: asphaltBump,
      bumpScale: 0.025,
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
    const standMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.6 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4, metalness: 0.2 });

    const createGrandstand = (x: number, y: number, z: number, rotY: number, length = 36) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(length, 2.2, 10), standMat);
      base.position.y = 1.1;
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);

      for (let t = 0; t < 4; t++) {
        const tier = new THREE.Mesh(new THREE.BoxGeometry(length - 0.5, 0.9, 2.1), seatMat);
        tier.position.set(0, 2.5 + t * 0.95, -3 + t * 2.0);
        tier.castShadow = true;
        g.add(tier);
      }

      const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 1, 0.35, 11), roofMat);
      roof.position.set(0, 8.2, 0.5);
      roof.rotation.x = 0.12;
      roof.castShadow = true;
      g.add(roof);

      g.position.set(x, y, z);
      g.rotation.y = rotY;
      this.group.add(g);
    };

    // Main straight grandstands
    createGrandstand(-23, 0, -35, Math.PI / 2, 44);
    createGrandstand(-23, 0, -90, Math.PI / 2, 40);
    // Hairpin & stadium grandstands
    createGrandstand(175, 0.2, 224, Math.PI, 42);
    createGrandstand(295, 5.2, -75, -Math.PI / 2.2, 34);

    // Pitlane / Paddock Control Tower & Garages on right of main straight
    const buildingMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.25 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.8 });

    const paddock = new THREE.Mesh(new THREE.BoxGeometry(12, 6.5, 62), buildingMat);
    paddock.position.set(24, 3.25, -45);
    paddock.castShadow = true;
    paddock.receiveShadow = true;
    this.group.add(paddock);

    const glassStrip = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1.8, 56), glassMat);
    glassStrip.position.set(24, 4.6, -45);
    this.group.add(glassStrip);

    // Race control tower
    const tower = new THREE.Mesh(new THREE.BoxGeometry(8, 18, 8), buildingMat);
    tower.position.set(26, 9, -8);
    tower.castShadow = true;
    this.group.add(tower);

    const towerDeck = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.2, 10.5), glassMat);
    towerDeck.position.set(26, 15.5, -8);
    this.group.add(towerDeck);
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
    trunks.castShadow = true;
    crowns.castShadow = true;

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
