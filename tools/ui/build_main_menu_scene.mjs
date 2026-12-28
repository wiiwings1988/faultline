import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {createCanvas, loadImage as loadCanvasImage} from '@napi-rs/canvas'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const worktreeRoot = path.resolve(__dirname, '../..')
const repoRoot = fs.existsSync(path.join(worktreeRoot, 'experiments/environment-03/review/r3/Faultline-Environment-03.html'))
  ? worktreeRoot
  : path.resolve(worktreeRoot, '../..')
// Linked worktrees need not contain a second copy of the pinned 03.3 study.
const env033Path = process.env.FAULTLINE_ENV_03_HTML || path.join(repoRoot, 'experiments/environment-03/review/r3/Faultline-Environment-03.html')
const outAssetDir = path.join(worktreeRoot, 'assets/ui/main-menu/scene')
const outPackFile = path.join(
  worktreeRoot,
  'src/presentation/ui/pages/main-menu/scene/packs/faultline-03-diorama.js',
)

fs.mkdirSync(outAssetDir, {recursive: true})
fs.mkdirSync(path.dirname(outPackFile), {recursive: true})

const snapshot = fs.readFileSync(env033Path, 'utf8')
const snapSha = crypto.createHash('sha256').update(snapshot).digest('hex')
if (snapSha !== '5c1f8d49d97372fe0d8e3d6466ac3a92c5b94ba138a54ad9bb8de2df2f4f5787') {
  throw new Error('Unexpected Faultline-Environment-03.html SHA-256: ' + snapSha)
}

// 1. Ensure Zerg Creep hypha field binary & compact 4-quadrant full-luma WebP exist in assets/ui/main-menu/scene/
const bioMatch = /const bioEncoded="([A-Za-z0-9+/=]+)";/.exec(snapshot)
if (!bioMatch) throw new Error('Missing bioEncoded in work/scene.html')
const bioRawBytes = Buffer.from(bioMatch[1], 'base64')
fs.writeFileSync(path.join(outAssetDir, 'bio.bin'), bioRawBytes)

{
  const W = 1024, H = 896
  const field = new Uint8Array(W * H * 4)
  for (let i = 0; i < field.length; i += 4) field[i] = 255
  for (let z = 0, j = 0; z < H; z++) {
    const x = bioRawBytes[j] + 256 * bioRawBytes[j + 1]
    const last = x + bioRawBytes[j + 2] + 256 * bioRawBytes[j + 3]
    j += 4
    for (let at = (z * W + x) * 4, end = (z * W + last) * 4; at < end; at++) field[at] = bioRawBytes[j++]
  }
  const bioCanvas = createCanvas(W * 2, H * 2)
  const bioCtx = bioCanvas.getContext('2d')
  const bioImgData = bioCtx.createImageData(W * 2, H * 2)
  const offsets = [[0, 0], [W, 0], [0, H], [W, H]]
  for (let z = 0; z < H; z++) {
    for (let x = 0; x < W; x++) {
      const src = (z * W + x) * 4
      for (let ch = 0; ch < 4; ch++) {
        const v = field[src + ch]
        const dst = ((z + offsets[ch][1]) * (W * 2) + (x + offsets[ch][0])) * 4
        bioImgData.data[dst] = v
        bioImgData.data[dst + 1] = v
        bioImgData.data[dst + 2] = v
        bioImgData.data[dst + 3] = 255
      }
    }
  }
  bioCtx.putImageData(bioImgData, 0, 0)
  fs.writeFileSync(path.join(outAssetDir, 'bio-luma4.webp'), bioCanvas.toBuffer('image/webp', 86))

  const landPngPath = path.join(worktreeRoot, 'assets/environment/coastal/02/land-source.png')
  const landImg = await loadCanvasImage(landPngPath)
  const landCanvas = createCanvas(landImg.width, landImg.height)
  landCanvas.getContext('2d').drawImage(landImg, 0, 0)
  fs.writeFileSync(path.join(outAssetDir, 'land-source.webp'), landCanvas.toBuffer('image/webp', 88))
}

// 2. Extract Block 1 (WebGL2 Environment-03.3 peninsula terrain, Creep, snow & weather core)
const script1Start = snapshot.indexOf('</main><script>') + '</main><script>'.length
const script1End = snapshot.indexOf('\n</script>\n<script>\nconst reviewTextures=', script1Start)
if (script1Start < 15 || script1End < 0) throw new Error('Cannot locate script1 boundaries')
let core = snapshot.slice(script1Start, script1End)

function patch(tag, replacement) {
  const first = core.indexOf(tag)
  if (first === -1 || first !== core.lastIndexOf(tag)) {
    throw new Error('Patch anchor missing or ambiguous: ' + tag.slice(0, 96))
  }
  core = core.replace(tag, () => replacement)
}

// Strip embedded base64 blobs from core & bind weatherFX directly to local `battle3`
core = core.replace(/const bioEncoded="[A-Za-z0-9+/=]+";/, '')
core = core.replace(/,raw:\{"hero":"[\s\S]*?"\}\}/, '}')
patch('window.battle3=', 'battle3=')
core = core.replaceAll("typeof window!=='undefined'&&window.battle3&&window.battle3.", 'battle3&&battle3.')

// Upload pre-unpacked 1024x896 RGBA8 Creep hypha field decoded from 4-quadrant Luma WebP
patch(
  `     const bytes=atob(bioEncoded)
     const field=new Uint8Array(1024*896*4)
     for(let i=0;i<field.length;i+=4)field[i]=255
     for(let z=0,j=0;z<896;z++){
        let x=bytes.charCodeAt(j)+256*bytes.charCodeAt(j+1)
        const last=x+bytes.charCodeAt(j+2)+256*bytes.charCodeAt(j+3)
        j+=4
        for(let at=(z*1024+x)*4,end=(z*1024+last)*4;at<end;at++)field[at]=bytes.charCodeAt(j++)
     }`,
  `     const field=bioField||new Uint8Array(1024*896*4)`,
)

// 3. Add GLSL ramp floor & terrain elevation helper to shared shader header so ground/cliff
//    classification, basalt UVs, snow cover, sandstorm & Zerg Creep follow the right-side uphill ramp
patch(
  `float envTravel(float t){
 return envWind.z*(.78*t+(.22/.9)*(1.-cos(.9*t))+(.13/2.1)*(cos(.8)-cos(2.1*t+.8)))*70.;
}
`,
  `float envTravel(float t){
 return envWind.z*(.78*t+(.22/.9)*(1.-cos(.9*t))+(.13/2.1)*(cos(.8)-cos(2.1*t+.8)))*70.;
}
float rampCenterGL(float x){return -8.-.115*clamp(x-890.,0.,520.);}
float rampHalfWGL(float x){return 82.+24.*smoothstep(1105.,1340.,x);}
float rampFloorGL(vec2 p){
 float u1=smoothstep(885.,1210.,p.x),u2=smoothstep(1210.,1410.,p.x);
 return -.17+72.*u1+10.*u2;
}
vec2 basaltUvGL(vec2 p){
 float ux=p.x/1152.;
 if(ux>.96)ux=.96-abs(mod(ux-.96,1.84)-.92);
 return vec2(ux,.5+p.y/842.);
}
`,
)

// Fix reference frag & monsoonFrag ground-vs-cliff slope mask + UV fold on the uphill ramp
patch(
  ` if(mat==5||mat==11){
   vec2 uv=vec2(p.x/1152.,.5+p.y/842.);
   float rock=mat==11?1.:smoothstep(1.,12.,abs(pos.y));`,
  ` if(mat==5||mat==11){
   vec2 uv=basaltUvGL(p);
   float relY=pos.y-rampFloorGL(p);
   float rock=mat==11?1.:smoothstep(1.,12.,max(abs(relY),(1.-N.y)*18.));`,
)

patch(
  ` if(shelf){
   float rock=mat==11?1.:smoothstep(.9,9.,abs(pos.y));
   float grit=fb(p*.108),erosion=fb(p*.017);
   float diagonal=p.x-.55*p.y+33.*(erosion-.53);
   float shaft=1.-smoothstep(28.,145.,abs(diagonal-682.));
   float subShaft=1.-smoothstep(8.,74.,abs(diagonal-434.));
   float plane=1.-smoothstep(.1,11.,abs(pos.y));`,
  ` if(shelf){
   float relY2=pos.y-rampFloorGL(p);
   float rock=mat==11?1.:smoothstep(.9,9.,max(abs(relY2),(1.-N.y)*18.));
   float grit=fb(p*.108),erosion=fb(p*.017);
   float diagonal=p.x-.55*p.y+33.*(erosion-.53);
   float shaft=1.-smoothstep(28.,145.,abs(diagonal-682.));
   float subShaft=1.-smoothstep(8.,74.,abs(diagonal-434.));
   float plane=1.-smoothstep(.1,11.,max(abs(relY2),(1.-N.y)*18.));`,
)

patch(
  ` if(mat==5||mat==11){
    float slope=mat==11?1.:smoothstep(.42,8.9,abs(pos.y));
    float fine=n(g*.772),grit=fb(g*.157),crustMix=fb(p*.034);
    vec2 uv=vec2(p.x/1152.,.5+p.y/842.);
    vec3 grain=texture(basalt,uv).rgb;
    vec3 signs=texture(apron,vec2(uv.x,.5+p.y/576.)).rgb;`,
  ` if(mat==5||mat==11){
    float relY=pos.y-rampFloorGL(p);
    float slope=mat==11?1.:smoothstep(.42,8.9,max(abs(relY),(1.-N.y)*18.));
    float fine=n(g*.772),grit=fb(g*.157),crustMix=fb(p*.034);
    vec2 uv=basaltUvGL(p);
    vec3 grain=texture(basalt,uv).rgb;
    vec3 signs=texture(apron,vec2(uv.x,.5+p.y/576.)).rgb;
    signs.gb*=1.-smoothstep(935.,1015.,p.x);`,
)

patch(
  `    water=(.73*pool+.27*film)*(1.-slope);`,
  `    float rampGrade=smoothstep(890.,955.,p.x)*(1.-smoothstep(1180.,1235.,p.x));
    water=(.73*pool+.27*film)*(1.-slope)*(1.-.68*rampGrade);`,
)

// Snow & sand skyPrograms relative to rampFloorGL(p)
patch(
  `    float cliffS=smoothstep(3.,23.,abs(pos.y));`,
  `    float cliffS=smoothstep(3.,23.,max(abs(pos.y-rampFloorGL(p)),(1.-N.y)*24.));`,
)
patch(
  ` float heightMask=1.-smoothstep(1.,13.+gust*8.,pos.y);`,
  ` float heightMask=1.-smoothstep(1.,13.+gust*8.,max(0.,pos.y-rampFloorGL(p)));`,
)

