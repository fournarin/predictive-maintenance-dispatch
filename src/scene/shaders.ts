import * as THREE from "three";

/** Mirror image on a satin floor: smeared towards the viewer, stronger at a grazing angle. */
export const FLOOR_SHADER = {
  name: "SatinFloor",
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix; varying vec4 vUv4; varying vec3 vW;
    void main(){ vUv4=textureMatrix*vec4(position,1.); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv4; varying vec3 vW;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
    void main(){
      vec2 uv=vUv4.xy/vUv4.w; vec3 v=normalize(cameraPosition-vW);
      float wear=noise(vW.xy*1.7)*.6+noise(vW.xy*6.)*.4;
      vec3 c=vec3(0.); float n=0.;
      for(int i=-4;i<=4;i++){ float k=float(i); float w=exp(-k*k*.12); c+=min(textureLod(tDiffuse,uv+vec2((wear-.5)*.004,k*.0075),2.2+wear*.8).rgb,vec3(6.))*w; n+=w; }
      c/=n;
      float f=.04+.5*pow(1.-max(v.z,0.),3.);
      float fade=exp(-pow(length(vW.xy)/26.,4.));
      gl_FragColor=vec4(c*f*mix(.75,1.1,wear)*fade,1.);
    }`,
};

/** Last pass: filmic curve, a little falloff at the edges, and grain so the dark never bands. */
export const GRADE_SHADER = {
  name: "Grade",
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, uTime: { value: 0 }, uExposure: { value: 1.0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime,uExposure; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    void main(){
      vec3 c=texture2D(tDiffuse,vUv).rgb*uExposure;
      vec2 q=vUv-.5; c*=1.-dot(q,q)*.55;
      c=aces(c);
      c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
      c+=(hash(gl_FragCoord.xy+fract(uTime)*311.)-.5)/160.;
      gl_FragColor=vec4(c,1.);
    }`,
};
