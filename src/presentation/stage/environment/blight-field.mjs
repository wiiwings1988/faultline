import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {Fn,If,attribute,bool,clamp,float,mix,positionLocal,positionWorld,sin,smoothstep,texture,textureSize,uniform,vec2,vec3,vec4} from 'three/tsl'
import {BLIGHT_CELL} from '../../../domain/shared.ts'
import {chainEnvMask} from './tsl-material.mjs'
import {blightMaps} from './blight-maps.ts'

// RG encodes the dark banks and the luminous hairline of a crack. Branches
// wrap at the boundary of the source texture, not at the edge of a map tile.
function fractures() {
  const n=768, pixels=new Uint8Array(n*n*4)
  let state=97003
  const random=()=>((state=Math.imul(state,1664525)+1013904223|0)>>>0)/4294967296
  function dab(x,y,width,v) {
    const r=width*3+1
    for(let j=Math.floor(y-r);j<=y+r;j++)for(let i=Math.floor(x-r);i<=x+r;i++){
      const d=Math.hypot(x-i,y-j)/width
      const k=4*((j%n+n)%n*n+(i%n+n)%n)
      pixels[k]=Math.max(pixels[k],255*Math.max(0,1-d/3.25))
      pixels[k+1]=Math.max(pixels[k+1],255*v*Math.max(0,1-d))
      pixels[k+2]=Math.max(pixels[k+2],205*v*Math.max(0,1-d/2.8))
    }
  }
  function split(x,y,heading,length,width,depth) {
    const steps=Math.ceil(length/6)
    let a=heading
    for(let i=0;i<steps;i++) {
      a=.64*a+.36*heading+(random()-.5)*1.65
      const dx=Math.cos(a),dy=Math.sin(a),w=width*(1-i/steps*.7),v=.25+.75*random()
      for(let l=0;l<10;l++){
        dab(x,y,w,v)
        x+=dx*.63
        y+=dy*.63
      }
      if(depth && random()<.23) split(x,y,a+(random()<.5?-1:1)*(.65+random()),length*(.18+.26*random()),w*.76,depth-1)
    }
  }
  for(let i=0;i<17;i++){
    const x=random()*n,y=random()*n
    for(let j=0;j<4;j++) split(x,y,j*Math.PI*.5+random(),50+random()*106,1.3+random()*2.5,2)
  }
  const map=new T.DataTexture(pixels,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipMapLinearFilter
  map.needsUpdate=true
  return map
}

function fieldTexture(cols,rows) {
  const data=new T.DataTexture(new Uint8Array(cols*rows),cols,rows,T.RedFormat)
  data.minFilter=data.magFilter=T.LinearFilter
  data.needsUpdate=true
  return data
}

export class BlightMaterial {
  field = texture(fieldTexture(1,1))
  span = uniform(new T.Vector2(1,1))
  active = uniform(0)
  clock = uniform(0)
  wet = uniform(0)
  snow = uniform(0)
  snowHeight = uniform(0)
  snowFloor = fieldTexture(1,1)
  snowMap = texture(this.snowFloor)
  maps = []
  material = null

  setField(snap) {
    const {cols,rows,runs}=snap
    if (this.field.value.image.width!==cols || this.field.value.image.height!==rows) {
      this.field.value.dispose()
      this.field.value=fieldTexture(cols,rows)
      this.span.value.set(cols*BLIGHT_CELL,rows*BLIGHT_CELL)
    }
    const data=this.field.value.image.data
    data.fill(0)
    for(let i=0;i<runs.length;i+=2) data.fill(255,runs[i],runs[i]+runs[i+1])
    this.field.value.needsUpdate=true
    this.active.value=Number(runs.length>0)
  }

  coverGroundMask(material) {
    if(!material?.isNodeMaterial)return
    const keep=this.active.lessThan(.5).or(this.field.sample(positionWorld.xz.div(this.span)).r.lessThan(.56))
    chainEnvMask(material,keep)
  }

  coverFoliage(material,{rootAttr,kindAttr}) {
    if (!material?.isNodeMaterial || !material.positionNode) return
    const before=material.positionNode
    material.positionNode=Fn(()=>{
      const point=vec3(before).toVar(), root=attribute(rootAttr,'vec3')
      const plant=kindAttr ? attribute(kindAttr,'float').lessThan(.5) : bool(true)
      If(this.active.greaterThan(.5).and(plant),()=>{
        const mask=this.field.sample(root.xz.div(this.span)).level(0).r
        point.assign(mix(point,vec3(root.x,root.y.sub(4),root.z),smoothstep(.27,.66,mask)))
      })
      return point
    })()
  }

  build(onLoad) {
    if (this.material) return this.material
    const loader=new T.TextureLoader()
    const load=key=>{
      const m=loader.load(blightMaps[key],onLoad)
      m.wrapS=m.wrapT=T.MirroredRepeatWrapping
      m.anisotropy=4
      this.maps.push(m)
      return m
    }
    const cracks=fractures()
    this.maps.push(cracks)
    const mat=new MeshStandardNodeMaterial({transparent:true,depthWrite:false,alphaTest:.008,
      polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})
    let soil=vec3(.015,.012,.021)
    if(blightMaps.diffuse) {
      const source=load('diffuse')
      source.colorSpace=T.SRGBColorSpace
      soil=texture(source).rgb
      mat.normalMap=load('normal')
      mat.normalScale.set(1.36,1.36)
      mat.roughnessMap=load('orm')
    }
    const p=positionWorld.xz
    const w=p.div(this.span)
    const step=vec2(BLIGHT_CELL).div(this.span)
    const raw=this.field.sample(w).r
    const surround=this.field.sample(w.add(vec2(step.x,0))).r.add(this.field.sample(w.sub(vec2(step.x,0))).r)
      .add(this.field.sample(w.add(vec2(0,step.y))).r).add(this.field.sample(w.sub(vec2(0,step.y))).r)
    const slow=sin(p.x.mul(.031).add(sin(p.y.mul(.019)).mul(3))).mul(sin(p.y.mul(.047).add(p.x.mul(.022))))
    const micro=sin(p.y.mul(.18).add(sin(p.x.mul(.114)).mul(2.7))).mul(sin(p.x.mul(.251).sub(p.y.mul(.082))))
    const uv=p.add(vec2(slow,micro).mul(vec2(11,1.3))).div(685)
    const v=texture(cracks,uv).rgb
    const g=texture(cracks,vec2(uv.y.negate(),uv.x).mul(1.79)).rgb
    const mass=raw.mul(.45).add(surround.mul(.1375))
    const coverage=mass.add(slow.mul(.115)).add(micro.mul(.128)).add(v.r.mul(.18))
    const rim=smoothstep(.18,.54,coverage).mul(float(1).sub(smoothstep(.59,.94,mass)))
    const alpha=smoothstep(.27,.63,coverage)
    const dark=mix(vec3(.45,.49,.62),vec3(.82,.70,1.00),clamp(soil.r.mul(15).add(.15),0,1))
    const bed=soil.mul(2.55).mul(dark).add(vec3(.006,.004,.011))
      .mul(float(1).sub(v.r.mul(.95))).mul(float(1).sub(g.r.mul(.56)))
    const edge=vec3(.137,.142,.038).mul(rim).mul(soil.g.mul(10).add(.37))
    const frost=this.snow.mul(smoothstep(.18,.95,slow.add(micro.mul(.3))))
    const pulse=sin(p.x.mul(.018).add(p.y.mul(.041)).sub(this.clock.mul(1.26))).mul(.35).add(.64)
    const green=v.g.mul(pulse).mul(.87).add(v.b.mul(.12)).add(g.g.mul(.17))
    const moisture=clamp(this.wet,0,1)
    mat.positionNode=Fn(()=>{
      const height=float(0).toVar()
      If(this.snowHeight.greaterThan(0),()=>{
        const texel=vec2(1).div(vec2(textureSize(this.snowMap)))
        const coord=clamp(positionLocal.xz.div(this.span),0,1).mul(vec2(1).sub(texel)).add(texel.mul(.5))
        height.assign(this.snowMap.sample(coord).level(0).r.mul(this.snowHeight))
      })
      return positionLocal.add(vec3(0,height,0))
    })()
    mat.colorNode=vec4(mix(bed.add(edge),vec3(.22,.25,.3),frost.mul(.53)),1)
    mat.opacityNode=alpha.mul(.994)
    mat.emissiveNode=vec3(.105,.54,.282).mul(green).add(vec3(.015,.026,.011).mul(rim))
      .mul(float(1).sub(frost.mul(.58)))
    mat.roughnessNode=clamp(float(.86).sub(moisture.mul(.43)).sub(v.r.mul(.24)),.24,.95)
    this.material=mat
    return mat
  }

  update(settings,time,surface) {
    const snow=surface?.snowTexture && settings.scene==='terrain' && settings.snowCover>0
    this.snowMap.value=snow ? surface.snowTexture : this.snowFloor
    this.snowHeight.value=snow ? surface.snowSize.heightScale : 0
    this.clock.value=time
    this.wet.value=settings.weatherBlend?.surfaceWet??0
    this.snow.value=Math.min(1,settings.snowCover??0)
  }

  dispose(){
    this.material?.dispose()
    this.snowFloor.dispose()
    this.field.value.dispose()
    for(const map of this.maps)map.dispose()
  }
}