// Widen 03.3 haboob sandwall, blizzard spindrift & pressure-shockwave volume across the uphill ramp entrance
patch(
  ` float ceiling=weather==4?222.:weather==3?148.:40.;
 vec3 lo=vec3(12.,.35,-195.),hi=vec3(1145.,ceiling,190.);`,
  ` float ceiling=weather==4?285.:weather==3?218.:118.;
 vec3 lo=vec3(12.,.35,-205.),hi=vec3(1410.,ceiling,195.);`,
)
patch(
  `vec3 localDust(vec3 p,float travel){
 vec2 displacement=envOffset(dustTime,p.xz);`,
  `vec3 localDust(vec3 pWorld,float travel){
 float floorH=max(0.,rampFloorGL(pWorld.xz));
 if(pWorld.y<floorH-.4)return vec3(0.);
 vec3 p=vec3(pWorld.x,max(0.,pWorld.y-floorH),pWorld.z);
 vec2 displacement=envOffset(dustTime,p.xz);`,
)
patch(
  ` float margin=smoothstep(12.,40.,p.x)*(1.-smoothstep(1112.,1145.,p.x));
 margin*=smoothstep(-195.,-168.,p.z)*(1.-smoothstep(161.,190.,p.z));`,
  ` float margin=smoothstep(12.,40.,p.x)*(1.-smoothstep(1365.,1410.,p.x));
 margin*=smoothstep(-205.,-172.,p.z)*(1.-smoothstep(164.,195.,p.z));`,
)

// 4. Carve the closed right-side cliff wall into a C^1 uphill canyon ramp entrance
patch(
  `function grotto(x,z){
 const f=z-lip(x),r=wall(x)-z,off=max(-x+6,x-1156),d=max(f,r,off)
 if(d<-12)return -.17
 const a=wave(12,x/95,z/72),b=wave(69,x/40,z/41),c=wave(6,x/13,z/19),e=wave(7,x/4,z/5)
 const base=clamp((d+12)/33,0,1)
 if(f>0&&off<0)return -.17-clamp(f/10,0,1)*(4.5+f*(1.1+a)+7*b+25*c+8*e)
 return -.17+base*(4+(a-.35)*21+b*20+c*17+e*9+min(d*.44,82)*(.45+b*1.45))
}`,
  `function smoothRamp(a,b,x){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
function rampCenterZ(x){return -8-.115*clamp(x-890,0,520)}
function rampHalfW(x){return 82+24*smoothRamp(1105,1340,x)}
function rampFloorY(x,z=0){
 const u1=smoothRamp(885,1210,x),u2=smoothRamp(1210,1410,x)
 const ripple=u1*1.25*(wave(19,x/28,z/26)-.48)
 return -.17+72*u1+10*u2+ripple
}
function grotto(x,z){
 const f=z-lip(x),r=wall(x)-z
 const shoulder=min(x-965,abs(z-rampCenterZ(x))-rampHalfW(x))
 const off=max(-x+6,shoulder,x-1445),d=max(f,r,off)
 const floorY=rampFloorY(x,z)
 if(d<-12)return floorY
 const a=wave(12,x/95,z/72),b=wave(69,x/40,z/41),c=wave(6,x/13,z/19),e=wave(7,x/4,z/5)
 const base=clamp((d+12)/33,0,1)
 const rockRise=floorY+base*(4+(a-.35)*21+b*20+c*17+e*9+min(max(0,d)*.44,82)*(.45+b*1.45))
 if(f>0){
  const seaDrop=-.17-clamp(f/10,0,1)*(4.5+f*(1.1+a)+7*b+25*c+8*e)
  return mix(seaDrop,rockRise,smoothRamp(-12,24,max(off,r)))
 }
 return rockRise
}`,
)

// Refine terrain mesh density across the new ramp corridor & add flanking shoulder boulders
patch(
  ` for(let x=-1270;x<=2420;x+=x<-97||x>1240?62:8)xs.push(x)
 for(let z=-2050;z<=2210;z+=z<-505||z>460?57:z<-184||z>173?7:38)zs.push(z)`,
  ` for(let x=-1270;x<=2420;x+=x<-97||x>1470?62:8)xs.push(x)
 for(let z=-2050;z<=2210;z+=z<-505||z>460?57:z<-184||z>173?7:16)zs.push(z)`,
)

patch(
  ` for(let i=0;i<560;i++){
   const x=-60+rnd()*1280,size=3+pow(rnd(),1.9)*22
   const rear=i%2
   const z=rear?wall(x)-rnd()*110:lip(x)+rnd()*52,y=grotto(x,z)
   if(y<-118)continue
   rock(x,rear?y-8:y-6,z,size,rear?size*1.4:8+size*.82)
 }`,
  ` for(let i=0;i<560;i++){
   const x=-60+rnd()*1480,size=3+pow(rnd(),1.9)*22
   const rear=i%2
   const z=rear?wall(x)-rnd()*110:lip(x)+rnd()*52,y=grotto(x,z)
   if(y<-118)continue
   rock(x,rear?y-8:y-6,z,size,rear?size*1.4:8+size*.82)
 }
 for(let i=0;i<118;i++){
   const x=930+rnd()*450,side=i%2?1:-1
   const z=rampCenterZ(x)+side*(rampHalfW(x)+16+rnd()*56),y=grotto(x,z)
   if(y<-25)continue
   const size=4.5+pow(rnd(),1.6)*17
   rock(x,y-6,z,size,9+size*1.18)
 }`,
)

patch(
  ` for(let i=0;i<2650;i++){
  const x=rnd()*1160,z=(rnd()-.5)*448,y=grotto(x,z)
  if(y<-8||hypot(x-333,z-25)<136)continue`,
  ` for(let i=0;i<2850;i++){
  const x=rnd()*1410,z=(rnd()-.5)*448,y=grotto(x,z)
  if(y<-8||hypot(x-333,z-25)<142||(x<215&&abs(z-10)<188)||(x>895&&y-rampFloorY(x,z)>6))continue`,
)

// Ground shore grass & battle pennants accurately on grotto(x,z), framing the ramp entrance
patch(
  `   const count=round((arid?6:11)+r()*9),root=min(.5,grotto(x,z))-.72`,
  `   const count=round((arid?6:11)+r()*9),root=grotto(x,z)-.72`,
)
patch(
  `[1087,19,16,15]`,
  `[898,84,16,15]`,
)
patch(
  ` function pennant(x,z,s,shade,flagSeed){
   const top=66*s,base=0`,
  ` function pennant(x,z,s,shade,flagSeed){
   const base=max(0,grotto(x,z)),top=base+66*s`,
)
patch(
  `   b.cyl(x,top*.51,z,.84*s,1.5*s,top*1.03,7,steel,2)
   b.cyl(x,4,z,2.6,4.2,9,8,dark,0)
   for(let f of [.18,.54,.66,.962,1.017])
     b.cyl(x,f*top,z,1.6,1.8,1.8,7,f>.9?sun:oxide,0)
   for(let d of [-1,1]){
     b.rod([x+d*9,1,z],[x,23*s,z],.71,dark,2,5)
     b.rod([x,top*.61,z],[x+d*14,2,z+d*2],.245,steel,2,4)
     b.box(x+d*9,1.5,z,5,2.8,6,oxide,.7)
   }
   b.cyl(x,top*1.045,z,.76,1.08,2,7,'#d5ac6b',3)`,
  `   const mast=66*s
   b.cyl(x,base+mast*.51,z,.84*s,1.5*s,mast*1.03,7,steel,2)
   b.cyl(x,base+4,z,2.6,4.2,9,8,dark,0)
   for(let f of [.18,.54,.66,.962,1.017])
     b.cyl(x,base+f*mast,z,1.6,1.8,1.8,7,f>.9?sun:oxide,0)
   for(let d of [-1,1]){
     b.rod([x+d*9,base+1,z],[x,base+23*s,z],.71,dark,2,5)
     b.rod([x,base+mast*.61,z],[x+d*14,base+2,z+d*2],.245,steel,2,4)
     b.box(x+d*9,base+1.5,z,5,2.8,6,oxide,.7)
   }
   b.cyl(x,base+mast*1.045,z,.76,1.08,2,7,'#d5ac6b',3)`,
)
patch(
  `       const X=x+.5+u2*l,Y=top*.963-v*h-droop+u*u*1.2*a,Z=z-u*l*.235`,
  `       const X=x+.5+u2*l,Y=base+(66*s)*.963-v*h-droop+u*u*1.2*a,Z=z-u*l*.235`,
)
patch(
  `[[441,161,1.13,'#c84b26',21],[783,201,.86,'#ce552a',65],[927,-179,1.12,'#a34624',27],[336,-153,.94,'#b14b2a',39],[118,166,.78,'#b95622',31],[639,-186,.89,'#b3522a',54],[1000,181,1.06,'#cc6430',74]]`,
  `[[441,161,1.13,'#c84b26',21],[783,201,.86,'#ce552a',65],[927,-179,1.12,'#a34624',27],[336,-153,.94,'#b14b2a',39],[118,166,.78,'#b95622',31],[639,-186,.89,'#b3522a',54],[1000,181,1.06,'#cc6430',74],[968,-102,1.05,'#c44d25',83]]`,
)
// Fix vertex shader flag mast scale recovery when pennant base > 0
patch(
  `     float scale=(pt.y+oldDroop-u*u*1.2*a)/max(1.,66.*.963-q*24.);`,
  `     float baseH=max(0.,rampFloorGL(pt.xz));
     float scale=clamp((pt.y-baseH+oldDroop-u*u*1.2*a)/max(1.,66.*.963-q*24.),.65,1.35);`,
)

// 5. Drape 3D Snow Blanket & Zerg Creep seamlessly up the right-side ramp using exact elevTex (R32F)
const elevHelperGLSL = `uniform highp sampler2D elevMap;
float elevAt(vec2 p){
 vec2 g=vec2(clamp(p.x/1440.,0.,1.)*255.,clamp((p.y+256.)/512.,0.,1.)*127.);
 ivec2 i0=ivec2(floor(g)),i1=min(i0+ivec2(1),ivec2(255,127));
 vec2 f=g-vec2(i0);
 float h00=texelFetch(elevMap,i0,0).r,h10=texelFetch(elevMap,ivec2(i1.x,i0.y),0).r;
 float h01=texelFetch(elevMap,ivec2(i0.x,i1.y),0).r,h11=texelFetch(elevMap,i1,0).r;
 return mix(mix(h00,h10,f.x),mix(h01,h11,f.x),f.y);
}
`

patch(
  `const powderVert=header+"uniform mat4 projection;\\nuniform sampler2D heightmap;\\nuniform float cellWidth;\\nout vec3 world;\\nvoid main(){\\n vec2 p=vec2(float(gl_VertexID/2),float(gl_InstanceID+(gl_VertexID%2)))*cellWidth;\\n vec2 uv=(p+.5)/vec2(1152.,512.);\\n float height=textureLod(heightmap,uv,0.).r*15.9375;\\n world=vec3(p.x,height-.26,p.y-256.);\\n gl_Position=projection*vec4(world,1.);\\n}\\n"`,
  `const powderVert=header+${JSON.stringify(
    elevHelperGLSL +
    `uniform mat4 projection;
uniform sampler2D heightmap;
uniform float cellWidth;
out vec3 world;
void main(){
 vec2 p=vec2(float(gl_VertexID/2),float(gl_InstanceID+(gl_VertexID%2)))*cellWidth;
 vec2 uv=(p+.5)/vec2(1408.,512.);
 float height=textureLod(heightmap,uv,0.).r*15.9375;
 vec2 wz=vec2(p.x,p.y-256.);
 float ground=max(-.17,elevAt(wz))+.17;
 world=vec3(wz.x,ground+height-.26,wz.y);
 gl_Position=projection*vec4(world,1.);
}
`)}`,
)

patch(
  ` vec2 p=world.xz,stepP=1./vec2(1152.,512.),uv=(p+vec2(.5,256.5))*stepP;`,
  ` vec2 p=world.xz,stepP=1./vec2(1408.,512.),uv=(p+vec2(.5,256.5))*stepP;`,
)

