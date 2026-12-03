import * as THREE from 'three'

// Extract bright linear radiance before tone mapping. Blur on a quarter-size
// target, then add a small amount back without softening the original surface.
export function makeHalation(renderer: THREE.WebGLRenderer) {
  const beauty = new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:2})
  const small = () => new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false})
  const horizontal=small(), vertical=small()
  const quad=new THREE.BufferGeometry()
  quad.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  const camera=new THREE.Camera(), scene=new THREE.Scene()
  const vertexShader='varying vec2 uv0; void main(){uv0=position.xy*.5+.5;gl_Position=vec4(position,1.0);}'
  const makePass=(fragmentShader:string,uniforms:THREE.ShaderMaterialParameters['uniforms'])=>new THREE.ShaderMaterial({
    depthTest:false,depthWrite:false,blending:THREE.NoBlending, vertexShader,fragmentShader,uniforms
  })
  const blur=makePass(`
    uniform sampler2D image; uniform vec2 stepUV; uniform float extractLight; varying vec2 uv0;
    vec3 sampleLight(vec2 p) {
      vec3 c=texture2D(image,p).rgb;
      return c*mix(1.,smoothstep(.64,1.5,max(max(c.r,c.g),c.b)),extractLight);
    }
    void main(){
      vec3 sum=sampleLight(uv0)*.227;
      sum+=(sampleLight(uv0+stepUV*1.385)+sampleLight(uv0-stepUV*1.385))*.316;
      sum+=(sampleLight(uv0+stepUV*3.23)+sampleLight(uv0-stepUV*3.23))*.0705;
      gl_FragColor=vec4(sum,1.);
    }`, {image:{value:beauty.texture},stepUV:{value:new THREE.Vector2()},extractLight:{value:1}})
  const composite=makePass(`
    uniform sampler2D beauty, halo; varying vec2 uv0;
    void main(){
      vec4 base=texture2D(beauty,uv0);
      vec3 glow=texture2D(halo,uv0).rgb*.105;
      float a=clamp(base.a+max(max(glow.r,glow.g),glow.b)*.40,0.,1.);
      gl_FragColor=vec4((base.rgb+glow)/max(.0001,a),a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,{beauty:{value:beauty.texture},halo:{value:vertical.texture}})
  const mesh=new THREE.Mesh(quad,blur); mesh.frustumCulled=false; scene.add(mesh)
  function resize(w:number,h:number) {
    beauty.setSize(w,h)
    horizontal.setSize(Math.max(1,Math.ceil(w/4)),Math.max(1,Math.ceil(h/4)))
    vertical.setSize(horizontal.width,horizontal.height)
  }
  function render(subject:THREE.Scene,eye:THREE.Camera) {
    renderer.setRenderTarget(beauty); renderer.render(subject,eye)
    mesh.material=blur
    blur.uniforms.image.value=beauty.texture; blur.uniforms.extractLight.value=1
    blur.uniforms.stepUV.value.set(1.2/horizontal.width,0)
    renderer.setRenderTarget(horizontal); renderer.render(scene,camera)
    blur.uniforms.image.value=horizontal.texture; blur.uniforms.extractLight.value=0
    blur.uniforms.stepUV.value.set(0,1.2/vertical.height)
    renderer.setRenderTarget(vertical);renderer.render(scene,camera)
    mesh.material=composite
    renderer.setRenderTarget(null);renderer.render(scene,camera)
  }
  function dispose() {
    for(const resource of [beauty,horizontal,vertical,blur,composite,quad]) resource.dispose()
  }
  return {resize,render,dispose}
}
