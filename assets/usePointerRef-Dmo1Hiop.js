import{r as u,j as P}from"./react-CFxcfLad.js";import{u as O,C as I,e as G,V as H,b as y,P as V,c as N,I as A,S as U,D as $,a as q,B as D,A as j,L as Q,N as X,d as Y}from"./three-_mbRtr2R.js";import{ae as Z,a4 as J,ag as K,aG as ee,av as te}from"./boot-gMFUNmXA.js";function oe(){const a=u.useRef({elapsed:0,acc:0,frames:0,cooldown:0,stable:0,improved:!1,refresh:60,maxDt:0});return O((n,o)=>{const e=a.current,r=Math.min(o,.25);if(e.elapsed+=r,e.elapsed<2.5){r>.004&&r<.03&&(e.refresh=Math.max(e.refresh,Math.min(120,Math.round(1/r))));return}if(e.acc+=r,e.frames+=1,e.maxDt=Math.max(e.maxDt,r),e.cooldown>0&&(e.cooldown-=r),e.acc<2)return;const l=e.frames/e.acc;e.acc=0,e.frames=0;const f=e.maxDt;e.maxDt=0;const c=Z();if(l<e.refresh*.75&&e.cooldown<=0&&c.tier!=="low"&&c.tier!=="fallback"){J(`framerate ${Math.round(l)} fps (${Math.round(f*1e3)} ms max)`),e.cooldown=6,e.stable=0;return}l>=e.refresh*.95?(e.stable+=2,!e.improved&&e.stable>=12&&c.tier!==c.staticTier&&(K("framerate stable"),e.improved=!0)):e.stable=0}),null}function ge({children:a,onReady:n,className:o="",fov:e=30,cameraZ:r=10,near:l=.1,far:f=60}){const c=ee(),t=u.useRef(null),[x,m]=u.useState(!0);u.useEffect(()=>{const g=t.current;if(!g)return;const h=new IntersectionObserver(i=>m(i.some(s=>s.isIntersecting)),{rootMargin:"20% 0px"});return h.observe(g),()=>h.disconnect()},[]);const p=c.tier==="low";return P.jsx("div",{ref:t,className:`absolute inset-0 ${o}`,"aria-hidden":"true",style:{pointerEvents:"none"},children:P.jsxs(I,{dpr:c.dpr,flat:!0,frameloop:x?"always":"never",gl:{antialias:!p,alpha:!0,stencil:!1,depth:!0,powerPreference:"high-performance",failIfMajorPerformanceCaveat:!0,preserveDrawingBuffer:!1},camera:{fov:e,near:l,far:f,position:[0,0,r]},onCreated:({gl:g})=>{g.setClearColor(0,0),ae(g)},style:{pointerEvents:"none"},children:[P.jsx(oe,{}),a,n&&P.jsx(re,{onReady:n})]})})}function ae(a){const n=a.domElement,o=e=>{e.preventDefault();let r=!1;const l=()=>{r=!0};n.addEventListener("webglcontextrestored",l,{once:!0}),window.setTimeout(()=>{n.removeEventListener("webglcontextrestored",l),n.isConnected&&!r&&te()},1500)};n.addEventListener("webglcontextlost",o,!1)}function re({onReady:a}){const n=G(o=>o.gl);return u.useEffect(()=>{let o=0;return o=requestAnimationFrame(()=>{o=requestAnimationFrame(()=>a())}),()=>cancelAnimationFrame(o)},[n,a]),null}function he(a,n=0){const o=u.useRef(a?a.get():n);return u.useEffect(()=>{if(a)return o.current=a.get(),a.on("change",e=>{o.current=e})},[a]),o}function T(a,n,o,e){return a+(n-a)*(1-Math.exp(-o*e))}function ye(a,n,o){return o<=n?a>=o?1:0:Math.min(1,Math.max(0,(a-n)/(o-n)))}function xe(a){return a>=1?1:1-Math.pow(2,-10*a)}function W(){return{x:0,y:0,z:10,tx:0,ty:0,tz:0,fov:30}}function we({pose:a,progressRef:n,pointerRef:o,pointerDegrees:e=2.5,lambda:r=5,pointerLambda:l=3}){const f=G(g=>g.camera),c=u.useMemo(()=>W(),[]),t=u.useMemo(()=>W(),[]),x=u.useMemo(()=>new H,[]),m=u.useRef({x:0,y:0}),p=u.useRef(!0);return O((g,h)=>{const i=Math.min(h,.05);a(n.current,c),p.current?(Object.assign(t,c),p.current=!1):(t.x=T(t.x,c.x,r,i),t.y=T(t.y,c.y,r,i),t.z=T(t.z,c.z,r,i),t.tx=T(t.tx,c.tx,r,i),t.ty=T(t.ty,c.ty,r,i),t.tz=T(t.tz,c.tz,r,i),t.fov=T(t.fov,c.fov,r,i));const s=o?.current,v=s&&s.active?s.x:0,d=s&&s.active?s.y:0;m.current.x=T(m.current.x,v,l,i),m.current.y=T(m.current.y,d,l,i);const w=e*Math.PI/180,C=Math.hypot(t.x-t.tx,t.y-t.ty,t.z-t.tz),R=Math.sin(m.current.x*2*w)*C,S=Math.sin(-m.current.y*2*w)*C*.6;f.position.set(t.x+R,t.y+S,t.z),x.set(t.tx,t.ty,t.tz),f.lookAt(x),Math.abs(f.fov-t.fov)>.01&&(f.fov=t.fov,f.updateProjectionMatrix())}),null}const F={navy900:new y("#0d1b3d"),navy925:new y("#0a1530"),navy950:new y("#060d22"),cream:new y("#fbf9f4"),cream100:new y("#f5f0e6"),gold:new y("#c4a456"),gold400:new y("#e6c97d"),silver:new y("#d6dbe6"),silver400:new y("#9aa3b8"),sky:new y("#b3d2ef"),ink:new y("#0a1228"),glass:new y("#e9eef6"),glassEdge:new y("#d9e2ee")};new y;const ne=`
  attribute vec3 aFromPos;
  attribute vec3 aFromRot;
  attribute vec3 aToPos;
  attribute vec3 aToRot;
  attribute vec2 aSize;
  attribute float aDelay;
  attribute float aTint;
  attribute float aDrift;
  attribute float aSeed;

  uniform float uProgress;
  uniform float uTime;
  uniform float uDrift;
  uniform float uSettle;

  varying vec2 vUv;
  varying float vTint;
  varying float vDepth;
  varying float vSeed;

  mat3 rotXYZ(vec3 r) {
    float cx = cos(r.x), sx = sin(r.x);
    float cy = cos(r.y), sy = sin(r.y);
    float cz = cos(r.z), sz = sin(r.z);
    mat3 mx = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
    mat3 my = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
    mat3 mz = mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0);
    return mz * my * mx;
  }

  float expoOut(float t) { return t >= 1.0 ? 1.0 : 1.0 - pow(2.0, -10.0 * t); }

  // back.out très amorti (≈ 2 % de dépassement pour c1 = 0.35)
  float settle(float t, float c1) {
    float u = t - 1.0;
    return 1.0 + (c1 + 1.0) * u * u * u + c1 * u * u;
  }

  void main() {
    float span = max(0.0001, 1.0 - aDelay);
    float t = clamp((uProgress - aDelay) / span, 0.0, 1.0);
    float e = mix(expoOut(t), settle(t, 0.35), uSettle);

    vec3 pos = mix(aFromPos, aToPos, e);
    vec3 rot = mix(aFromRot, aToRot, e);

    // Flottement ambiant : trois sinus déphasés par graine, amplitude par instance.
    float k = uDrift * aDrift;
    pos.x += sin(uTime * 0.31 + aSeed * 6.2831) * 0.06 * k;
    pos.y += sin(uTime * 0.23 + aSeed * 3.1416) * 0.08 * k;
    rot.z += sin(uTime * 0.19 + aSeed * 2.0) * 0.02 * k;
    rot.x += sin(uTime * 0.27 + aSeed * 4.0) * 0.015 * k;

    vec3 local = vec3(position.xy * aSize, 0.0);
    vec3 world = rotXYZ(rot) * local + pos;

    vUv = uv;
    vTint = aTint;
    vSeed = aSeed;
    vec4 mv = modelViewMatrix * vec4(world, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`,se=`
  precision highp float;
  uniform vec3 uPaper;
  uniform vec3 uPaperEdge;
  uniform vec3 uCard;
  uniform vec3 uCardEdge;
  uniform vec3 uLine;
  uniform float uOpacity;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec3 uFog;
  uniform float uLines;

  varying vec2 vUv;
  varying float vTint;
  varying float vDepth;
  varying float vSeed;

  // Rectangle arrondi (SDF) dans l'espace UV, rayon r.
  float roundedRect(vec2 uv, float r) {
    vec2 q = abs(uv - 0.5) - (0.5 - r);
    return length(max(q, 0.0)) - r;
  }

  void main() {
    float d = roundedRect(vUv, 0.06);
    float aa = fwidth(d) * 1.2;
    float shape = 1.0 - smoothstep(-aa, aa, d);
    if (shape <= 0.001) discard;

    // Bord : légère baisse de luminosité vers les bords (matière).
    float edge = smoothstep(0.0, 0.18, -d);
    vec3 paper = mix(uPaperEdge, uPaper, edge);
    vec3 card = mix(uCardEdge, uCard, edge);
    vec3 base = mix(paper, card, vTint);

    // Lignes de texte suggérées : bandes horizontales très discrètes.
    float rows = 9.0 + floor(vSeed * 4.0);
    float y = fract(vUv.y * rows);
    float band = smoothstep(0.62, 0.66, y) * (1.0 - smoothstep(0.86, 0.9, y));
    float margin = smoothstep(0.1, 0.14, vUv.x) * (1.0 - smoothstep(0.74 + vSeed * 0.14, 0.8 + vSeed * 0.14, vUv.x));
    float top = smoothstep(0.1, 0.16, vUv.y) * (1.0 - smoothstep(0.82, 0.86, vUv.y));
    float lines = band * margin * top * uLines;
    vec3 lineCol = mix(uLine, vec3(1.0), vTint * 0.85);
    base = mix(base, lineCol, lines * mix(0.16, 0.10, vTint));

    // Brume de profondeur : les feuilles lointaines se fondent dans le fond.
    float fog = smoothstep(uFogNear, uFogFar, vDepth);
    vec3 col = mix(base, uFog, fog);
    float alpha = uOpacity * shape * (1.0 - fog * 0.85);
    gl_FragColor = vec4(col, alpha);
  }
`;function be({sheets:a,progressRef:n,opacity:o=1,drift:e=1,settleAmount:r=1,linesVisible:l=1,fog:f=F.navy950,fogNear:c=14,fogFar:t=34,renderOrder:x=0,cardColor:m=F.navy925,cardEdge:p=F.navy950}){const g=u.useRef(null),h=u.useMemo(()=>{const s=a.length,v=new V(1,1,1,1),d=new N;d.index=v.index,d.setAttribute("position",v.getAttribute("position")),d.setAttribute("uv",v.getAttribute("uv")),d.instanceCount=s;const w=new Float32Array(s*3),C=new Float32Array(s*3),R=new Float32Array(s*3),S=new Float32Array(s*3),E=new Float32Array(s*2),z=new Float32Array(s),k=new Float32Array(s),_=new Float32Array(s),B=new Float32Array(s);return a.forEach((M,b)=>{w.set(M.from.slice(0,3),b*3),C.set(M.from.slice(3,6),b*3),R.set(M.to.slice(0,3),b*3),S.set(M.to.slice(3,6),b*3),E.set(M.size,b*2),z[b]=M.delay,k[b]=M.tint,_[b]=M.drift,B[b]=b*7919%1e3/1e3}),d.setAttribute("aFromPos",new A(w,3)),d.setAttribute("aFromRot",new A(C,3)),d.setAttribute("aToPos",new A(R,3)),d.setAttribute("aToRot",new A(S,3)),d.setAttribute("aSize",new A(E,2)),d.setAttribute("aDelay",new A(z,1)),d.setAttribute("aTint",new A(k,1)),d.setAttribute("aDrift",new A(_,1)),d.setAttribute("aSeed",new A(B,1)),v.dispose(),d},[a]),i=u.useMemo(()=>new U({vertexShader:ne,fragmentShader:se,transparent:!0,depthWrite:!1,side:$,uniforms:{uProgress:{value:0},uTime:{value:0},uDrift:{value:e},uSettle:{value:r},uOpacity:{value:o},uLines:{value:l},uPaper:{value:F.cream},uPaperEdge:{value:F.cream100},uCard:{value:m},uCardEdge:{value:p},uLine:{value:F.navy900},uFog:{value:f},uFogNear:{value:c},uFogFar:{value:t}}}),[]);return u.useEffect(()=>{i.uniforms.uDrift.value=e,i.uniforms.uSettle.value=r,i.uniforms.uOpacity.value=o,i.uniforms.uLines.value=l,i.uniforms.uFog.value=f,i.uniforms.uFogNear.value=c,i.uniforms.uFogFar.value=t,i.uniforms.uCard.value=m,i.uniforms.uCardEdge.value=p},[i,e,r,o,l,f,c,t,m,p]),u.useEffect(()=>()=>{h.dispose(),i.dispose()},[h,i]),O(s=>{i.uniforms.uProgress.value=n.current,i.uniforms.uTime.value=s.clock.elapsedTime}),P.jsx("mesh",{ref:g,geometry:h,material:i,frustumCulled:!1,renderOrder:x})}const ie=`
  attribute float aT;
  attribute float aDelay;
  attribute float aWeight;
  varying float vT;
  varying float vDelay;
  varying float vWeight;
  void main() {
    vT = aT;
    vDelay = aDelay;
    vWeight = aWeight;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,ue=`
  precision highp float;
  uniform float uProgress;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vT;
  varying float vDelay;
  varying float vWeight;
  void main() {
    float span = max(0.0001, 1.0 - vDelay);
    float local = clamp((uProgress - vDelay) / span, 0.0, 1.0);
    // expo.out sur le tracé
    float e = local >= 1.0 ? 1.0 : 1.0 - pow(2.0, -10.0 * local);
    if (vT > e) discard;
    // Tête de tracé légèrement plus lumineuse, queue plus douce.
    float head = 1.0 - smoothstep(0.0, 0.12, e - vT);
    float fade = smoothstep(0.0, 0.08, vT) * (1.0 - smoothstep(0.92, 1.0, vT));
    float a = uOpacity * vWeight * (0.55 + 0.45 * head) * (0.6 + 0.4 * fade);
    gl_FragColor = vec4(uColor, a);
  }