const hyphaRampSamplerGLSL = `vec4 sampleHyphaRamp(sampler2D hypha,vec2 p){
 vec2 px=1./vec2(1024.,896.);
 if(p.x<=1024.){
  vec2 uv=((p-vec2(640.,-240.))*2.+.5)*px;
  return textureLod(hypha,clamp(uv,vec2(.001),vec2(.999)),0.);
 }
 float rc=rampCenterGL(p.x),rw=rampHalfWGL(p.x);
 float foldX=1024.-abs(mod(p.x-1024.,336.)-168.);
 float localZ=clamp((p.y-rc)*(84./max(40.,rw))-14.,-232.,198.);
 vec2 uv=((vec2(foldX,localZ)-vec2(640.,-240.))*2.+.5)*px;
 vec4 q=textureLod(hypha,clamp(uv,vec2(.002),vec2(.998)),0.);
 float wallClimb=max(0.,elevAt(p)-rampFloorGL(p));
 float edge=max(abs(p.y-rc)/(rw+14.),wallClimb/9.5);
 float coreR=min(q.r,.16+.28*smoothstep(.35,.95,edge));
 q.r=mix(coreR,1.,smoothstep(.82,1.12,edge));
 return q;
}
`

patch(
  `const bioVert=header+"// Weather-03 material slice. Atlas and GPU interface are inherited from Weather-02.\\n// R: arrival, G: relief, B: feeding strands, A: vesicles. No gameplay attributes.\\nuniform mat4 projection;\\nuniform sampler2D hypha, heightmap;\\nuniform float colonized, time, vigor;\\nuniform int climate;\\nout vec3 world;\\n\\nfloat tissueHeightB(vec4 q){\\n float body=smoothstep(.003,.071,colonized-q.r);\\n float breath=.048*sin(1.47*time-15.*q.r)*vigor;\\n // The continuous bed carries the vessels; vessels are not separate ropes.\\n return .10+body*(2.04+.92*q.g+.46*q.a+breath);\\n}\\nfloat snowSupportB(vec2 p){\\n vec2 uv=(p+vec2(.5,256.5))/vec2(1152.,512.);\\n vec2 dx=vec2(3./1152.,0.),dz=vec2(0.,3./512.);\\n float s=textureLod(heightmap,uv,0.).r;\\n // Bridge the smallest cuts rather than sinking the new membrane into footprints.\\n s=max(s,textureLod(heightmap,uv+dx,0.).r);\\n s=max(s,textureLod(heightmap,uv-dx,0.).r);\\n s=max(s,textureLod(heightmap,uv+dz,0.).r);\\n s=max(s,textureLod(heightmap,uv-dz,0.).r);\\n return max(0.,s*15.9375-.26);\\n}\\nvoid main(){\\n vec2 ij=vec2(float(gl_VertexID/2),float(gl_InstanceID+(gl_VertexID%2)));\\n vec2 p=vec2(640.,-240.)+ij*2.;\\n vec4 q=textureLod(hypha,(ij*4.+.5)/vec2(1024.,896.),0.);\\n float height=tissueHeightB(q);\\n if(climate==3)height+=snowSupportB(p);\\n world=vec3(p.x,height,p.y);\\n gl_Position=projection*vec4(world,1.);\\n}\\n"`,
  `const bioVert=header+${JSON.stringify(
    elevHelperGLSL +
    hyphaRampSamplerGLSL +
    `uniform mat4 projection;
uniform sampler2D hypha, heightmap;
uniform float colonized, time, vigor;
uniform int climate;
out vec3 world;
float tissueHeightB(vec4 q){
 float body=smoothstep(.003,.071,colonized-q.r);
 float breath=.048*sin(1.47*time-15.*q.r)*vigor;
 return .10+body*(2.04+.92*q.g+.46*q.a+breath);
}
float snowSupportB(vec2 p){
 vec2 uv=(p+vec2(.5,256.5))/vec2(1408.,512.);
 vec2 dx=vec2(3./1408.,0.),dz=vec2(0.,3./512.);
 float s=textureLod(heightmap,uv,0.).r;
 s=max(s,textureLod(heightmap,uv+dx,0.).r);
 s=max(s,textureLod(heightmap,uv-dx,0.).r);
 s=max(s,textureLod(heightmap,uv+dz,0.).r);
 s=max(s,textureLod(heightmap,uv-dz,0.).r);
 return max(0.,s*15.9375-.26);
}
void main(){
 vec2 ij=vec2(float(gl_VertexID/2),float(gl_InstanceID+(gl_VertexID%2)));
 vec2 p=vec2(640.,-240.)+ij*4.;
 vec4 q=sampleHyphaRamp(hypha,p);
 float ground=max(-.17,elevAt(p))+.17;
 float height=ground+tissueHeightB(q);
 if(climate==3)height+=snowSupportB(p);
 world=vec3(p.x,height,p.y);
 gl_Position=projection*vec4(world,1.);
}
`)}`,
)

const esc = s => JSON.stringify(s).slice(1, -1)

patch(
  `uniform highp sampler2D hypha, heightmap, shadows, noiseMap;`,
  esc(elevHelperGLSL + hyphaRampSamplerGLSL) + `uniform highp sampler2D hypha, heightmap, shadows, noiseMap;`,
)

patch(
  esc(` vec2 p=world.xz,px=1./vec2(1024.,896.);
 vec2 uv=((p-vec2(640.,-240.))*2.+.5)*px;
 vec4 q=textureLod(hypha,uv,0.);
 float d=colonized-q.r,small=noiseB(.77*p);
 float front=d+(small-.5)*.007;
 if(front<=-.008||q.r>.978)discard;
 vec2 dx=vec2(px.x,0.),dz=vec2(0.,px.y);
 vec4 qL=textureLod(hypha,uv-dx,0.),qR=textureLod(hypha,uv+dx,0.);
 vec4 qU=textureLod(hypha,uv-dz,0.),qD=textureLod(hypha,uv+dz,0.);
 float a=textureLod(hypha,uv-4.*dx,0.).g,b=textureLod(hypha,uv+4.*dx,0.).g;
 float c=textureLod(hypha,uv-4.*dz,0.).g,e=textureLod(hypha,uv+4.*dz,0.).g;`),
  esc(` vec2 p=world.xz;
 vec4 q=sampleHyphaRamp(hypha,p);
 float d=colonized-q.r,small=noiseB(.77*p);
 float front=d+(small-.5)*.007;
 if(front<=-.008||q.r>.978)discard;
 vec2 stepW=vec2(.5,0.),stepZ=vec2(0.,.5);
 vec4 qL=sampleHyphaRamp(hypha,p-stepW),qR=sampleHyphaRamp(hypha,p+stepW);
 vec4 qU=sampleHyphaRamp(hypha,p-stepZ),qD=sampleHyphaRamp(hypha,p+stepZ);
 float a=sampleHyphaRamp(hypha,p-4.*stepW).g,b=sampleHyphaRamp(hypha,p+4.*stepW).g;
 float c=sampleHyphaRamp(hypha,p-4.*stepZ).g,e=sampleHyphaRamp(hypha,p+4.*stepZ).g;`),
)

patch(
  `   vec4 groundSnow=textureLod(heightmap,(p+vec2(.5,256.5))/vec2(1152.,512.),0.);`,
  `   vec4 groundSnow=textureLod(heightmap,(p+vec2(.5,256.5))/vec2(1408.,512.),0.);`,
)

// Expand powderShelf & snowLayer & colonyLayer draw widths to cover x in [0..1408]
// + skip redundant 2.88 MB snow texture uploads when powderShelf hasn't changed, halve strip mesh density,
//   dithered 12-slab haboob raymarching, throttled static terrain shadowFbo, and pooled spark uniform buffers.
patch(
  ` let powderPass=null,cover=null`,
  ` let powderPass=program(powderVert,powderFrag),cover=tex(true),lastPowderVer=-1`,
)
patch(
  ` g.texImage2D(T,0,g.RGBA8,1152,512,0,g.RGBA,g.UNSIGNED_BYTE,v.powder)
   bind(q,'shadows',0,shadow);bind(q,'noiseMap',1,noise)`,
  ` if(v.powder._ver!==lastPowderVer){lastPowderVer=v.powder._ver;g.texImage2D(T,0,g.RGBA8,1408,512,0,g.RGBA,g.UNSIGNED_BYTE,v.powder)}
   bind(q,'shadows',0,shadow);bind(q,'noiseMap',1,noise);bind(q,'elevMap',5,elevTex)`,
)
patch(
  `   g.uniform1f(q('cellWidth'),2)`,
  `   g.uniform1f(q('cellWidth'),4)`,
)
patch(
  `   g.drawArraysInstanced(g.TRIANGLE_STRIP,0,1154,256)`,
  `   g.drawArraysInstanced(g.TRIANGLE_STRIP,0,706,128)`,
)
patch(
  `   bind(q,'heightmap',4,v.powder?cover:matAtlas);bind(q,'hypha',5,matAtlas)`,
  `   bind(q,'heightmap',4,v.powder?cover:matAtlas);bind(q,'hypha',5,matAtlas);bind(q,'elevMap',6,elevTex)`,
)
patch(
  `   g.drawArraysInstanced(g.TRIANGLE_STRIP,0,514,224)`,
  `   g.drawArraysInstanced(g.TRIANGLE_STRIP,0,378,112)`,
)
patch(
  `vec2 off=p-center;\\n   float angle=6.2831853*hashB(id+cycle+57.);`,
  `vec2 off=p-center;if(dot(off,off)>115.)continue;\\n   float angle=6.2831853*hashB(id+cycle+57.);`,
)
patch(
  ` int count=clamp(slabs,24,32);
 float travel=envTravel(dustTime),transmission=1.;
 vec3 scattered=vec3(0.);
 for(int i=0;i<32;i++){
   if(i>=count||transmission<.11)break;
   // More samples near the ground endpoint, with explicit interval lengths.
   // Fixed world integration produces no camera-locked noise or temporal jitter.
   float u0=clamp(float(i)/float(count),0.,1.),u1=clamp(float(i+1)/float(count),0.,1.);`,
  ` int count=clamp(slabs,4,16);
 float travel=envTravel(dustTime),transmission=1.;
 float jitter=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
 vec3 scattered=vec3(0.);
 for(int i=0;i<16;i++){
   if(i>=count||transmission<.11)break;
   float u0=clamp((float(i)+jitter*.38)/float(count),0.,1.),u1=clamp((float(i+1)+jitter*.38)/float(count),0.,1.);`,
)
patch(
  `     g.uniform1i(l('slabs'),28)`,
  `     g.uniform1i(l('slabs'),v.slabs??9)`,
)
// Pre-compile all 4 weather terrain shaders upfront behind the curtain so switching weather hits 0 glLinks
patch(
  ` const cast=program(vert,shadowFrag), body=[null,null,null,program(vert,environment(3)),null], compose=program(quadVert,filmFrag), sprites=program(decalVert,decalFrag)`,
  ` const cast=program(vert,shadowFrag), body=[null,program(vert,environment(1)),program(vert,environment(2)),program(vert,environment(3)),program(vert,environment(4))], compose=program(quadVert,filmFrag), sprites=program(decalVert,decalFrag)`,
)
patch(
  ` let W=0,H=0`,
  ` let W=0,H=0,shadowTick=0,lastShadowLook=-1,lastShadowCx=NaN,lastShadowCy=NaN,lastShadowDiam=NaN
 const sparkPosBuf=new Float32Array(24),sparkEneBuf=new Float32Array(24)
 function uploadSparks(loc,sparks){
   const n=min(6,sparks.length)
   g.uniform1i(loc('lightCount'),n)
   if(!n)return
   for(let i=0;i<n;i++){
     const p=sparks[i].position,e=sparks[i].energy,o=i*4
     sparkPosBuf[o]=p[0];sparkPosBuf[o+1]=p[1];sparkPosBuf[o+2]=p[2];sparkPosBuf[o+3]=p[3]
     sparkEneBuf[o]=e[0];sparkEneBuf[o+1]=e[1];sparkEneBuf[o+2]=e[2];sparkEneBuf[o+3]=e[3]
   }
   g.uniform4fv(loc('sources[0]'),sparkPosBuf,0,n*4)
   g.uniform4fv(loc('emission[0]'),sparkEneBuf,0,n*4)
 }`,
)
patch(
  `   g.uniform1i(q('lightCount'),v.sparks.length)
   if(v.sparks.length){
     g.uniform4fv(q('sources[0]'),new Float32Array(v.sparks.flatMap(s=>s.position)))
     g.uniform4fv(q('emission[0]'),new Float32Array(v.sparks.flatMap(s=>s.energy)))
   }
   g.bindVertexArray(quad)`,
  `   uploadSparks(q,v.sparks)
   g.bindVertexArray(quad)`,
)
patch(
  `   g.uniform1i(q('lightCount'),v.sparks.length)
   if(v.sparks.length){
     g.uniform4fv(q('sources[0]'),new Float32Array(v.sparks.flatMap(s=>s.position)))
     g.uniform4fv(q('emission[0]'),new Float32Array(v.sparks.flatMap(s=>s.energy)))
   }
   // Use the underlying terrain's depth and water mask.`,
  `   uploadSparks(q,v.sparks)
   // Use the underlying terrain's depth and water mask.`,
)
patch(
  `  g.uniform1i(loc('lightCount'),v.sparks.length)
  if(v.sparks.length>0){
   g.uniform4fv(loc('sources[0]'),new Float32Array(v.sparks.flatMap(s=>s.position)))
   g.uniform4fv(loc('emission[0]'),new Float32Array(v.sparks.flatMap(s=>s.energy)))
  }`,
  `  uploadSparks(loc,v.sparks)`,
)
patch(
  `  g.bindFramebuffer(F,shadowFbo);g.viewport(0,0,shadowSize,shadowSize)
  g.enable(g.DEPTH_TEST);g.clear(g.DEPTH_BUFFER_BIT)
  meshes(cast(),true)`,
  `  g.enable(g.DEPTH_TEST)
  const shadowMoved=v.look!==lastShadowLook||!(abs(v.cx-lastShadowCx)<.05&&abs(v.cy-lastShadowCy)<.05&&abs(v.diameter-lastShadowDiam)<.1)
  if(shadowMoved||(!v.staticShadowOnce&&(shadowTick++&3)===0)){
   lastShadowLook=v.look;lastShadowCx=v.cx;lastShadowCy=v.cy;lastShadowDiam=v.diameter
   if(shadowMoved)shadowTick=1
   g.bindFramebuffer(F,shadowFbo);g.viewport(0,0,shadowSize,shadowSize)
   g.clear(g.DEPTH_BUFFER_BIT)
   meshes(cast(),true)
  }`,
)

