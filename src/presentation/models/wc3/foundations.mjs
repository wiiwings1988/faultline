// PLACEHOLDER_WC3. Original tile-specific UberSplat and the UnitSkin
// buildingShadow occupy a single terrain-conforming draw. The mesh never
// casts a shadow. The actual building still casts into the field shadow map.
import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {attribute,clamp,max,min,mix,output,smoothstep,texture,uniform,uv,vec2,vec4} from 'three/tsl'
import {WC3_UNIT_SPECS} from '../../../units/wc3-catalog.ts'
import {RENDER_ORDER} from '../../render-order.mjs'
import {wc3FoundationPack} from './assets.ts'
import {fieldModelScale} from './scale.mjs'

const texel=32*.375 // four pathing/shadow cells in a 128-unit WC3 tile
const fallbackTile='L'
const identity=new T.Vector4(0,0,1,1)
const windowUV=uniform(new T.Vector4()).onObjectUpdate(({object})=>object.wcShadowRect ?? identity)
const fade=uniform(1).onObjectUpdate(({object})=>object.wcFade ?? 1)
const rooted=uniform(1).onObjectUpdate(({object})=>object.wcRooted ?? 1)

function footprint(form,rect,scale) {
  const [ox,oy]=rect.origin
  const left=(ox+.5)*texel, top=(oy+.5)*texel
  const radius=form.radius
  const [w,h,x,y]=form.mobile ?? [1,1,0,0]
  // Include a full transparent gutter outside each shadow. The art's
  // red registration pixel is not necessarily in the centre of the DDS.
  const x0=-Math.max(radius,left+texel,x),x1=Math.max(radius,(rect.w+1)*texel-left,w-x)
  const z0=-Math.max(radius,top+texel,h-y),z1=Math.max(radius,(rect.h+1)*texel-top,y)
  const geo=new T.PlaneGeometry(x1-x0,z1-z0,Math.ceil((x1-x0)/10),Math.ceil((z1-z0)/10))
  geo.rotateX(-Math.PI/2).translate((x0+x1)/2,0,(z0+z1)/2)
  const pos=geo.attributes.position, coords=geo.attributes.uv
  const shadow=new T.BufferAttribute(new Float32Array(pos.count*4),4)
  for(let i=0;i<pos.count;i++){
    const dx=pos.getX(i),dz=pos.getZ(i)
    coords.setXY(i,.5+dx/(radius*2),.5-dz/(radius*2))
    shadow.setXYZW(i,(dx+left)/texel,(dz+top)/texel,(dx+x)/w,(dz+h-y)/h)
  }
  geo.setAttribute('wcShadow',shadow)
  return geo.scale(scale,1,scale)
}

function surface(data,atlas,maps) {
  const {size,rects}=data.atlas
  const m=rects.Shadow
  const mat=new MeshStandardNodeMaterial({
    map:maps.diffuse,normalMap:maps.normal,aoMap:maps.orm,roughnessMap:maps.orm,metalnessMap:maps.orm,
    roughness:1,metalness:1,depthWrite:false,transparent:true,polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-2,
  })
  const coord=attribute('wcShadow','vec4')
  const still=clamp(coord.xy,vec2(-1),windowUV.zw.add(1)).add(windowUV.xy).div(size)
  const mobile=clamp(coord.zw.mul(vec2(m.w,m.h)),vec2(-1),vec2(m.w+1,m.h+1)).add(vec2(m.x,m.y)).div(size)
  // The live directional pass already darkens the lit surface. Keep just
  // the contact contribution of the original footprint, including holes.
  const shade=mix(texture(atlas,mobile).r,texture(atlas,still).r,rooted).mul(data.strength*.32)
  const inset=min(uv(),uv().oneMinus())
  const edge=smoothstep(0,.018,min(inset.x,inset.y))
  const paint=output.a.mul(edge).mul(rooted).mul(shade.oneMinus())
  const alpha=paint.add(shade)
  // Straight alpha: retain the HD material under a translucent static
  // shadow, and show the actual terrain through both transparent borders.
  mat.outputNode=vec4(output.rgb.mul(paint.div(max(.00001,alpha))),alpha.mul(fade))
  return mat
}

async function loadMap(src) {
  const image=new Image()
  image.src=src
  await image.decode()
  return image
}

function disposeSheet(sheet) {
  sheet.material.dispose()
  for (const map of Object.values(sheet.maps)) map.dispose()
}

export class BuildingGround {
  sheets=new Map()
  templates=new Map()
  jobs=new Map()
  tile=fallbackTile
  disposed=false

  constructor(loader) { this.loader=loader }

  async index() {
    if (this.disposed || !wc3FoundationPack || !this.loader?.loadModule) return
    return this.source ??= this.loader.loadModule(wc3FoundationPack).then(({default:data})=>{
      if(this.disposed)return
      const {size,alpha}=data.atlas
      const bytes=Uint8Array.from(atob(alpha),c=>c.charCodeAt(0))
      this.atlas=new T.DataTexture(bytes,size,size,T.RedFormat)
      this.atlas.magFilter=this.atlas.minFilter=T.LinearFilter
      this.atlas.needsUpdate=true
      return this.data=data
    }).catch(error=>{
      this.source=null
      console.warn('建筑接地索引未加载，保留模型实时投影',error)
    })
  }

