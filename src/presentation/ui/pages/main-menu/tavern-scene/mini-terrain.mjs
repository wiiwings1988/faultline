import * as T from 'three'
import {box,rod,lightPaint,mesh,randomStream} from './workshop.mjs'
import peninsula from '../../../../../../assets/ui/main-menu/scene/land-source.webp'

// Local to the glass lens. Leave the brass housing and a strip of light
// visible around the model. Positive Z is the shore nearest the viewer.
const radius=2.558, seaLevel=.032
const {sin,cos,PI,abs,hypot,min,max}=Math
const {smoothstep,lerp}=T.MathUtils
const shore=x=>1.363+.047*sin(4.6*x)+.026*sin(11.3*x+.4)+.019*cos(27.3*x)
const pass=(x,z)=>smoothstep(x+.026*sin(5*z),.60,1.68)

// Use the surface function itself for feet, projectiles and buildings.
// Reserve the little broken skyline for the back of the pass, beyond all
// of the original lanes. The raised approach is flat at the eastern end.
function heightAt(x,z){
  const flank=pass(x,z)
  const back=smoothstep(-z,1.32,1.96)
  const grain=.003*sin(13*x+4*z)*cos(15*z)+.004*cos(6*x-10*z)
  const ridge=back*(.18+.074*cos(10*x+8*z)+.04*sin(24*x+16*z))
  const ground=.086+.192*flank+grain+ridge
  const beach=smoothstep(z-shore(x),-.018,.084)
  const edge=smoothstep(hypot(x,z),radius-.079,radius)
  return lerp(ground,.006,max(beach,edge))
}

function buildShelf(parent){
  const surface=new T.PlaneGeometry(2,2,84,84)
  const {position,uv}=surface.attributes
  const tint=[]
  for(let i=0;i<position.count;i++){
    // Push the square grid out to a circular boundary, keeping the central
    // plateau regularly sampled while packing more geometry into the cliffs.
    const u=position.getX(i),v=-position.getY(i)
    const x=radius*u*Math.sqrt(1-v*v*.5)
    const z=radius*v*Math.sqrt(1-u*u*.5)
    const y=heightAt(x,z)
    position.setXYZ(i,x,y,z)
    // Sample the bare playable portion of the original battlefield artwork.
    // Geometry and moving water provide the skyline and shore independently.
    uv.setXY(i,.5+x*.184,.522-z*.151)
    const blight=smoothstep(x+.119*sin(6*z+x)+.064*cos(13*z-4*x),.12,1.31)
    const path=1-smoothstep(abs(z+.12*sin(3*x)+.19*blight),.14,.75)
    const rock=smoothstep(-z,1.25,1.95)
    const lip=smoothstep(z-shore(x),-.11,.042)
    const shade=(.91+.1*cos(8*x-5*z)+.07*sin(17*x+11*z)+.2*path)*(1-.57*lip-.34*rock)
    // The source plate is dark, cool rock. These linear multipliers turn
    // the west into iron-rich earth and the east into bruised shale.
    tint.push(shade*lerp(2.95,1.83,blight),shade*lerp(1.74,.72,blight),shade*lerp(.94,1.53,blight))
  }
  surface.setAttribute('color',new T.Float32BufferAttribute(tint,3))
  surface.computeVertexNormals()
  const map=new T.TextureLoader().load(peninsula)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const mat=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.83,metalness:.085})
  const shelf=mesh(parent,surface,mat)
  shelf.name='Peninsula • raised pass'
  shelf.userData.dynamic=true
  shelf.castShadow=false
}

// Flat-shaded interlocking strata. Bake the ironstone, ledge scree and
// small plants into one draw and put the glowing seams in a second draw.
function facets(){
  const xyz=[],uv=[],rgb=[]
  return {
    face(a,b,c,color,la,lb,lc){
      for(const [p,k] of [[a,la],[b,lb],[c,lc]]){
        xyz.push(...p)
        uv.push(p[0]+.49*p[2],p[1]-.81*p[2])
        rgb.push(color.r*k,color.g*k,color.b*k)
      }
    },
    finish(parent,material,name){
      const geometry=new T.BufferGeometry()
      geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
      geometry.computeVertexNormals()
      const item=mesh(parent,geometry,material)
      item.name=name
      item.userData.dynamic=true
    }
  }
}