patch(
  ` const W=1152,H=512,n=W*H`,
  ` const W=1408,H=512,n=W*H`,
)
patch(
  ` let lastT=-100,ref=null`,
  ` let lastT=-100,ref=null,ver=0`,
)
patch(
  `   if(!force&&ref===scene&&t>=lastT&&t-lastT<.048)return stamp`,
  `   if(!force&&ref===scene&&t>=lastT&&t-lastT<.115)return stamp`,
)
patch(
  `     stamp[p+3]=min(255,round(lip*3.9))
   }
   return stamp`,
  `     stamp[p+3]=min(255,round(lip*3.9))
   }
   stamp._ver=++ver
   return stamp`,
)
patch(
  `   const shore=S((lip(x)-z-3)/20)*S((z+250)/15)*S((x-4)/17)*S((1149-x)/11)`,
  `   const cliffMask=S(1-max(0,grotto(x,z)-rampFloorY(x,z)-2.5)/9)
   const shore=S((lip(x)-z-3)/20)*S((z+250)/15)*S((x-4)/17)*S((1396-x)/14)*cliffMask`,
)

// Allow makeTracks to accept direct miners/units list on ramp
patch(
  `     for(const a of [scene.hero,...scene.squads.flat(),...scene.foes]){
       if(a.hp<=0||a.kind===4||a.kind>=12)continue`,
  `     for(const a of [scene.hero,...scene.squads.flat(),...scene.foes]){
       if(!a||a.hp<=0||a.kind===4||a.kind>=12)continue`,
)

// 6. Clean up old #07 hub tower beacons, 6-wheel shuttle drizzle spray, and 2D shot/death lines
patch(
  ` // Condensation from the rear cooling vents. Wind is shared with the squall.
 for(const sign of [-1,1]){
    const x=333+sign*21
    for(let j=0;j<9;j++){
      const u=(t*.49+j/9+sign*.184+1)%1
      const p=at(x+u*(wet?33:19)+sin(12*u+j*.32)*u*3,-18-8*u,91+u*42)
      const a=(wet?.087:.049)*sin(PI*u)*(.69+.31*sin(j*73+5*u))
      glow(p,(6+u*20)*p.mag,'#bdd5db',a,.95,true)
    }
    beacon(at(333+25*sign,106,26),'#ff922f',.67,.69,true)
    beacon(at(333+51*sign,97.63,31.57),lamp,.66,.78,true)
    beacon(at(333+40*sign,1,sign<0?124:117),sign<0?'#ff5022':'#ffac45',.68,.42+.45*pow(.5+.5*sin(t*3.9+sign*.26),5))
 }
 const core=at(333,25,108),s=core.mag
 glow(core,45*s,'#6cd1ff',.31+.058*sin(t*2.1),.75)
 glow(core,18*s,'#9ee9ff',.51,.71)
 glow(core,7*s,'#ecffff',.84,.62)`,
  ` // Formal SC2 Command Center owns its own beacons & illuminated windows on the pad.`,
)

patch(
  ` // Same path and phase as the seven ore carriers. Evaluate their previous
 // position analytically. Spray subsides near either end of each shuttle.
 const mines=[[168,160],[110,192],[72,249],[60,304],[90,355],[140,394],[193,412]]
 for(let i=0;i<mines.length;i++){
   const [x,y]=mines[i],a=i*PI/6,vx=270-76*sin(a)-x,vy=298-125*cos(a)-y
   const phase=(t*(.145+i*.006)+.607*i)*TAU,rate=sin(phase)
   const speed=abs(rate)*min(1,hypot(vx,vy*ZM)/112)
   if(speed<.23)continue
   for(let j=0;j<3;j++){
     const u=(t*1.58+i*.51+j/3)%1
     const f=.52-.305*cos(phase-u*.62)-(rate<0?-1:1)*.118
     haze(x+vx*f+u*11,y+vy*f+2.6*sin(i+j*4),1+u*7,8+u*13,4+u*6,.14*sin(u*PI)*speed)
   }
 }`,
  ` // Formal SCV miners operate directly on the mineral line.`,
)

