import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const MotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    uStrength: { value: 0.0 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    varying vec2 vUv;
    void main() {
      if (uStrength <= 0.0005) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      vec2 center = vec2(0.5, 0.45);
      vec2 dir = vUv - center;
      vec4 sum = texture2D(tDiffuse, vUv) * 0.4;
      sum += texture2D(tDiffuse, vUv - dir * uStrength * 0.35) * 0.25;
      sum += texture2D(tDiffuse, vUv - dir * uStrength * 0.7) * 0.2;
      sum += texture2D(tDiffuse, vUv - dir * uStrength * 1.05) * 0.15;
      gl_FragColor = sum;
    }
  `
};

export class PostProcessingPipeline {
  public readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly motionBlurPass: ShaderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.2,
      0.35,
      0.92
    );
    this.composer.addPass(this.bloomPass);

    this.motionBlurPass = new ShaderPass(MotionBlurShader);
    this.composer.addPass(this.motionBlurPass);

    this.composer.addPass(new OutputPass());
  }

  public setSpeed(speedKmh: number, bloomEnabled: boolean): void {
    this.bloomPass.enabled = bloomEnabled;
    const norm = THREE.MathUtils.clamp((speedKmh - 115) / 220, 0, 1);
    this.motionBlurPass.uniforms.uStrength.value = norm * 0.018;
  }

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  public render(): void {
    this.composer.render();
  }
}