`;function Se({lines:a,progressRef:n,color:o=F.sky,opacity:e=.35,renderOrder:r=1}){const l=u.useMemo(()=>{const x=a.length*12,m=new Float32Array(x*2*3),p=new Float32Array(x*2),g=new Float32Array(x*2),h=new Float32Array(x*2);let i=0;a.forEach(v=>{const d=v.weight??1;for(let w=0;w<12;w++){const C=w/12,R=(w+1)/12;for(const[S,E]of[[C,0],[R,1]]){const z=(i*2+E)*3;m[z]=v.a[0]+(v.b[0]-v.a[0])*S,m[z+1]=v.a[1]+(v.b[1]-v.a[1])*S,m[z+2]=v.a[2]+(v.b[2]-v.a[2])*S,p[i*2+E]=S,g[i*2+E]=v.delay,h[i*2+E]=d}i++}});const s=new q;return s.setAttribute("position",new D(m,3)),s.setAttribute("aT",new D(p,1)),s.setAttribute("aDelay",new D(g,1)),s.setAttribute("aWeight",new D(h,1)),s},[a]),f=u.useMemo(()=>new U({vertexShader:ie,fragmentShader:ue,transparent:!0,depthWrite:!1,blending:j,uniforms:{uProgress:{value:0},uColor:{value:o},uOpacity:{value:e}}}),[]);u.useEffect(()=>{f.uniforms.uColor.value=o,f.uniforms.uOpacity.value=e},[f,o,e]),u.useEffect(()=>()=>{l.dispose(),f.dispose()},[l,f]),O(()=>{f.uniforms.uProgress.value=n.current});const c=u.useMemo(()=>new Q(l,f),[l,f]);return P.jsx("primitive",{object:c,renderOrder:r,frustumCulled:!1})}const le=`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,fe=`
  precision highp float;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uSoft;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float a = pow(max(0.0, 1.0 - d), uSoft);
    gl_FragColor = vec4(uColor, a * uOpacity);
  }
`;function Ae({position:a=[0,0,-6],size:n=18,color:o=F.sky,opacity:e=.09,soft:r=2.2}){const l=u.useMemo(()=>new V(1,1),[]),f=u.useMemo(()=>new U({vertexShader:le,fragmentShader:fe,transparent:!0,depthWrite:!1,depthTest:!1,blending:j,uniforms:{uColor:{value:o},uOpacity:{value:e},uSoft:{value:r}}}),[]);return u.useEffect(()=>{f.uniforms.uColor.value=o,f.uniforms.uOpacity.value=e,f.uniforms.uSoft.value=r},[f,o,e,r]),u.useEffect(()=>()=>{l.dispose(),f.dispose()},[l,f]),P.jsx("mesh",{geometry:l,material:f,position:a,scale:[n,n,1],renderOrder:-10,frustumCulled:!1})}const ce=`
  attribute float aSeed;
  attribute float aSize;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uScale;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.05 + aSeed * 6.2831) * 0.6;
    p.y += sin(uTime * 0.04 + aSeed * 3.1416) * 0.5 + fract(uTime * 0.008 + aSeed) * 0.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float depth = -mv.z;
    gl_PointSize = aSize * uPixelRatio * uScale * (12.0 / max(1.0, depth));
    vAlpha = smoothstep(40.0, 8.0, depth) * (0.4 + 0.6 * fract(aSeed * 7.0));
    gl_Position = projectionMatrix * mv;
  }
`,me=`
  precision highp float;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.4, 1.0, d)) * vAlpha * uOpacity;
    gl_FragColor = vec4(uColor, a);
  }
`;function Te({count:a=90,spread:n=[22,12,16],center:o=[0,0,-4],color:e=F.silver,opacity:r=.22,scale:l=1,pixelRatioRef:f}){const c=u.useMemo(()=>{const m=Math.max(0,Math.floor(a)),p=new Float32Array(m*3),g=new Float32Array(m),h=new Float32Array(m);for(let s=0;s<m;s++){const v=L(s+1,2),d=L(s+1,3),w=L(s+1,5);p[s*3]=o[0]+(v-.5)*n[0],p[s*3+1]=o[1]+(d-.5)*n[1],p[s*3+2]=o[2]+(w-.5)*n[2],g[s]=L(s+1,7),h[s]=1.2+L(s+1,11)*2.2}const i=new q;return i.setAttribute("position",new D(p,3)),i.setAttribute("aSeed",new D(g,1)),i.setAttribute("aSize",new D(h,1)),i},[a,n,o]),t=u.useMemo(()=>new U({vertexShader:ce,fragmentShader:me,transparent:!0,depthWrite:!1,blending:a>0?j:X,uniforms:{uTime:{value:0},uPixelRatio:{value:1},uScale:{value:l},uColor:{value:e},uOpacity:{value:r}}}),[]);u.useEffect(()=>{t.uniforms.uColor.value=e,t.uniforms.uOpacity.value=r,t.uniforms.uScale.value=l},[t,e,r,l]),u.useEffect(()=>()=>{c.dispose(),t.dispose()},[c,t]),O(m=>{t.uniforms.uTime.value=m.clock.elapsedTime,t.uniforms.uPixelRatio.value=f?.current??m.gl.getPixelRatio()});const x=u.useMemo(()=>new Y(c,t),[c,t]);return P.jsx("primitive",{object:x,frustumCulled:!1})}function L(a,n){let o=0,e=1/n,r=a;for(;r>0;)o+=e*(r%n),r=Math.floor(r/n),e/=n;return o}function Fe(a){const n=u.useRef({x:0,y:0,active:0});return u.useEffect(()=>{if(!a||!window.matchMedia("(hover: hover) and (pointer: fine)").matches)return;const o=r=>{if(r.pointerType!=="mouse")return;const l=n.current;l.x=r.clientX/window.innerWidth-.5,l.y=r.clientY/window.innerHeight-.5,l.active=1},e=()=>{n.current.active=0};return window.addEventListener("pointermove",o,{passive:!0}),document.documentElement.addEventListener("pointerleave",e),()=>{window.removeEventListener("pointermove",o),document.documentElement.removeEventListener("pointerleave",e)}},[a]),n}export{we as C,Te as D,Ae as H,Se as L,F as P,be as S,ge as a,he as b,xe as e,ye as s,Fe as u};