// Follow uphill canyon ramp floor in 03.3 weatherFX rain, snow, sand & wind
patch(
  `       const brine=baseZ>lip(baseX)+10,ground=brine?-28.8:.2,peak=245+layer*44+energy*88;`,
  `       const brine=baseZ>lip(baseX)+10,ground=brine?-28.8:baseX>885?max(.2,rampFloorY(baseX,baseZ)+.35):.2,peak=245+layer*44+energy*88;`,
)
patch(
  `         if(x<8||x>1144||z<wall(x)+12||(!landBrine&&z>lip(x)-9))continue;
         const p=project(x,z,landBrine?-28.8:.2);`,
  `         if(x<8||x>1385||z<wall(x)+12||(!landBrine&&z>lip(x)-9))continue;
         const p=project(x,z,landBrine?-28.8:grotto(x,z)+.35);`,
)
patch(
  `     const lift=S*(2.5+shape*4)*sin(t*1.4+phase*PI*2+q*4)*sin(q*PI);
     const height=max(.6,.6+peak*(1-q)+lift),head=displace(t,baseX,baseZ,height),p=project(head.x,head.z,height);`,
  `     const groundS=baseX>885?max(0,rampFloorY(baseX,baseZ)):0;
     const lift=S*(2.5+shape*4)*sin(t*1.4+phase*PI*2+q*4)*sin(q*PI);
     const height=groundS+max(.6,.6+peak*(1-q)+lift),head=displace(t,baseX,baseZ,height),p=project(head.x,head.z,height);`,
)
patch(
  `     const tailHeight=max(.6,.6+peak*(1-oldQ)+oldLift);`,
  `     const tailHeight=groundS+max(.6,.6+peak*(1-oldQ)+oldLift);`,
)
patch(
  `       const mh=max(.6,.6+peak*(1-mq)+ml),mp=displace(mt,x0+X*md+SX*ms+base.sx,z0+Z*md+SZ*ms+base.sz,mh);`,
  `       const mh=groundS+max(.6,.6+peak*(1-mq)+ml),mp=displace(mt,x0+X*md+SX*ms+base.sx,z0+Z*md+SZ*ms+base.sz,mh);`,
)
patch(
  `     const height=.3+high*sin(q*PI)*sqrt(clamp(gust,0,2.5));`,
  `     const groundD=baseX>885?max(0,rampFloorY(baseX,baseZ)):0;
     const height=groundD+.3+high*sin(q*PI)*sqrt(clamp(gust,0,2.5));`,
)
patch(
  `     const oldHeight=.3+high*sin(wrap(past*(.37+energy*.29)+phase)*PI)*sqrt(clamp(oldGust,0,2.5));`,
  `     const oldHeight=groundD+.3+high*sin(wrap(past*(.37+energy*.29)+phase)*PI)*sqrt(clamp(oldGust,0,2.5));`,
)
patch(
  `       const mh=.3+high*sin(wrap(mt*(.37+energy*.29)+phase)*PI)*sqrt(clamp(mg,0,2.5)),mp=displace(mt,mx,mz,mh);`,
  `       const mh=groundD+.3+high*sin(wrap(mt*(.37+energy*.29)+phase)*PI)*sqrt(clamp(mg,0,2.5)),mp=displace(mt,mx,mz,mh);`,
)
// Zero-allocation weatherFX helpers, balanced storm particle counts & batched wind debris fills
patch(
  ` const intensity=clamp(view.weatherIntensity??.72,0,1),amount=pow(intensity,1.2);
 const travel=time=>sample(time).travel;
 const now=wind.travel;
 const localOffset=battle3&&battle3.windOffset;
 const displace=(time,x,z,height)=>{
   const offset=localOffset?localOffset(time,[x,z],height):{x:0,z:0};
   return {x:x+offset.x,z:z+offset.z,ox:offset.x,oz:offset.z};
 };
 // Wrap the world sampling volume, not the canvas. Keep one wrap translation
 // for the head and its older samples, so a streak never crosses the whole
 // frame at a volume boundary. Strong wind cannot empty the source region.
 const volume=(x,z)=>{const a=mod(x+460,2240)-460,b=mod(z+570,1340)-570;return {x:a,z:b,sx:a-x,sz:b-z};};`,
  ` const intensity=clamp(view.weatherIntensity??.72,0,1),fxDensity=clamp(view.fxDensity??1,.2,1),amount=pow(intensity,1.2)*fxDensity;
 const travel=time=>wind.strength*(.78*time+(.22/.9)*(1-cos(.9*time))+(.13/2.1)*(cos(.8)-cos(2.1*time+.8)))*70;
 const now=wind.travel;
 const localOffset=battle3&&battle3.windOffset;
 const hasImpulses=Boolean(view.windImpulses&&view.windImpulses.length>0);
 const _p2=[0,0],_dRing=[{x:0,z:0,ox:0,oz:0},{x:0,z:0,ox:0,oz:0},{x:0,z:0,ox:0,oz:0}],_vol={x:0,z:0,sx:0,sz:0};
 let _dIdx=0;
 const displace=(time,x,z,height)=>{
   const o=_dRing[_dIdx++%3];
   if(!hasImpulses||!localOffset){o.x=x;o.z=z;o.ox=0;o.oz=0;return o;}
   _p2[0]=x;_p2[1]=z;
   const offset=localOffset(time,_p2,height);
   o.x=x+offset.x;o.z=z+offset.z;o.ox=offset.x;o.oz=offset.z;
   return o;
 };
 const fastGust=(time,x,z)=>{
   if(hasImpulses){_p2[0]=x;_p2[1]=z;return sample(time,_p2).gust;}
   const ph=x*X+z*Z;
   return min(4.5,max(.05,.78+.22*sin(.9*time-ph*.006)+.13*sin(2.1*time+.8-ph*.02))*wind.strength);
 };
 const volume=(x,z)=>{const a=mod(x+460,2240)-460,b=mod(z+570,1340)-570;_vol.x=a;_vol.z=b;_vol.sx=a-x;_vol.sz=b-z;return _vol;};`,
)
patch(
  `     const count=round([4400,3000,1900][layer]*amount);`,
  `     const count=round([2200,1500,950][layer]*amount);`,
)
patch(
  `   const count=min(10600,round(9200*amount*clamp(flux,.7,1.15)));`,
  `   const count=min(4600,round(4000*amount*clamp(flux,.7,1.15)));`,
)
patch(
  `   const r=rng(220615),advect=now*3.1,batches=Array.from({length:6},()=>[]),count=round(5800*amount);`,
  `   const r=rng(220615),advect=now*3.1,batches=Array.from({length:6},()=>[]),count=round(2400*amount);`,
)
patch(
  `     const baseX=mod(seedX*1670+X*advect,1670)-245,baseZ=mod(seedZ*950+Z*advect,950)-435;
     const gust=sample(t,[baseX,baseZ]).gust,q=wrap(t*(.37+energy*.29)+phase),localStrength=clamp(gust/.78,0,2.2);`,
  `     const baseX=mod(seedX*1670+X*advect,1670)-245,baseZ=mod(seedZ*950+Z*advect,950)-435;
     const gust=fastGust(t,baseX,baseZ),q=wrap(t*(.37+energy*.29)+phase),localStrength=clamp(gust/.78,0,2.2);`,
)
patch(
  `     const oldX=baseX-X*priorTravel,oldZ=baseZ-Z*priorTravel,oldGust=sample(past,[oldX,oldZ]).gust;`,
  `     const oldX=baseX-X*priorTravel,oldZ=baseZ-Z*priorTravel,oldGust=fastGust(past,oldX,oldZ);`,
)
patch(
  `       const mt=(t+past)*.5,md=(now-travel(mt))*3.1,mx=baseX-X*md,mz=baseZ-Z*md,mg=sample(mt,[mx,mz]).gust;`,
  `       const mt=(t+past)*.5,md=(now-travel(mt))*3.1,mx=baseX-X*md,mz=baseZ-Z*md,mg=fastGust(mt,mx,mz);`,
)
patch(
  `   for(let i=0;i<round(420*intensity);i++){
     const seedX=r(),seedZ=r(),phase=r(),energy=r(),turn=r(),life=3.2+r()*2.3;
     const q=wrap(t/life+phase),age=q*life,born=t-age,drift=(now-travel(born))*3.05;
     const x0=-155+seedX*1450,z0=-230+seedZ*475,base=volume(x0+X*drift,z0+Z*drift),movingX=base.x,movingZ=base.z;
     const flow=sample(t,[movingX,movingZ]),gust=flow.gust,localStrength=clamp(gust/.78,0,1.5);
     const sway=localStrength*7*sin(q*PI*2+phase*7),baseX=movingX+SX*sway,baseZ=movingZ+SZ*sway;
     const height=.5+(8+energy*38)*sin(q*PI)*sqrt(max(0,gust));
     const head=displace(t,baseX,baseZ,height),p=project(head.x,head.z,height);if(!visible(p,30))continue;
     const rotation=t*(4+turn*5)+phase*PI*2,span=2.2+energy*4;
     const acrossX=-flow.z,acrossZ=flow.x;
     const tail=project(head.x-flow.x*span+acrossX*sin(rotation)*span*.32,head.z-flow.z*span+acrossZ*sin(rotation)*span*.32,height+cos(rotation)*1.2);
     const color=['#b68b45','#c7a564','#80683e','#d5ae63'][i%4];
     bevel(p,tail,k*(.38+.73*abs(cos(rotation))),color,.74*min(1,localStrength)*sin(q*PI));
   }`,
  `   const windColors=['#b68b45','#c7a564','#80683e','#d5ae63'];
   const windBatches=[[],[],[],[]];
   for(let i=0;i<round(320*intensity*fxDensity);i++){
     const seedX=r(),seedZ=r(),phase=r(),energy=r(),turn=r(),life=3.2+r()*2.3;
     const q=wrap(t/life+phase),age=q*life,born=t-age,drift=(now-travel(born))*3.05;
     const x0=-155+seedX*1450,z0=-230+seedZ*475,base=volume(x0+X*drift,z0+Z*drift),movingX=base.x,movingZ=base.z;
     let fxDir=X,fzDir=Z,gust=0;
     if(hasImpulses){_p2[0]=movingX;_p2[1]=movingZ;const flow=sample(t,_p2);fxDir=flow.x;fzDir=flow.z;gust=flow.gust;}
     else gust=fastGust(t,movingX,movingZ);
     const localStrength=clamp(gust/.78,0,1.5);
     const sway=localStrength*7*sin(q*PI*2+phase*7),baseX=movingX+SX*sway,baseZ=movingZ+SZ*sway;
     const groundW=baseX>885?max(0,rampFloorY(baseX,baseZ)):0;
     const height=groundW+.5+(8+energy*38)*sin(q*PI)*sqrt(max(0,gust));
     const head=displace(t,baseX,baseZ,height),p=project(head.x,head.z,height);if(!visible(p,30))continue;
     const rotation=t*(4+turn*5)+phase*PI*2,span=2.2+energy*4;
     const acrossX=-fzDir,acrossZ=fxDir;
     const tail=project(head.x-fxDir*span+acrossX*sin(rotation)*span*.32,head.z-fzDir*span+acrossZ*sin(rotation)*span*.32,height+cos(rotation)*1.2);
     const alpha=.74*min(1,localStrength)*sin(q*PI);
     const dxB=tail.x-p.x,dyB=tail.y-p.y,lenB=hypot(dxB,dyB);
     if(alpha<.05||lenB<.25)continue;
     const nB=k*(.38+.73*abs(cos(rotation)))/lenB,mxB=p.x+dxB*.19,myB=p.y+dyB*.19;
     windBatches[i&3].push(p.x,p.y,mxB-nB*dyB,myB+nB*dxB,tail.x,tail.y,mxB+nB*dyB,myB-nB*dxB);
   }
   ctx.globalAlpha=.56*min(1,intensity);
   for(let c=0;c<4;c++){
     const pts=windBatches[c];
     if(!pts.length)continue;
     ctx.fillStyle=windColors[c];
     ctx.beginPath();
     for(let j=0;j<pts.length;j+=8){
       ctx.moveTo(pts[j],pts[j+1]);ctx.lineTo(pts[j+2],pts[j+3]);
       ctx.lineTo(pts[j+4],pts[j+5]);ctx.lineTo(pts[j+6],pts[j+7]);ctx.closePath();
     }
     ctx.fill();
   }`,
)

patch(
  ` for(const f of scene.fx){
   if(f.kind==='beam'||f.kind==='acid'){`,
  ` for(const f of scene.fx){
   if(f.lightOnly)continue
   if(f.kind==='beam'||f.kind==='acid'){`,
)

