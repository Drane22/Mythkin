import * as THREE from 'three';
import { stream } from './rng';
import type { Mythos } from './mythos';

// One wind field for every summon. The central clearing leaves room for the seeded terrain.
export function meadow(reduced: boolean) {
  const r = stream('sanctuary', 'grass');
  const points: number[] = [], tint: number[] = [], tip: number[] = [];
  const height = (x: number, z: number) =>
    -0.18 + Math.min(1, Math.max(0, Math.hypot(x,z)-1.6)) *
      (0.1 * Math.sin(x*2+z) + 0.065 * Math.cos(3*z-x));
  function vertex(x:number, z:number, h:number, c:number) {
    points.push(x, height(x,z)+h, z);
    tip.push(Math.max(0,h));
    tint.push(c);
  }
  for (let x=-10; x<10; x+=0.25) for (let z=-6; z<4; z+=0.25) {
    const a = x+0.25, b = z+0.25;
    if (Math.hypot(x,z)<1.35) continue;
    const tone = r.range(0.04,0.16);
    vertex(x,z,0,tone); vertex(x,b,0,tone); vertex(a,b,0,tone);
    vertex(a,b,0,tone); vertex(a,z,0,tone); vertex(x,z,0,tone);
    if (Math.hypot(x,z)<1.85) continue;
    for (let j=0; j<3; j++) {
      const u=r.range(x,a), v=r.range(z,b), h=r.range(0.06,0.23);
      vertex(u-0.029,v,-0.01,0.16); vertex(u+0.029,v,-0.01,0.16);
      vertex(u+r.range(-0.08,0.08),v,h,r.range(0.45,1));
    }
    // Flower heads use the same wind and depth pass as the grass.
    if (r.chance(.09) && z > -3) {
      const tone = r.chance(.54) ? -1 : -2;
      for (let i=0; i<3; i++) {
        const u=r.range(x,a), v=r.range(z,b), h=r.range(.16,.28);
        vertex(u-.03,v,h,tone); vertex(u+.03,v,h,tone); vertex(u,v,h+.04,tone);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geo.setAttribute('tone',new THREE.Float32BufferAttribute(tint,1));
  geo.setAttribute('tip',new THREE.Float32BufferAttribute(tip,1));
  const uniforms = { time:{value:0}, base:{value:new THREE.Color()}, accent:{value:new THREE.Color()} };
  const material = new THREE.ShaderMaterial({
    uniforms, side:THREE.DoubleSide,
    vertexShader: `
      uniform float time;
      attribute float tone, tip;
      varying float t;
      void main(){
        vec3 p=position;
        p.x += tip * 0.32 * sin(1.75*time + p.x*2.2 + p.z*1.4);
        t=tone < 0. ? tone : tone * smoothstep(-6.,0.,p.z) * (.6+.2*sin(p.x*3.2 + p.z*3.8));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform vec3 base,accent;
      varying float t;
      void main(){
        vec3 petals = t < -1.5 ? vec3(.67,.33,.96) : vec3(1.,.72,.19);
        gl_FragColor=vec4(t<0. ? petals : mix(base,accent,t),1.);
      }`,
  });
  const mesh = new THREE.Mesh(geo,material);
  return {
    mesh,
    set(myth:Mythos, time:number) {
      uniforms.time.value = reduced ? 0 : time;
      uniforms.base.value.set(myth.ground.side).multiplyScalar(0.32);
      uniforms.accent.value.set(myth.ground.grass[0]).multiplyScalar(1.45);
    },
    dispose(){ geo.dispose(); material.dispose(); },
  };
}