// Broken ledges step down toward the firing line. Clefts take their path
// from the actual corners of the rock faces, including the offset shelves.
function skyline(rocks,veins,rand){
  const lava=new T.Color(0xff691a)
  const basalt=new T.Color(0x41485b)
  const cap=new T.Color(0x858292)
  const knots=[[-1.77,.24],[-1.47,.38],[-1.13,.29],[-.8,.77],[-.64,.58],[-.38,.42],
    [-.14,.56],[.04,.35],[.28,.49],[.61,.89],[.78,.66],[1.06,.41],[1.52,.25]]
  const slices=[]
  for(let i=1;i<knots.length;i++){
    const [a,h]=knots[i-1],[b,k]=knots[i]
    const n=Math.ceil((b-a)/.105)
    for(let j=0;j<n;j++){
      const x=lerp(a,b,j/n),z=-Math.sqrt(2.27**2-x*x)+.07*rand()
      const top=heightAt(x,z)+lerp(h,k,j/n)+.104*(rand()-.5)
      const lean=.155*sin(4*x)+.056*(rand()-.5)
      const ring=[]
      for(const [depth,v,dx] of [[-.165,.27,0],[-.09,.87,.52],[0,1,1],[.106,.88,1],
        [.16,.57,.47],[.215,.59,.65],[.264,.31,.18],[.336,.28,.14],[.456,0,0]]){
        ring.push([x+dx*lean+.04*(rand()-.5),.007+top*v+.043*rand(),z+depth+.065*(rand()-.5)])
      }
      slices.push(ring)
    }
  }
  for(let i=1;i<slices.length;i++){
    const a=slices[i-1],b=slices[i]
    for(let k=0;k<a.length-1;k++){
      const light=(.66+.62*rand())*(k===4||k===6?1.3:1)
      const c=k===2?cap:basalt
      rocks.face(a[k],a[k+1],b[k],c,light*1.34,light*.6,light)
      rocks.face(b[k],a[k+1],b[k+1],c,light,light*.6,light*.83)
    }
    // Fine split, widened once where the coals are exposed.
    if(i%7!==4 && i%11!==5)continue
    let start
    for(let k=2;k<=7;k++){
      const u=a[k],v=b[k],fraction=.12+.52*rand()
      const p=[lerp(u[0],v[0],fraction),lerp(u[1],v[1],fraction)+.012,lerp(u[2],v[2],fraction)+.016]
      const q=[p[0]+(k===4?.027:.01),p[1],p[2]]
      if(start){
        const strength=k===4?2:.93
        veins.face(...start,p,lava,.7,1.27,strength)
        veins.face(start[1],q,p,lava,1.27,.56,strength)
      }
      start=[p,q]
    }
  }
}

// Irregular, tapered ground fissures flank the eastern approach. Both the
// dark sidewall and the narrow luminous vein conform to the inclined pass.
function scorchedGround(rocks,veins,rand){
  const ash=new T.Color(0xaa9a88),crack=new T.Color(0x201225),fel=new T.Color(0x37bb86)
  function point(x,z,offset){return [x,heightAt(x,z)+offset,z]}
  function run(x,z,dir,n,scale,split){
    for(let i=0;i<n;i++){
      dir+=1.36*(rand()-.5)
      const length=.058+.144*rand()
      const u=x+length*cos(dir),v=z+length*sin(dir)
      if(hypot(u,v)>2.395||u<.48||abs(v)>1.21)break
      const width=.018*scale*(1-i/n)
      const a=point(x,z,.008),b=point(u,v,.008)
      const g=.57+rand()*.48
      for(const sign of [1,-1]){
        const m=point(x-width*sin(dir)*sign,z+width*cos(dir)*sign,.009)
        rocks.face(a,m,b,crack,.41,.85,.63)
      }
      const p=point(x,z,.011)
      const q=point(x-width*.69*sin(dir),z+width*.69*cos(dir),.011)
      veins.face(p,q,point(u,v,.011),fel,g,.22,.07)
      if(split&&i%4===2)run(x,z,dir+(rand()<.5?-1:1),4,.62,false)
      x=u;z=v
    }
  }
  for(const [x,z,a] of [[1.38,-.86,2.85],[1.79,-.63,1.48],[2.24,-.31,2.71],
    [1.96,.79,-2.81],[1.85,.92,2.91],[1.2,.4,2.13],[2.24,.72,-1.47]]){
    run(x,z,a,9,1.12,true)
  }
  for(let i=0;i<33;i++){
    const x=.68+1.54*rand(),z=2.32*rand()-1.14
    for(let j=0;j<11;j++){
      const u=x+.22*(rand()-.5),v=z+.12*(rand()-.5),r=.008+.024*rand()
      if(hypot(u,v)>2.39)continue
      rocks.face(point(u,v,.007),point(u+r,v-r*.48,.007),point(u+r*.67,v+r*.15,.01),ash,.28,.68,.42)
    }
  }
}

