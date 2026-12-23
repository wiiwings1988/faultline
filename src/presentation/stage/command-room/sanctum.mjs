import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  uniform, varying, normalLocal, uv,
  float, vec2, vec3, smoothstep, cos as tslCos, exp, pow,
} from 'three/tsl'

const {PI,sin,cos,ceil,max,min}=Math, turn=2*PI
const shadow=0, bronze=1, gild=2, lip=3, ivory=4, cobalt=5, ice=6, core=7, glass=8

// The three wheels each occupy one draw. Vertices index a palette of physical
// finishes, so the porcelain, patinated recesses and luminous cuts share a mesh.
function finishes(){
  const samples=[ // linear roughness, metalness, emitted RGB
    [0x132137, .50,.48,  0,  0,  0],
    [0x81532d, .40,.82,  0,  0,  0],
    [0xd09b53, .33,.81,  0,  0,  0],
    [0xffde94, .26,.75,  0,  0,  0],
    [0xe0dccb, .33,.19,  0,  0,  0],
    [0x203955, .31,.54,  0,  0,  0],
    [0x49b6d9, .23,.41,  6,116,193],
    [0xcaf7ff, .19,.16, 89,209,249],
    [0x136499, .16,.43,  2, 31, 69]
  ]
  function strip(rgb){
    const data=Uint8Array.from(samples.flatMap(row=>[...rgb(row),255]))
    const tex=new T.DataTexture(data,samples.length,1)
    tex.needsUpdate=true
    return tex
  }
  const properties=strip(([,rough,metal])=>[0,255*rough,255*metal])
  const light=strip(([, , ,r,g,b])=>[r,g,b])
  const material=new T.MeshStandardMaterial({
    vertexColors:true,roughness:1,metalness:1,roughnessMap:properties,metalnessMap:properties,
    emissive:0xffffff,emissiveMap:light,envMapIntensity:.84
  })
  return {material,tones:samples.map(([color])=>new T.Color(color))}
}