// 7. Add elevTex + zero-feedback-loop Three.js Linear HDR pre-seed & post-merge passes to makeGPU
const bridgeShadersGLSL = `
const seedThreeFrag=header+\`
uniform sampler2D imageMap,zMap;
in vec2 uv;
out vec4 outputColor;
vec3 invSoftKnee(vec3 c){
 vec3 lo=min(c,vec3(.654));
 vec3 hi=max(vec3(0.),c-.654);
 return lo-log(max(vec3(.0005),1.-min(hi/.34,vec3(.9995))))/2.83;
}
vec3 srgbToLinear(vec3 c){
 c=max(c,vec3(0.));
 return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
}
void main(){
 vec4 raw=texture(imageMap,uv);
 outputColor=vec4(srgbToLinear(invSoftKnee(raw.rgb)),1.);
 gl_FragDepth=texture(zMap,uv).r;
}
\`;
const mergeThreeFrag=header+\`
uniform sampler2D baseColorMap,baseDepthMap,threeColorMap,threeDepthMap,threeShadowMap;
uniform mat4 invViewProj,threeShadowMatrix;
uniform vec3 shadowTint;
uniform int hasThreeShadow;
in vec2 uv;
out vec4 outputColor;
const float UnpackDownscale=255./256.;
const vec4 PackFactors=vec4(1.,256.,65536.,16777216.);
const vec4 UnpackFactors4=vec4(UnpackDownscale/PackFactors.rgb,1./PackFactors.a);
float unpackRGBAToDepth(const in vec4 v){
 return dot(v,UnpackFactors4);
}
vec3 invSoftKneeM(vec3 c){
 vec3 lo=min(c,vec3(.654));
 vec3 hi=max(vec3(0.),c-.654);
 return lo-log(max(vec3(.0005),1.-min(hi/.34,vec3(.9995))))/2.83;
}
vec3 srgbToLinearM(vec3 c){
 c=max(c,vec3(0.));
 return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
}
vec3 linearToSrgb(vec3 v){
 v=max(v,vec3(0.));
 return mix(v*12.92,1.055*pow(v,vec3(.416666667))-.055,step(vec3(.0031308),v));
}
vec3 applySoftKnee(vec3 d){
 return min(d,vec3(.654))+.34*(1.-exp(-max(vec3(0.),d-.654)*2.83));
}
float readThreeShadowDepth(vec2 suv){
 vec4 s=texture(threeShadowMap,suv);
 return hasThreeShadow==2?s.r:unpackRGBAToDepth(s);
}
float sampleThreeShadow(vec3 worldPos){
 vec4 sc=threeShadowMatrix*vec4(worldPos,1.);
 vec3 coord=sc.xyz/max(sc.w,.0001);
 if(coord.x<=.002||coord.x>=.998||coord.y<=.002||coord.y>=.998||coord.z<=0.||coord.z>=1.)return 1.;
 vec2 mapSize=vec2(textureSize(threeShadowMap,0));
 vec2 texel=1./mapSize;
 vec2 uvPx=coord.xy*mapSize-.5;
 vec2 f=fract(uvPx);
 vec2 baseUv=(floor(uvPx)+.5)*texel;
 // Terrain is absent from threeShadowMap, so a tiny 0.00016 (~0.24 wu) receiver bias
 // connects shadows flush to unit boot soles & claws with zero terrain self-acne.
 float refZ=coord.z-.00016;
 float wx0=1.-f.x,wx1=1.,wx2=f.x;
 float wy0=1.-f.y,wy1=1.,wy2=f.y;
 float s00=step(refZ,readThreeShadowDepth(baseUv+vec2(-texel.x,-texel.y)));
 float s10=step(refZ,readThreeShadowDepth(baseUv+vec2(0.,-texel.y)));
 float s20=step(refZ,readThreeShadowDepth(baseUv+vec2(texel.x,-texel.y)));
 float s01=step(refZ,readThreeShadowDepth(baseUv+vec2(-texel.x,0.)));
 float s11=step(refZ,readThreeShadowDepth(baseUv));
 float s21=step(refZ,readThreeShadowDepth(baseUv+vec2(texel.x,0.)));
 float s02=step(refZ,readThreeShadowDepth(baseUv+vec2(-texel.x,texel.y)));
 float s12=step(refZ,readThreeShadowDepth(baseUv+vec2(0.,texel.y)));
 float s22=step(refZ,readThreeShadowDepth(baseUv+vec2(texel.x,texel.y)));
 float row0=s00*wx0+s10*wx1+s20*wx2;
 float row1=s01*wx0+s11*wx1+s21*wx2;
 float row2=s02*wx0+s12*wx1+s22*wx2;
 return (row0*wy0+row1*wy1+row2*wy2)*.25;
}
void main(){
 vec4 baseC=texture(baseColorMap,uv);
 float baseZ=texture(baseDepthMap,uv).r;
 vec4 threeC=texture(threeColorMap,uv);
 float threeZ=texture(threeDepthMap,uv).r;
 float covered=step(threeZ,baseZ-.000035);
 vec3 rgb=threeC.rgb;
 if(covered<.5&&hasThreeShadow>0&&baseZ<.9995){
  vec4 worldH=invViewProj*vec4(uv*2.-1.,baseZ*2.-1.,1.);
  vec3 worldPos=worldH.xyz/max(worldH.w,.00001);
  float vis=sampleThreeShadow(worldPos);
  if(vis<.999){
   vec3 linearBase=srgbToLinearM(invSoftKneeM(baseC.rgb));
   vec3 groundLit=min(rgb,linearBase);
   vec3 vfxGlow=max(vec3(0.),rgb-linearBase);
   rgb=groundLit*mix(shadowTint,vec3(1.),vis)+vfxGlow;
  }
 }
 float water=mix(baseC.a,.55,covered);
 outputColor=vec4(applySoftKnee(linearToSrgb(rgb)),water);
 gl_FragDepth=min(baseZ,threeZ);
}
\`;
`

patch(
  `function makeGPU(gl,terrainImage,apronImage){`,
  bridgeShadersGLSL + `function makeGPU(gl,terrainImage,apronImage){`,
)

patch(
  ` function imageTexture(terrainImage){
 const surface=tex(true)
 const scratch=document.createElement('canvas');scratch.width=terrainImage.width;scratch.height=terrainImage.height
 const pen=scratch.getContext('2d'); pen.drawImage(terrainImage,0,0)
 const pixels=pen.getImageData(0,0,scratch.width,scratch.height)
 g.texImage2D(T,0,g.RGBA8,scratch.width,scratch.height,0,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array(pixels.data.buffer))
 g.generateMipmap(T);g.texParameteri(T,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR)
 scratch.width=scratch.height=1
 return surface
 }`,
  ` function imageTexture(terrainImage){
 const surface=tex(true)
 g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL,false)
 g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)
 g.texImage2D(T,0,g.RGBA8,terrainImage.width,terrainImage.height,0,g.RGBA,g.UNSIGNED_BYTE,terrainImage)
 g.generateMipmap(T);g.texParameteri(T,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR)
 return surface
 }`,
)

patch(
  ` const shadow=tex(), color=tex(true), depth=tex(),shadowFbo=g.createFramebuffer(),sceneFbo=g.createFramebuffer()`,
  ` const elevTex=tex(false,false)
 {
   const ew=256,eh=128,ed=new Float32Array(ew*eh)
   for(let j=0;j<eh;j++){
     const z=(j/(eh-1))*512-256
     for(let i=0;i<ew;i++){
       const x=(i/(ew-1))*1440
       ed[j*ew+i]=grotto(x,z)
     }
   }
   g.bindTexture(T,elevTex)
   g.texImage2D(T,0,g.R32F,ew,eh,0,g.RED,g.FLOAT,ed)
 }
 const seedThreePass=program(quadVert,seedThreeFrag),mergeThreePass=program(quadVert,mergeThreeFrag)
 const shadow=tex(), color=tex(true), depth=tex(), postColor=tex(true), postDepth=tex()
 const shadowFbo=g.createFramebuffer(),sceneFbo=g.createFramebuffer(),postFbo=g.createFramebuffer()`,
)

patch(
  ` function frame(v,geos,marks){
  const w=v.w,h=v.h
  if(w!==W||h!==H){W=w;H=h;target(sceneFbo,depth,w,h,color)}`,
  ` function seedThreeTarget(w,h){
   g.viewport(0,0,w,h)
   g.disable(g.CULL_FACE);g.disable(g.SCISSOR_TEST);g.disable(g.STENCIL_TEST);g.disable(g.BLEND)
   g.enable(g.DEPTH_TEST);g.depthFunc(g.ALWAYS);g.depthMask(true);g.colorMask(true,true,true,true)
   const q=seedThreePass()
   bind(q,'imageMap',0,color);bind(q,'zMap',1,depth)
   g.bindVertexArray(quad)
   g.drawArrays(g.TRIANGLES,0,3)
   g.depthFunc(g.LEQUAL)
 }
 function mergeThreeTarget(threeColorTex,threeDepthTex,threeShadowTex,threeShadowMatrix,invViewProjMatrix,shadowR,shadowG,shadowB,w,h,shadowIsDepth=false){
   g.bindFramebuffer(F,postFbo);g.viewport(0,0,w,h)
   g.disable(g.CULL_FACE);g.disable(g.SCISSOR_TEST);g.disable(g.STENCIL_TEST);g.disable(g.POLYGON_OFFSET_FILL);g.disable(g.BLEND)
   g.enable(g.DEPTH_TEST);g.depthFunc(g.ALWAYS);g.depthMask(true);g.colorMask(true,true,true,true)
   const q=mergeThreePass()
   bind(q,'baseColorMap',0,color);bind(q,'baseDepthMap',1,depth)
   bind(q,'threeColorMap',2,threeColorTex);bind(q,'threeDepthMap',3,threeDepthTex)
   const hasShadow=Boolean(threeShadowTex&&threeShadowMatrix&&invViewProjMatrix)
   g.uniform1i(q('hasThreeShadow'),hasShadow?(shadowIsDepth?2:1):0)
   if(hasShadow){
     bind(q,'threeShadowMap',4,threeShadowTex)
     g.uniformMatrix4fv(q('threeShadowMatrix'),false,threeShadowMatrix)
     g.uniformMatrix4fv(q('invViewProj'),false,invViewProjMatrix)
     g.uniform3f(q('shadowTint'),shadowR,shadowG,shadowB)
   }
   g.bindVertexArray(quad)
   g.drawArrays(g.TRIANGLES,0,3)
   g.depthFunc(g.LEQUAL)
 }
 const bridgeApi={seedThreeTarget,mergeThreeTarget}
 function frame(v,geos,marks,overlay){
  const w=v.w,h=v.h
  if(w!==W||h!==H){W=w;H=h;target(sceneFbo,depth,w,h,color);target(postFbo,postDepth,w,h,postColor)}`,
)

patch(
  `  decals(marks,v.matrix,v.powder?10.2:.6)
  g.disable(g.DEPTH_TEST);g.bindVertexArray(quad)`,
  `  decals(marks,v.matrix,v.powder?10.2:.6)
  const merged=Boolean(overlay&&overlay(bridgeApi,v))
  g.disable(g.CULL_FACE);g.disable(g.SCISSOR_TEST);g.disable(g.STENCIL_TEST);g.disable(g.POLYGON_OFFSET_FILL);g.disable(g.BLEND)
  g.colorMask(true,true,true,true);g.depthMask(true);g.depthFunc(g.LEQUAL)
  g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL,false);g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);g.pixelStorei(g.UNPACK_ALIGNMENT,4)
  g.disable(g.DEPTH_TEST);g.bindVertexArray(quad)`,
)

patch(
  `  bind(l,'imageMap',0,color);bind(l,'zMap',1,depth)`,
  `  bind(l,'imageMap',0,merged?postColor:color);bind(l,'zMap',1,merged?postDepth:depth)`,
)