function sodiumLamps(kit,parent){
  const fixtures=new T.Group()
  parent.add(fixtures)
  const iron=kit.metal(0x4a4e59),trim=kit.metal(0xc08849),light=lightPaint(0xffaf37,3.1)
  for(const [x,z,h] of [[-1.52,-1.285,.46],[.32,-1.315,.49]]){
    const y=heightAt(x,z)
    for(const s of [-1,1]){
      rod(fixtures,iron,[x+.074*s,y,z],[x+.032*s,y+h,z-.039],.016,6)
      rod(fixtures,trim,[x+.058*s,y+.067,z+.026],[x-.053*s,y+.23,z+.026],.009,6)
    }
    box(fixtures,trim,x,y+.022,z,.184,.045,.114)
    box(fixtures,iron,x,y+h,z,.224,.108,.127)
    box(fixtures,trim,x,y+h+.069,z,.259,.024,.149)
    box(fixtures,light,x,y+h,z+.066,.164,.052,.027)
    kit.glow(fixtures,x,y+h,z+.102,.432,0xff9026,.48)
  }
  kit.batch(fixtures)
}

function basalt(kit,parent){
  const rand=randomStream(3801)
  const rocks=facets(),veins=facets()
  const palette=[0x5d6678,0x726868,0x695f6f,0x585961,0x4d5769,0x716580].map(c=>new T.Color(c))
  skyline(rocks,veins,rand)
  if(kit.undead)scorchedGround(rocks,veins,rand)
  function crag(x,z,r,h){
    r=min(r,(radius-hypot(x,z))*.86)
    if(r<.019)return
    const y=heightAt(x,z)
    const n=5+Math.floor(rand()*3),a0=rand()*PI
    const color=palette[Math.floor(rand()*palette.length)]
    const tilt=(rand()-.5)*r*.68
    const peak=[x+tilt,y+h*.9,z-.135*r]
    const foot=[],rib=[],cap=[]
    for(let j=0;j<n;j++){
      const theta=a0+2*PI*j/n
      const dx=r*cos(theta)*(.75+.31*rand()),dz=r*sin(theta)*(.57+.36*rand())
      foot.push([x+dx,.004,z+dz])
      rib.push([x+.93*dx,y+h*(.16+.24*rand()),z+.93*dz])
      cap.push([x+.7*tilt+.76*dx,y+h*(.62+.48*rand()),z+.69*dz])
    }
    for(let j=0;j<n;j++){
      const k=(j+1)%n
      const l=.68+.44*rand()
      rocks.face(foot[j],rib[j],foot[k],color,.24,.69*l,.27)
      rocks.face(foot[k],rib[j],rib[k],color,.26,.72*l,.68*l)
      rocks.face(rib[j],cap[j],rib[k],color,.58*l,1.02*l,.69*l)
      rocks.face(rib[k],cap[j],cap[k],color,.74*l,1.02*l,.94*l)
      rocks.face(peak,cap[k],cap[j],color,1.62*l,1.04*l,1.11*l)
    }
  }
  // Smaller shelves and broken talus across the base of the escarpment.
  for(let i=0;i<74;i++){
    const x=(rand()-.5)*3.73
    const z=-1.52-rand()*.37
    const s=.052+.127*rand()
    crag(x,z,s,s*(.47+.87*rand()))
  }
  for(let i=0;i<129;i++){
    const x=(rand()-.5)*3.91
    crag(x,-1.308-rand()*.19,.018+.067*rand(),.017+.065*rand())
  }
  // The vertical shoreline sits below the sightline to the firing line.
  for(let i=0;i<65;i++){
    const x=-2.117+i*.066
    crag(x,shore(x)-.011+rand()*.041,.051+rand()*.068,.024+rand()*.073)
  }
  for(let i=0;i<99;i++){
    const x=4.04*(rand()-.5)
    crag(x,shore(x)+rand()*.179,.024+.047*rand(),.02+.057*rand())
  }
  const grass=[0x88794c,0x929650,0x7f7645,0x586944].map(c=>new T.Color(c))
  for(let i=0;i<63;i++){
    const x=rand()*3.09-1.97,z=i%2?shore(x)-.119:-1.25
    const tint=grass[i%grass.length]
    for(let j=0;j<10;j++){
      const xx=x+rand()*.11,zz=z-.034+rand()*.068
      const y=heightAt(xx,zz)
      rocks.face([xx-.015,y-.014,zz],[xx+.015,y-.014,zz],
        [xx+.119*rand()-.03,y+.049+.084*rand(),zz-.038*rand()],tint,.41,.74,2.48)
    }
  }
  const material=kit.stone(0xffffff).clone()
  material.vertexColors=true
  material.side=T.DoubleSide
  material.normalScale.setScalar(.16)
  rocks.finish(parent,material,'Peninsula • basalt and shore')
  veins.finish(parent,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}),'Peninsula • fissures')
  sodiumLamps(kit,parent)
}