function wheel(parent,name,zOffset,{material,tones}){
  const pos=[],uv=[],colour=[],tri=[]
  function vertex(x,y,z,finish,shade=1){
    const c=tones[finish]
    pos.push(x,y,z)
    colour.push(c.r*shade,c.g*shade,c.b*shade)
    uv.push((finish+.5)/tones.length,.5)
  }

  // Sweep a closed, chamfered profile along an arc. Adjacent bevels share a
  // silhouette, but each owns its normals; the end caps face the open gaps.
  function sector(start,arc,r,width,z,face,edge,opts={}){
    const {bow=0,sweep=0,taper=0,crown=0,depth=.27}=opts
    const count=max(1,ceil(arc*r*1.6))
    const bevel=min(.19,.092/width),drop=min(depth*.48,.105)
    const profile=[
      [0,-depth,bronze],[0,-drop,edge],[bevel,0,face],
      [1-bevel,0,edge],[1,-drop,bronze],[1,-depth,shadow]
    ]
    function point(u,v,d,finish){
      const rise=sin(PI*u),offset=(v-.5)*(1-taper*(1-rise))
      const a=start+arc*u+sweep*offset
      const radius=r+bow*rise+width*offset
      vertex(radius*cos(a),radius*sin(a),z+crown*rise+d,finish,
        .92+.075*rise+.034*cos(7*a+.6*v))
    }
    for(let j=0;j<profile.length;j++){
      const [v0,z0,finish]=profile[j],[v1,z1]=profile[(j+1)%profile.length]
      for(let k=0;k<=count;k++){
        const q=pos.length/3,u=k/count
        point(u,v0,z0,finish);point(u,v1,z1,finish)
        if(k)tri.push(q-2,q-1,q,q-1,q+1,q)
      }
    }
    for(const end of [0,1]){
      const base=pos.length/3
      for(const [v,d] of profile)point(end,v,d,bronze)
      for(let j=1;j<profile.length-1;j++)
        if(end)tri.push(base,base+j,base+j+1)
        else tri.push(base,base+j+1,base+j)
    }
  }

  // Raised navettes. A dark channel between the gold bezel and the stone
  // keeps the bright facets distinct from their reflections at a distance.
  function jewel(a,r,z,halfLength,halfWidth){
    function v(j,size,d,finish){
      const x=r+size*halfLength*cos(j*PI/2),y=size*halfWidth*sin(j*PI/2)
      vertex(x*cos(a)-y*sin(a),x*sin(a)+y*cos(a),z+d*halfWidth,finish)
    }
    const cuts=[[1,-.32],[1,.03],[.81,.25],[.7,.15],[.38,.54],[.002,.71]]
    for(let k=0;k<cuts.length-1;k++)for(let j=0;j<4;j++){
      const mat=k===0?bronze:k===1?(j<2?lip:gild):k===2?shadow:
        k===3?([ice,glass,cobalt,glass][j]):([core,ice,glass,ice][j])
      const q=pos.length/3
      v(j,...cuts[k],mat);v(j+1,...cuts[k],mat)
      v(j,...cuts[k+1],mat);v(j+1,...cuts[k+1],mat)
      tri.push(q,q+1,q+2,q+2,q+1,q+3)
    }
  }
  function mount(){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(colour,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geometry.setIndex(tri);geometry.computeVertexNormals()
    const mesh=new T.Mesh(geometry,material)
    mesh.name=name;mesh.position.z=zOffset
    mesh.receiveShadow=true
    parent.add(mesh)
    return mesh
  }
  return {sector,jewel,mount}
}

function crown(parent,finish){
  const {sector,jewel,mount}=wheel(parent,'Sanctum · porcelain escapement',-1.32,finish)
  const span=turn/12
  for(let j=0;j<12;j++){
    const a=j*span,major=j%3===0
    // Hollow apertures run between the chased rails. The overlap is along
    // the depth axis, leaving genuine negative space between successive fins.
    sector(a+.007,span-.014,11.46,.53,0,bronze,gild,{depth:.51})
    sector(a+.021,span-.042,11.47,.125,.025,shadow,lip,{depth:.08})
    sector(a+.015,span-.03,12.98,.27,-.09,gild,lip,{bow:.29,depth:.4})
    sector(a+.025,span-.05,12.81,.79,.16,gild,lip,{bow:.26,sweep:.19,taper:.84,crown:.17})
    sector(a+.048,span-.093,12.92,.75,.28,ivory,lip,{bow:.35,sweep:.185,taper:.88,crown:.22})
    sector(a+.138,span-.211,13.07,.11,.51,gild,lip,{bow:.27,taper:.92,depth:.07})
    // Fork the radial supports instead of closing the gap with a solid disk.
    for(const sign of [-1,1]){
      sector(a+sign*.065-.013,.026,12.1,1.62,.09,bronze,gild,
        {sweep:sign*.089,depth:.38})
    }
    jewel(a,12.07,.32,major?2.19:1.29,major?.88:.48)
  }
  return mount()
}

function dial(parent,finish){
  const {sector,jewel,mount}=wheel(parent,'Sanctum · graduated sapphire dial',.01,finish)
  const span=turn/8
  for(let j=0;j<8;j++){
    const a=j*span
    sector(a+.038,span-.076,9.88,1.13,.03,cobalt,gild,{depth:.46})
    sector(a+.042,span-.084,9.43,.126,.089,gild,lip,{depth:.135})
    sector(a+.051,span-.102,10.37,.17,.102,bronze,lip,{depth:.18})
    // Arched bridges over the indexed track are open underneath.
    sector(a+.024,span-.048,10.4,.18,-.12,gild,lip,{bow:.62,taper:.38})
    for(let k=1;k<12;k++){
      const major=k%3===0,mid=k===6
      const width=mid?.021:major?.015:.009
      sector(a+span*k/12-width*.5,width,9.78+(major?.084:0),
        mid?.61:major?.46:.235,.082,major?core:gild,major?ice:bronze,{depth:.068})
    }
    jewel(a,9.95,.16,j%2===0?1.18:.82,.42)
  }
  return mount()
}

function aperture(parent,finish){
  const {sector,jewel,mount}=wheel(parent,'Sanctum · precessing inner vanes',1.68,finish)
  const span=turn/3
  for(let j=0;j<3;j++){
    const a=span*j
    sector(a+.067,span-.134,8.31,.49,-.18,bronze,gild,{bow:-.63,taper:.74,sweep:-.09})
    sector(a+.18,span-.36,8.12,.145,-.08,ice,lip,{bow:-.65,taper:.78,depth:.15})
    sector(a-.13,.99,8.46,.82,.17,gild,lip,{bow:-.32,crown:.16,sweep:.125,taper:.87})
    sector(a-.09,.84,8.5,.59,.25,ivory,lip,{bow:-.22,crown:.13,sweep:.11,taper:.82})
    sector(a+.97,.89,8.61,.21,.05,gild,lip,{bow:-.37,crown:.14,taper:.74})
    jewel(a+.084,8.39,.39,1.19,.64)
  }
  return mount()
}

// Narrow shafts rise behind the deck. A soft cylindrical falloff keeps the
// colour in the aisle at low intensity, with no light painted over the actor.
function shafts(parent){
  const pulse=uniform(0),phase=uniform(0)
  const beamV=varying(vec2(normalLocal.x,uv().y),'vSanctumBeam')
  const x=beamV.x,y=beamV.y
  const edge=exp(x.mul(x).mul(-6.0)).add(exp(x.mul(x).mul(-124.0)).mul(1.25))
  const feather=smoothstep(0.0,0.09,y).mul(float(1.0).sub(smoothstep(0.45,1.0,y)))
  const glint=pow(tslCos(y.mul(16.0).sub(phase).add(x.mul(3.0))).mul(0.5).add(0.5),6.0)
  const material=new MeshBasicNodeMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
  })
  material.colorNode=vec3(0.19,0.64,1.0)
  material.opacityNode=edge.mul(feather).mul(float(0.038).add(pulse.mul(0.067)).add(glint.mul(0.018)))
  const shaft=new T.CylinderGeometry(.93,1.39,20,28,1,true)
  for(const d of [-1,1]){
    const beam=new T.Mesh(shaft,material)
    beam.position.set(d*10.9,10.15,-10.4)
    beam.name='Sanctum · axial light'
    parent.add(beam)
  }
  return (t,surge)=>{pulse.value=surge;phase.value=2.2*t}
}

export function createSanctum(root){
  const frame=new T.Group(),finish=finishes()
  frame.name='Sanctum · suspended orrery'
  root.add(frame)
  const outer=crown(frame,finish),middle=dial(frame,finish),inner=aperture(frame,finish)
  const rays=shafts(root)
  function update(t,p=1,activity=0){
    const seat=T.MathUtils.smoothstep(p,.09,.81)
    const pulse=sin(PI*seat)**2+.69*activity
    frame.position.set(0,19.28+.19*sin(.73*t)-.84*(1-seat),-11.63-1.35*(1-seat))
    outer.rotation.set(.025*sin(.23*t),.035*cos(.19*t),.018*t-.17*(1-seat)+.082*activity)
    middle.rotation.set(-.021,.017*sin(.3*t),-.061*t+.44*(1-seat)-.21*activity)
    inner.rotation.set(.072*cos(.39*t),.078*sin(.39*t),.104*t-.68*(1-seat)+.34*activity)
    finish.material.emissiveIntensity=.69+.105*sin(1.74*t)+.53*pulse
    rays(t,pulse)
  }
  update(0,1,0)
  return update
}