// 8. Replace legacy procedural units/#07 hub/shuttles in makeWorld with pure 03.3 terrain + ramp + Three.js overlay hook
patch(
  `function makeWorld(gl,img,oreList,encoded,apron){
 const gpu=makeGPU(gl,img,apron),cache=new Map(),statics=[],memo=new WeakMap()
 function model(id,build){
   if(!cache.has(id))cache.set(id,gpu.mesh(build()))
   return cache.get(id)
 }
 const rigs={}
 for(const key of ['iron','hero','bug']){
   const str=atob(encoded[key]),src=new Uint8Array(str.length)
   for(let j=0;j<src.length;j++)src[j]=str.charCodeAt(j)
   rigs[key]=gpu.mesh(loadRig(src,key))
 }
 const body=(geo,m=ident,bones=ident,flash=0,ownerId=-1,seed=0)=>({geo,m,bones,flash,ownerId,seed})
 const add=(key,fn,x,y,z,ang=0,size=1)=>statics.push(body(model(key,fn),modelMatrix(x,y,z,ang,size)))
 add('land',makeTerrain,0,0,0);add('pad',makePad,0,0,0)
 oreList.forEach(([x,y,s],j)=>add('ore'+(j%4),()=>makeOre(j+13),x,0,toZ(y),j*1.14,s/84))
 for(const [x,z,scale] of hoists){
   add('tower',makePylon,x,max(2,grotto(x,z)-6),z,x*.014,scale)
 }
 for(let [x,z,r] of [[103,174,.09],[244,189,.04],[421,190,-.03],[850,192,.014],[1056,189,-.052],[331,-201,.01],[643,-204,-.043],[929,-207,.05]])add('fence',makeFence,x,0,z,r,.84)
 for(let [x,z,r] of [[157,174,-.28],[183,169,.13],[270,-145,.02],[280,-171,1.49],[225,-82,-.4],[390,174,.17],[463,177,-.2],[1011,178,.3],[969,-211,-.4],[693,-213,-.2]])add('cargo',makePallet,x,0,z,r,.92)
 const base=model('base',makeBase)
 const vehicle=i=>model('veh'+i,()=>makeVehicle(i))
 const foot=i=>model('inf'+i,()=>makeTrooper(i))
 const unitMesh=u=>!u.id?rigs.hero:u.kind==null?rigs.bug:u.kind===0||u.kind===3?rigs.iron:u.kind>=7&&u.kind<=11?foot(u.kind):vehicle(u.kind)
 const mine=vehicle(5)
 const pulseLights=combatLighting(),paths=makeTracks();let snowShelf=null
 let lastT=0
 function draw(v,scene){
   const t=scene.t,dt=clamp(t-lastT,0,.16);lastT=t
   const list=statics.slice(),marks=[],shuttles=[],contacts=[]
   list.push(body(model('shore'+v.look,()=>makeShore(v.look===3||v.look===4))))
   function floorInk(x,z,r,g,b,a,s,h=s){
    for(let [u,w] of [[-1,-1],[1,-1],[-1,1],[-1,1],[1,-1],[1,1]])marks.push(x+s*u,z+h*w,u,w,r,g,b,a)
   }
   function contact(x,z,r,a=.73){if(v.look===3)contacts.push([x,z,r,a]);floorInk(x,z,.008,.012,.022,a,r,r*.81)}
   for(const [x,y,r]of oreList){
     const z=toZ(y);contact(x,z,r*.65)
     floorInk(x,z,.0,.47,.84,.23+.045*sin(t*2+x),r*.77)
   }
   for(let j=0;j<7;j++){
    const [x,y]=oreList[j],z=j/6*PI,u=270-76*sin(z),a=298-125*cos(z)
    const theta=(t*(.145+.006*j)+.607*j)*TAU
    const p=.52-.305*cos(theta),X=mix(x,u,p),Z=toZ(mix(y,a,p))
    shuttles.push({id:-10-j,x:X,z:Z});contact(X,Z,24);const turn=Math.atan2((a-y)*ZM,u-x)+(1-Math.tanh(sin(theta)*8))*PI/2
    list.push(body(mine,modelMatrix(X,.3,Z,turn,.83),ident,0,scene.baseOwnerId,131+j))
   }
   contact(333,25,157,.98)
   if(v.look){
     for(const s of [-1,1]){
       floorInk(333+s*25,113,1.,.43,.082,.24,10,32)
       floorInk(333+s*51,107,.36,.72,.91,.167,23,42)
     }
   }
   const bb=new Float32Array(32);bb.set(ident);bb.set(modelMatrix(0,0,0,t*.38),16)
   list.push(body(base,modelMatrix(333,.37,25),bb,0,scene.baseOwnerId))
   const fire=new Map()
   for(const f of scene.fx){
    if(f.kind==='beam'||f.kind==='acid')fire.set(f.source,f)
    if(f.kind==='pulse'||f.kind==='heal'||f.kind==='stasis'){
     const rgb=f.kind==='heal'?[.06,.75,.47]:f.kind==='stasis'?[1.,.51,.11]:[.2,.57,1.]
     floorInk(f.x,toZ(f.y),...rgb,.53*min(1,(f.life-f.age)*2),f.r,f.r*ZM)
    }
   }
   for(const a of [scene.hero,...scene.squads.flat(),...scene.foes]){
    if(a.hp<=0)continue
    const enemy=a.kind==null&&a!==scene.hero,geo=unitMesh(a),x=a.x,z=toZ(a.y),r=dim(a)[0]
    let u=memo.get(a)
    if(!u){u={id:a.id,x,z,yaw:enemy?PI-.38:.205,phase:a.id*1.76,speed:0,flash:-9};memo.set(a,u)}
    const shot=fire.get(a),trigger=!!shot&&shot!==u.shot
    if(trigger){u.flash=t;u.shot=shot;u.goal=Math.atan2((shot.y2-a.y)*ZM,shot.x2-a.x)}
    const dx=x-u.x,dz=z-u.z
    const speed=dt>0&&hypot(dx,dz)<46?min(145,hypot(dx,dz)/dt):0
    u.speed=mix(u.speed,speed,1-Math.exp(-dt*10))
    if(speed>7&&t-u.flash>.36)u.goal=Math.atan2(dz,dx)
    if(u.goal!=null)u.yaw+=Math.atan2(sin(u.goal-u.yaw),cos(u.goal-u.yaw))*(1-Math.exp(-dt*9.3))
    u.x=x;u.z=z
    const flying=a.kind===4||a.kind>=12
    const lift=flying?34+3*sin(t*2+a.id):.18
    const size=a.kind===3?1.17:1
    let bones=ident
    if(geo.pose)bones=geo.pose(u,t,dt,a.frozen?0:u.speed,trigger)
    else if(a.kind>=7&&a.kind<=11){
      u.phase+=dt*u.speed*.163
      const sw=sin(u.phase)*min(.42,u.speed*.0048)
      bones=new Float32Array(48);bones.set(ident);bones.set(rotateLeg(sw),16);bones.set(rotateLeg(-sw),32)
    }
    const burst=max(0,1-(t-u.flash)/.19)
    contact(x,z,r*1.62,flying?.29:.79)
    if(!v.clean&&scene.chosen.has(a.id))floorInk(x,z,...(a.id===0?[1.,.79,.32]:[.51,.96,.66]),2,r*1.31)
    if(a.shield)floorInk(x,z,.17,.76,.73,.46,1.86*r)
    if(a.frozen)floorInk(x,z,1.,.64,.2,.51,1.67*r)
    if(burst>0)floorInk(x+r*cos(u.yaw),z+r*sin(u.yaw),1.,.36,.09,.48*burst,r*2.2)
    list.push(body(geo,modelMatrix(x,lift,z,u.yaw,size),bones,burst*.56,a.ownerId,a.id))
   }
   
   const seconds=max(0,scene.t-(scene.bioStart||0))
   const source=scene.bioLive!==false
   v.biotick=clamp((scene.bioLevel??.612)+seconds*(source?.067:-.116),0,.945)
   v.bioVigor=clamp((scene.bioHealth??1)+seconds*(source?1.8:-1.8),0,1)
   if(v.studyColony!==undefined){v.biotick=v.studyColony?.90:0;v.bioVigor=1;}
   const pulses=pulseLights(scene)
   v.sparks=pulses
   if(v.look===3){
   const memory=paths.draw(scene,null,shuttles)
   if(!snowShelf)snowShelf=powderShelf()
    v.powder=snowShelf.update(scene,memory,contacts)
  }else {paths.clear();if(snowShelf)snowShelf=null}
  if(!v.previewOnly)gpu.frame(v,list,marks)
 }
 return {draw}
}`,
  `function makeWorld(gl,img,apron){
 const gpu=makeGPU(gl,img,apron),cache=new Map(),statics=[]
 function model(id,build){
   if(!cache.has(id))cache.set(id,gpu.mesh(build()))
   return cache.get(id)
 }
 const body=(geo,m=ident,bones=ident,flash=0,ownerId=-1,seed=0)=>({geo,m,bones,flash,ownerId,seed})
 const add=(key,fn,x,y,z,ang=0,size=1)=>statics.push(body(model(key,fn),modelMatrix(x,y,z,ang,size)))
 add('land',makeTerrain,0,0,0);add('pad',makePad,0,0,0)
 for(const [x,z,scale] of hoists){
   add('tower',makePylon,x,max(2,grotto(x,z)-6),z,x*.014,scale)
 }
 for(let [x,z,r] of [[103,174,.09],[244,189,.04],[421,190,-.03],[810,192,.014],[886,186,-.052],[331,-201,.01],[643,-204,-.043],[876,-207,.05]])add('fence',makeFence,x,0,z,r,.84)
 for(let [x,z,r] of [[157,174,-.28],[183,169,.13],[270,-145,.02],[280,-171,1.49],[225,-82,-.4],[390,174,.17],[463,177,-.2],[872,176,.3],[860,-208,-.4],[693,-213,-.2]])add('cargo',makePallet,x,0,z,r,.92)
 const base=model('base',makeBase)
 const shoreDry=model('shoreDry',()=>makeShore(false))
 const shoreArid=model('shoreArid',()=>makeShore(true))
 const pulseLights=combatLighting(),paths=makeTracks(),snowShelf=powderShelf()
 function draw(v,scene,overlay){
   const list=statics.slice(),marks=[],contacts=[]
   list.push(body(v.look===3||v.look===4?shoreArid:shoreDry))
   function floorInk(x,z,r,g,b,a,s,h=s){
     for(let [u,w] of [[-1,-1],[1,-1],[-1,1],[-1,1],[1,-1],[1,1]])marks.push(x+s*u,z+h*w,u,w,r,g,b,a)
   }
   function contact(x,z,r,a=.73){
     if(v.look===3)contacts.push([x,z,r,a])
     floorInk(x,z,.008,.012,.022,a,r,r*.81)
   }
   contact(333,25,157,.98)
   if(v.look){
     for(const s of [-1,1]){
       floorInk(333+s*25,113,1.,.43,.082,.24,10,32)
       floorInk(333+s*51,107,.36,.72,.91,.167,23,42)
     }
   }
   const bb=new Float32Array(32);bb.set(ident);bb.set(modelMatrix(0,0,0,v.t*.38),16)
   list.push(body(base,modelMatrix(333,.37,25),bb,0,scene.baseOwnerId??0))
   if(v.look===3){
     if(Array.isArray(scene.snowContacts)){
       for(const c of scene.snowContacts)contacts.push(c)
     }
     for(const m of scene.miners||[])contacts.push([m.x,m.z,22,.74])
     for(const u of (scene.squads?.[0]||[]))contacts.push([u.x,toZ(u.y),18,.72])
     for(const u of (scene.foes||[]))contacts.push([u.x,toZ(u.y),16,.68])
   }
   const seconds=max(0,scene.t-(scene.bioStart||0))
   const source=scene.bioLive!==false
   v.biotick=clamp((scene.bioLevel??.612)+seconds*(source?.067:-.116),0,.945)
   v.bioVigor=clamp((scene.bioHealth??1)+seconds*(source?1.8:-1.8),0,1)
   if(v.studyColony!==undefined){v.biotick=v.studyColony?.90:0;v.bioVigor=1;}
   v.sparks=pulseLights(scene)
   if(v.look===3){
     const memory=paths.draw(scene,null,scene.miners||[])
     v.powder=snowShelf.update(scene,memory,contacts)
   }else{paths.clear()}
   if(!v.previewOnly)gpu.frame(v,list,marks,overlay)
 }
 return {draw}
}`,
)

// Export terrain, storm lightning & ramp helpers on battle3 so main-menu-defense.mjs uses the exact same math
patch(
  `battle3={sharedWind,configureWind,windOffset,addWindGust,captureWindEvents,activeWindEvents,stormFlash,paintStormLightning,swatches,makeWorld,cameraView,paintFieldFX}`,
  `battle3={sharedWind,configureWind,windOffset,addWindGust,captureWindEvents,activeWindEvents,stormFlash,paintStormLightning,swatches,makeWorld,cameraView,paintFieldFX,grotto,lip,wall,rampCenterZ,rampHalfW,rampFloorY,toZ,backY,ZM,makeBase,makePad}`,
)

const ASSETS_ROOT = '../../../../../../../assets'

