/** Runs a shader over a whole picture. */
import * as THREE from 'three';

const FULLSCREEN = 'varying vec2 at; void main() { at = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

export class Pass {
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  readonly uniforms: Record<string, THREE.IUniform>;
  private renderer: THREE.WebGLRenderer;
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(renderer: THREE.WebGLRenderer, uniforms: Record<string, THREE.IUniform>, fragmentShader: string, blending: THREE.Blending = THREE.NoBlending) {
    this.renderer = renderer;
    this.uniforms = uniforms;
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mesh = (this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: FULLSCREEN, fragmentShader, depthTest: false, depthWrite: false, blending, toneMapped: false })));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  /** Asks for the shader without waiting for it. */
  compile(): void {
    this.renderer.compile(this.scene, this.camera);
  }

  to(target: THREE.WebGLRenderTarget | null): void {
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