function brine(parent){
  const n=74,m=21,start=1.22
  const geometry=new T.PlaneGeometry(1,1,n,m)
  const {position,uv}=geometry.attributes
  for(let i=0;i<position.count;i++){
    const z=lerp(start,radius,1-uv.getY(i))
    const x=(uv.getX(i)*2-1)*Math.sqrt(max(0,radius*radius-z*z))
    position.setXYZ(i,x,seaLevel,z)
    uv.setXY(i,z-shore(x),radius-hypot(x,z))
  }
  const clock={value:0}
  const water=new T.ShaderMaterial({
    uniforms:{clock},
    vertexShader:`
      uniform float clock;
      varying vec2 local,coast;
      void main(){
        vec3 p=position;
        local=p.xz;
        coast=uv;
        p.y+=.006*sin(13.*p.x-25.*p.z+1.76*clock)+.003*sin(21.*p.x+41.*p.z+2.9*clock);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float clock;
      varying vec2 local,coast;
      float seedAt(vec2 cell){
        vec3 p=fract(cell.xyx*vec3(.1031,.11369,.13787));
        p+=dot(p,p.yzx+19.19);
        return fract((p.x+p.y)*p.z);
      }
      float swell(vec2 p){
        vec2 i=floor(p),u=fract(p);
        u=u*u*(3.-2.*u);
        return mix(mix(seedAt(i),seedAt(i+vec2(1.,0.)),u.x),
          mix(seedAt(i+vec2(0.,1.)),seedAt(i+vec2(1.)),u.x),u.y);
      }
      void main(){
        float t=clock;
        float x=local.x,z=local.y;
        float broad=swell(local*vec2(3.,6.)+vec2(.47,-.62)*t);
        float chop=swell(local*vec2(11.,27.)+vec2(-1.12,1.41)*t+broad*2.);
        float flecks=swell(local*vec2(48.,74.)+vec2(1.4,2.1)*t+chop*2.7);
        float depth=max(0.,coast.x-.067+(broad-.5)*.146+(chop-.5)*.08);
        float slope=.41*broad+.38*chop+.21*flecks;
        vec3 c=mix(vec3(.003,.114,.134),vec3(.002,.029,.077),smoothstep(.02,.71,depth));
        c*=.38+1.26*slope;
        c+=vec3(.13,.42,.58)*smoothstep(.64,.88,slope);
        float front=.076+.028*sin(t*2.1+broad*5.)+.079*(flecks-.5);
        float lace=1.-smoothstep(.004,.042,abs(depth-front));
        float foam=(.16+.78*lace+.46*flecks*chop)*exp(-5.4*depth)*smoothstep(.19,.64,1.-chop+.25*flecks);
        c+=vec3(.51,.87,1.)*foam;
        c+=vec3(.67,.92,.99)*smoothstep(.72,.97,.63*flecks+.37*chop)*exp(-2.*depth);
        c+=vec3(.022,.24,.36)*(1.-smoothstep(0.,.056,coast.y));
        gl_FragColor=vec4(c,1.);
      }`
  })
  const bay=mesh(parent,geometry,water)
  bay.name='Peninsula • brine'
  bay.castShadow=bay.receiveShadow=false
  bay.userData.dynamic=true
  return t=>{clock.value=t}
}

// Two torn pennants frame the pad in the opening. Keep their masts at
// (336,-153) and (441,161) in field coordinates as the view pulls back.
function pennants(kit,parent){
  const bronze=kit.metal(0x936740),steel=kit.metal(0x47454a)
  const canvas=new T.MeshStandardMaterial({color:0xc64c25,roughness:.93,side:T.DoubleSide})
  const flags=[]
  for(const [x,z,h,phase] of [[-1.19,-.9,.31,3.9],[-.855,.95,.35,2.1]]){
    const y=heightAt(x,z)
    rod(parent,steel,[x,y,z],[x,y+h,z],.008,6)
    rod(parent,bronze,[x,y+h-.008,z],[x,y+h+.01,z],.012,6)
    const g=new T.PlaneGeometry(1,1,16,10)
    const {position,uv}=g.attributes
    const cloth=mesh(parent,g,canvas,x,y+h-.015,z)
    cloth.userData.dynamic=true
    const wind=t=>{
      for(let i=0;i<uv.count;i++){
        const v=1-uv.getY(i)
        const u=uv.getX(i)*(1-.23*Math.pow(cos(v*10+phase),6))
        const ripple=sin(9*u-4.7*t+phase+v*.64)
        position.setXYZ(i,
          -u*h*.87,-h*(v*.38+.068*sin(PI*u)+.048*ripple*u),
          h*u*(.13+.152*ripple))
      }
      position.needsUpdate=true
      g.computeVertexNormals()
    }
    wind(0)
    flags.push(wind)
  }
  return t=>{for(const wind of flags)wind(t)}
}

export function buildMiniTerrain(kit,parent){
  buildShelf(parent)
  basalt(kit,parent)
  const water=brine(parent),wind=pennants(kit,parent)
  return {heightAt,update(t){water(t);wind(t)}}
}