const moduleCode = `// Auto-generated by tools/ui/build_main_menu_scene.mjs from experiments/environment-03/review/r3/Faultline-Environment-03.html (03.3)
// Dedicated Main Menu background scene pack: Environment-03.3 basalt peninsula + carved right-side
// uphill Zerg ramp entrance, pulsing 3D Zerg Creep, 3D snow tracks, 5 live weather presets, and
// single-context Linear-HDR compositing bridge for formal Terran defenders vs endless Zerg waves.
import landUrl from '${ASSETS_ROOT}/ui/main-menu/scene/land-source.webp'
import apronUrl from '${ASSETS_ROOT}/environment/coastal/02/apron-source.jpg'
import bioAtlasUrl from '${ASSETS_ROOT}/ui/main-menu/scene/bio-luma4.webp'

let battle3 = null
let bioField = null

${core}

// The inn consumes the same CPU geometry as the opening, even on a direct
// return to the hall. There is no second WebGL context or weather instance.
export function createMenuBaseMeshes() {
  return {base: battle3.makeBase(), pad: battle3.makePad()}
}

const LOOKS = {clear: 1, rain: 2, snow: 3, sand: 4, wind: 1}
const EMPTY_CHOSEN = new Set()
// Storm-grade 03.3 presets howling down out of the right-side Zerg canyon (direction: 164 deg) straight into
// the Terran defense line: banners, shore grass, driving rain curtains, blizzard squalls, sweeping sandwall,
// and Firebat shoulder heat-venting steam (Plume + VentTrail) all stream in one unified war-torn gale.
const WEATHER_PRESETS = {
  clear: {strength: 1.55, direction: 164, weatherIntensity: 0.65, thunderIntensity: 0},
  rain:  {strength: 2.40, direction: 164, weatherIntensity: 0.96, thunderIntensity: 0.92},
  snow:  {strength: 2.35, direction: 164, weatherIntensity: 0.96, thunderIntensity: 0},
  wind:  {strength: 2.75, direction: 164, weatherIntensity: 0.98, thunderIntensity: 0},
  sand:  {strength: 2.55, direction: 164, weatherIntensity: 0.94, thunderIntensity: 0},
}

function applyWeatherPreset(weatherKey) {
  const preset = WEATHER_PRESETS[weatherKey] || WEATHER_PRESETS.clear
  battle3.configureWind({
    strength: preset.strength,
    direction: preset.direction,
    precipitation: preset.weatherIntensity,
    autoGusts: true,
  })
  return preset
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => resolve(img), () => resolve(img))
      } else {
        resolve(img)
      }
    }
    img.onerror = () => reject(new Error('主菜单场景贴图加载失败'))
    img.src = src
  })
}

function unpackBioLuma4(img) {
  const W = 1024, H = 896
  const c = document.createElement('canvas')
  c.width = W * 2
  c.height = H * 2
  const ctx = c.getContext('2d', {willReadFrequently: true})
  ctx.drawImage(img, 0, 0)
  const src = ctx.getImageData(0, 0, W * 2, H * 2).data
  c.width = c.height = 1
  const out = new Uint8Array(W * H * 4)
  const stride = W * 2 * 4
  for (let z = 0; z < H; z++) {
    const r0 = z * stride
    const r1 = (z + H) * stride
    const dstRow = z * W * 4
    for (let x = 0; x < W; x++) {
      const x4 = x * 4
      const xRight4 = (x + W) * 4
      const d = dstRow + x4
      out[d] = src[r0 + x4]
      out[d + 1] = src[r0 + xRight4]
      out[d + 2] = src[r1 + x4]
      out[d + 3] = src[r1 + xRight4]
    }
  }
  return out
}

export async function createMainMenuBattlefieldScene(glCanvas, fxCanvas, options = {}) {
  const gl = glCanvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false,
  })
  const fx = fxCanvas.getContext('2d')
  if (!gl || !fx) throw new Error('WebGL 2 unavailable for main menu scene')

  const [land, apron, bioAtlas] = await Promise.all([
    loadImage(landUrl),
    loadImage(apronUrl),
    loadImage(bioAtlasUrl),
  ])
  bioField = unpackBioLuma4(bioAtlas)

  const world = battle3.makeWorld(gl, land, apron)
  let currentWeather = LOOKS[options.initialWeather] ? options.initialWeather : 'rain'
  battle3.configureWind({events: []})
  applyWeatherPreset(currentWeather)

  let disposed = false
  let paused = false
  let defense = null
  let defenseSettled = !options.createDefenseDirector
  let firstFullFrameNotified = false
  let defenseReadyPromise = Promise.resolve()
  if (options.createDefenseDirector) {
    // Prepare the complete scene, base, mineral line, harvesting SCVs & combat rigs upfront behind the curtain
    // so everything reveals together in one unified Frame 1 without piece-by-piece pop-in.
    defenseReadyPromise = options.createDefenseDirector({
      gl,
      glCanvas,
      battle3,
      chunkLoader: options.chunkLoader,
      createMenuDefenseSession: options.createMenuDefenseSession,
      initialWeather: options.initialWeather || 'rain',
      emitBattleCue: options.emitBattleCue,
      isDisposed: () => disposed,
    }).then(async inst => {
      defenseSettled = true
      if (disposed) {
        inst?.dispose()
      } else {
        defense = inst
        defense?.setPaused?.(paused)
        await inst?.whenFrontlineReady?.()
      }
    }).catch(err => {
      defenseSettled = true
      if (!firstFullFrameNotified) {
        firstFullFrameNotified = true
        options.onFirstFullFrame?.()
      }
      console.error('Main menu defense director failed to initialize:', err)
    })
  }

  let lastNow = null
  let curCx = 468
  let curCy = 290
  let curZoom = 1.0
  let lastW = 0
  let lastH = 0
  let lastFxW = 0
  let lastFxH = 0
  const fallbackScene = {
    t: 0,
    baseOwnerId: 0,
    chosen: EMPTY_CHOSEN,
    hero: null,
    squads: [],
    foes: [],
    miners: [],
    snowContacts: [],
    fx: [],
    bioLevel: 0.90,
    bioLive: true,
    bioHealth: 1,
  }

  function makeView(w, h, scene, quality, tableView) {
    const t = scene.t
    // Match in-game FieldCamera 1.0x normal battlefield scale (Math.min(w / 1080, h / 495)) while framing
    // Command Center (25.8%..41%) -> 10 staggered Marines -> 3 Medics -> 4 Firebats -> uphill Zerg ramp (85%..100%) in one unobstructed view.
    // Expose more actual terrain around the battlefield as the circular
    // table comes into view. Its camera supplies the live elevation.
    const scale = Math.min(w / 1080, h / 495) * curZoom * (tableView?.scale ?? 1)
    const v = battle3.cameraView(w, h, scale, curCx, curCy, 0.13, tableView?.pitch ?? 0.70, t, 1, 0, LOOKS[currentWeather] ?? 1, 0)
    const wind = battle3.sharedWind(t)
    const preset = WEATHER_PRESETS[currentWeather] || WEATHER_PRESETS.clear
    return Object.assign(v, {
      group: [],
      lod: 'low',
      mask: 0,
      burn: false,
      legacy: false,
      lightPlan: 0,
      clean: true,
      studyColony: scene.bioLive !== false,
      studyWeather: currentWeather,
      previewOnly: false,
      slabs: quality?.menuSlabs ?? 9,
      fxDensity: quality?.menuParticleScale ?? 1,
      staticShadowOnce: Boolean(quality?.menuStaticShadowOnce),
      envWind: [wind.x, wind.z, wind.strength],
      windImpulses: battle3.activeWindEvents(t),
      weatherIntensity: preset.weatherIntensity,
      thunderIntensity: preset.thunderIntensity,
    })
  }

  return {
    whenDefenseReady() {
      return defenseReadyPromise
    },
    resetClock() {
      lastNow = null
    },
    setPaused(nextPaused) {
      paused = Boolean(nextPaused)
      defense?.setPaused?.(paused)
    },
    draw({width, height, weather = 'rain', closeup = false, panYaw = 0, pointerX = 0, pointerY = 0, now = 0, quality = null, tableView}) {
      if (!defenseSettled) return
      const dprCap = quality?.menuDprCap ?? 1.35
      const maxW = quality?.menuMaxWidth ?? 1600
      const fxScale = quality?.menuFxScale ?? 0.75
      const ratio = Math.min(dprCap, window.devicePixelRatio || 1, maxW / Math.max(1, width))
      const w = Math.max(320, Math.round(width * ratio))
      const h = Math.max(180, Math.round(height * ratio))
      const fxW = Math.max(240, Math.round(w * fxScale))
      const fxH = Math.max(135, Math.round(h * fxScale))
      if (w !== lastW || h !== lastH || fxW !== lastFxW || fxH !== lastFxH) {
        lastW = w
        lastH = h
        lastFxW = fxW
        lastFxH = fxH
        glCanvas.width = w
        glCanvas.height = h
        fxCanvas.width = fxW
        fxCanvas.height = fxH
      }

      const wantedWeather = LOOKS[weather] ? weather : 'rain'
      if (wantedWeather !== currentWeather) {
        currentWeather = wantedWeather
        applyWeatherPreset(currentWeather)
      }

      const dt = lastNow === null ? 0.016 : Math.max(0, Math.min(0.08, (now - lastNow) * 0.001))
      lastNow = now

      const dragOffset = Math.max(-180, Math.min(460, -panYaw * 165))
      const baseCx = closeup ? 695 : 468
      const baseCy = closeup ? 286 : 290
      const targetZoom = closeup ? 1.36 : 1.0
      const targetCx = Math.max(365, Math.min(985, baseCx + dragOffset + pointerX * 14))
      const targetCy = baseCy - pointerY * 10

      const k = 1 - Math.exp(-dt * 7.5)
      curCx += (targetCx - curCx) * k
      curCy += (targetCy - curCy) * k
      curZoom += (targetZoom - curZoom) * k

      let scene = fallbackScene
      if (defense) {
        defense.step(dt, currentWeather)
        scene = defense.getSceneBridge()
      } else {
        fallbackScene.t += dt
      }

      battle3.captureWindEvents(scene)
      const v = makeView(w, h, scene, quality, tableView)
      world.draw(v, scene, defense ? (bridge, view) => defense.renderOverlay(bridge, view) : null)
      fx.setTransform(1, 0, 0, 1, 0, 0)
      fx.clearRect(0, 0, lastFxW || fxW, lastFxH || fxH)
      fx.setTransform((lastFxW || fxW) / w, 0, 0, (lastFxH || fxH) / h, 0, 0)
      battle3.paintFieldFX(fx, scene, v)
      if (!firstFullFrameNotified) {
        firstFullFrameNotified = true
        options.onFirstFullFrame?.()
      }
      if (defense && options.onAudioFrame) {
        const tel = defense.getAudioTelemetry?.()
        options.onAudioFrame({
          weather: currentWeather,
          closeup: Boolean(closeup),
          flash: tel?.flash ?? 0,
          activeFlames: tel?.activeFlames ?? 0,
          activeVents: tel?.activeVents ?? 0,
        })
      }
    },
    dispose() {
      disposed = true
      defense?.dispose()
      defense = null
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

export default {createMainMenuBattlefieldScene, createMenuBaseMeshes}
`

fs.writeFileSync(outPackFile, moduleCode)
console.log('Generated', path.relative(worktreeRoot, outPackFile), Math.round(Buffer.byteLength(moduleCode) / 1024) + ' KB')