  async prepare(kind) {
    if (this.templates.has(kind))return this.templates.get(kind)
    const data=this.data ?? await this.index()
    if(this.disposed || !data)return
    const form=data.forms[kind]
    if (!form) return
    const file=(data.tiles[this.tile] ?? data.tiles[fallbackTile])[form.sheet]
    let job=this.jobs.get(file)
    if (!job) {
      job=this.loadSheet(file).catch(error=>{
        this.jobs.delete(file)
        console.warn('建筑地面材质未加载，保留模型实时投影',kind,error)
      })
      this.jobs.set(file,job)
    }
    const sheet=await job
    if (this.disposed || !sheet) return
    if (!this.templates.has(kind)) {
      const r=data.atlas.rects[form.shadow]
      const geometry=footprint(form,r,fieldModelScale(WC3_UNIT_SPECS[kind]))
      this.templates.set(kind,{geometry,form,rect:new T.Vector4(r.x,r.y,r.w,r.h),sheet})
    }
    return this.templates.get(kind)
  }

  async loadSheet(file) {
    const {default:images}=await this.loader.loadModule(file)
    if(this.disposed)return
    const keys=['diffuse','normal','orm']
    const decoded=await Promise.all(keys.map(k=>loadMap(images[k])))
    if(this.disposed)return
    const maps={}
    for (const [i,k] of keys.entries()) {
      const map=maps[k]=new T.Texture(decoded[i])
      if(k==='diffuse')map.colorSpace=T.SRGBColorSpace
      map.needsUpdate=true
    }
    const sheet={maps,material:surface(this.data,this.atlas,maps)}
    this.sheets.set(file,sheet)
    return sheet
  }

  begin(frame) {
    if (!frame || !wc3FoundationPack || this.disposed) return
    const races=new Set([frame.playerRace,frame.aiRace,...(frame.players??[]).map(p=>p.race)])
    const kinds=new Set()
    for(const [kind,spec] of Object.entries(WC3_UNIT_SPECS)) {
      if(spec.building && !spec.neutral && races.has(spec.race)) kinds.add(kind)
    }
    for (const e of frame.entities ?? []) {
      if(e.resource?.appearance==='goldMine') kinds.add('wc3_ngol')
      if(WC3_UNIT_SPECS[e.kind]?.building && !e.ugcModel) kinds.add(e.kind)
    }
    this.opening=Promise.all([...kinds].map(k=>this.prepare(k)))
  }

  create(kind) {
    const t=this.templates.get(kind)
    if (!t) return
    const mesh=new T.Mesh(t.geometry.clone(),t.sheet.material)
    mesh.name='wc3.ground.'+kind
    mesh.wcShadowRect=t.rect
    mesh.wcForm=t.form
    mesh.wcFade=mesh.wcRooted=1
    mesh.userData.skipRemains=true
    mesh.position.y=.32
    mesh.renderOrder=RENDER_ORDER.GROUND_DECAL
    mesh.receiveShadow=true
    mesh.raycast=()=>{}
    return mesh
  }

  async warmup(holder,upload) {
    const active=await this.opening
    if (this.disposed || !this.atlas || !active?.length)return
    upload(this.atlas)
    const staged=new Set()
    for(const t of active){
      if (!t || staged.has(t.sheet))continue
      staged.add(t.sheet)
      for(const map of Object.values(t.sheet.maps)) upload(map)
      const mesh=new T.Mesh(t.geometry,t.sheet.material)
      mesh.wcShadowRect=t.rect
      mesh.frustumCulled=false
      mesh.receiveShadow=true
      holder.add(mesh)
    }
  }

  dispose() {
    this.disposed=true
    this.atlas?.dispose()
    for (const entry of this.templates.values()) entry.geometry.dispose()
    for (const sheet of this.sheets.values()) disposeSheet(sheet)
    this.templates.clear()
    this.sheets.clear()
    this.jobs.clear()
  }
}

export function groundOpacity(form,build,seconds) {
  // Only construction progress advances this fade. Late joins, pauses
  // and resumed sites use the same pose as the building.
  const birth=Math.min(1,(form?.birth ?? 1)/Math.max(1,seconds ?? 1))
  return build>=1 ? 1 : T.MathUtils.smoothstep(build,0,birth)
}

export function updateGround(mesh,e,spec,rooting,progress) {
  const form=mesh.wcForm
  const onGround=rooting ? (e.uprooted ? progress : 1-progress) : e.uprooted ? 0 : 1
  mesh.wcRooted=T.MathUtils.clamp(onGround,0,1)
  mesh.wcFade=groundOpacity(form,e.build ?? 1,spec.time)
  mesh.visible=e.started!==false && !e.flying && mesh.wcFade>0 && (mesh.wcRooted>0 || !!form.mobile)
}
