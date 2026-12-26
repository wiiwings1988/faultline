import * as T from 'three'
import {catalog as terrainItems} from './terrain-items.mjs'
import {aftermathItems} from './environment/index.mjs'
import {createRenderTarget, isContextLost, isWebGPUBackend} from './renderer.mjs'

const catalog=[...terrainItems,...aftermathItems]

// The stage owns the atlas. A generated swatch is the only sample whose
// buffers, material and texture handles belong to this viewer.
function releaseSample(sample){
  if(!sample)return
  sample.removeFromParent()
  if(sample.userData.localSample!==true)return
  const textures=new Set(Object.values(sample.material).filter(t=>t?.isTexture))
  for(const texture of textures)texture.dispose()
  sample.geometry.dispose()
  sample.material.dispose()
}

function describe(sample){
  const materials=new Set()
  let triangles=0
  sample.traverseVisible(node=>{
    if(!node.isMesh)return
    const g=node.geometry
    const count=g.index?.count??g.getAttribute('position').count
    const length=Math.max(0,Math.min(count-g.drawRange.start,g.drawRange.count))
    triangles+=Math.floor(length/3)*(node.isInstancedMesh?node.count:1)
    for(const m of [node.material].flat())materials.add(m)
  })
  const surface=[...materials]
  const channels=[]
  if(surface.some(m=>m.map))channels.push('底色贴图')
  if(surface.some(m=>m.vertexColors))channels.push('顶点色')
  if(surface.some(m=>m.normalMap))channels.push('法线')
  if(surface.some(m=>m.metalnessMap&&m.roughnessMap))channels.push('金属与粗糙度')
  if(surface.some(m=>m.emissiveMap||m.emissive?.getHex()))channels.push('发光')
  const bounds=new T.Box3().setFromObject(sample,true)
  if(bounds.isEmpty()||!triangles)throw Error('所选款没有可显示的网格')
  const size=bounds.getSize(new T.Vector3()).toArray().map(v=>Number(v.toFixed(1)))
  return {bounds,surface:[materials.size+' 种材质',...channels].join(' · '),
    triangles:triangles.toLocaleString('zh-CN'),size:size.join(' × ')}
}

// Keep the orthographic battlefield projection untouched. A larger viewport
// crops its excess dimension to this canvas. Centre and scale the model in
// the camera's coordinate frame, never by changing the camera itself.
function frameSubject(subject,camera,target,turntable,restBounds){
  let box
  if(restBounds){
    // Project the same unanimated, unparented bounds at any turntable angle.
    // Expanding particle systems and oscillating joints never drive the zoom.
    const q=camera.quaternion.clone().invert().multiply(turntable.quaternion)
    box=restBounds.clone().applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(q))
  }else{
    subject.position.set(0,0,0)
    subject.scale.setScalar(1)
    subject.quaternion.copy(camera.quaternion).invert()
    subject.updateMatrixWorld(true)
    box=new T.Box3().setFromObject(subject,true)
  }
  const extent=box.getSize(new T.Vector3())
  const {width,height}=target
  const w=(camera.right-camera.left)/camera.zoom,h=(camera.top-camera.bottom)/camera.zoom
  const pixels=Math.max(width/w,height/h)
  const vw=Math.round(w*pixels),vh=Math.round(h*pixels)
  target.viewport.set(Math.round((width-vw)/2),Math.round((height-vh)/2),vw,vh)
  const scale=.8*Math.min(width/pixels/extent.x,height/pixels/extent.y,
    (camera.far-camera.near)/extent.z)
  if(!Number.isFinite(scale)||scale<=0)throw Error('模型尺寸不可用')
  subject.quaternion.identity()
  subject.scale.setScalar(scale)
  box.getCenter(subject.position).multiplyScalar(-scale)
  subject.position.z-=(camera.near+camera.far)*.5
  subject.position.applyMatrix4(camera.matrixWorld)
}

class CatalogPreview {
  constructor(canvas,lighting){
    this.ink=canvas.getContext('2d',{alpha:false})
    this.frame=this.ink.createImageData(canvas.width,canvas.height)
    this.bytes=new Uint8Array(this.frame.data.length)
    this.target=createRenderTarget(canvas.width,canvas.height,{colorSpace:T.SRGBColorSpace})
    this.readbackTicket=0
    this.disposed=false
    this.scene=new T.Scene()
    this.lightingScene=lighting.scene
    this.scene.background=new T.Color(0x243135)
    this.subject=new T.Group()
    this.turntable=new T.Group()
    this.subject.add(this.turntable)
    this.scene.add(this.subject)
    this.clay=new T.MeshStandardMaterial({color:0xc8c6be,roughness:.87,side:T.DoubleSide})
    this.lights=[lighting.sky,lighting.key,lighting.rim,lighting.front].map(source=>{
      const copy=source.clone(false)
      copy.castShadow=false
      this.scene.add(copy)
      if(copy.isDirectionalLight){
        copy.target.position.set(0,0,0)
        this.scene.add(copy.target)
      }
      return {source,copy}
    })
  }
  draw({renderer,camera},sample,yaw,grey,restBounds){
    const lens=camera.camera
    for(const {source,copy} of this.lights){
      copy.position.copy(source.position)
      copy.color.copy(source.color)
      copy.intensity=source.intensity
      if(copy.isDirectionalLight)copy.position.sub(source.target.position)
      if(copy.isHemisphereLight)copy.groundColor.copy(source.groundColor)
    }
    if(sample.parent!==this.turntable)this.turntable.add(sample)
    this.turntable.rotation.y=T.MathUtils.degToRad(yaw)
    this.scene.overrideMaterial=grey?this.clay:null
    this.scene.environment=grey?null:(this.lightingScene?.environment??null)
    frameSubject(this.subject,lens,this.target,this.turntable,restBounds)
    if(isContextLost(renderer))throw Error('显卡上下文不可用，请稍后重试')
    const oldTarget=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel()
    const auto=renderer.autoClear,shadow=renderer.shadowMap
    const autoColor=renderer.autoClearColor,autoDepth=renderer.autoClearDepth
    const clear=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha()
    const enabled=shadow.enabled,update=shadow.autoUpdate,needs=shadow.needsUpdate
    const xr=renderer.xr?.enabled
    const {width,height}=this.target
    let readPromise=null
    try{
      if(renderer.xr)renderer.xr.enabled=false
      shadow.enabled=false
      shadow.autoUpdate=false
      renderer.autoClear=renderer.autoClearColor=renderer.autoClearDepth=true
      // Binding a target applies its own viewport and scissor. No global
      // viewport, clear colour, pixel ratio or drawing buffer is resized.
      renderer.setRenderTarget(this.target)
      renderer.render(this.scene,lens)
      if(typeof renderer.readRenderTargetPixelsAsync==='function'){
        const ticket=++this.readbackTicket
        const topDown=isWebGPUBackend(renderer)
        readPromise=renderer.readRenderTargetPixelsAsync(this.target,0,0,width,height).then(buf=>{
          if(this.disposed||ticket!==this.readbackTicket)return
          const src=buf instanceof Uint8Array?buf:new Uint8Array(buf.buffer,buf.byteOffset,buf.byteLength)
          this.blitBytes(src,width,height,topDown)
        }).catch(()=>{})
      }else{
        renderer.readRenderTargetPixels(this.target,0,0,width,height,this.bytes)
      }
    }finally{
      renderer.autoClear=auto
      renderer.autoClearColor=autoColor
      renderer.autoClearDepth=autoDepth
      shadow.enabled=enabled
      shadow.autoUpdate=update
      shadow.needsUpdate=needs
      if(renderer.xr)renderer.xr.enabled=xr
      renderer.setRenderTarget(oldTarget,face,level)
      renderer.setClearColor(clear,alpha)
    }
    if(!readPromise){
      this.blitBytes(this.bytes,width,height,false)
    }
  }
  blitBytes(src,width,height,topDown){
    const stride=width*4
    if(topDown){
      this.frame.data.set(src.subarray(0,width*height*4))
    }else{
      for(let y=0;y<height;y++){
        this.frame.data.set(src.subarray(y*stride,(y+1)*stride),(height-1-y)*stride)
      }
    }
    this.ink.putImageData(this.frame,0,0)
  }
  dispose(){
    this.disposed=true
    this.readbackTicket++
    this.target.dispose()
    this.clay.dispose()
    for(const {copy} of this.lights)copy.shadow?.dispose()
    this.scene.clear()
  }
}

function optionsFor(select,rows,pick){
  const children=rows.map(([value,text])=>{
    const entry=document.createElement('option')
    entry.value=value
    entry.textContent=text
    return entry
  })
  select.replaceChildren(...children)
  select.value=rows.some(([id])=>id===pick)?pick:rows[0][0]
}

export class TerrainCatalog {
  request=0
  yaw=-15
  disposed=false
  constructor(panel,options,api){
    this.api=api
    this.panel=panel
    const root=this.root=document.createElement('details')
    root.id='gm-terrain-catalog'
    root.dataset.state='idle'
    root.innerHTML=`<summary>地貌图鉴<span></span></summary>
<style>
#gm-terrain-catalog{border-bottom:1px solid #556157;margin-bottom:10px;padding-bottom:8px}
#gm-terrain-catalog summary{cursor:pointer;color:#d8c395;min-height:23px}
#gm-terrain-catalog summary span{float:right;font-size:11px;color:#aab7a8}
#gm-terrain-catalog[open] summary{margin-bottom:7px}
#gm-terrain-catalog .tc-fields{display:grid;gap:6px;grid-template-columns:38% minmax(0,1fr);align-items:center}
#gm-catalog-item{grid-column:1/-1}
#gm-terrain-catalog .tc-still{position:relative;background:radial-gradient(#2d4045,#16272b);border:1px solid #526761;margin:7px 0;overflow:hidden}
#gm-catalog-preview{width:100%;height:auto;display:block}
#gm-terrain-catalog:not([data-state=ready]) canvas{visibility:hidden}
#gm-terrain-catalog .tc-title{position:absolute;inset:7px 8px auto 8px;display:flex;justify-content:space-between;color:#f8dda2;font:600 11px/1.3 ui-monospace,monospace;text-shadow:0 1px 2px #0008}
#gm-catalog-page{color:#bfd0cc}
#gm-terrain-catalog #gm-catalog-status{position:absolute;inset:22px 10px 0;display:grid;place-items:center;text-align:center;white-space:normal;overflow-wrap:anywhere}
#gm-terrain-catalog[data-state=error] #gm-catalog-status{color:#ffbd9b}
#gm-terrain-catalog .tc-actions{display:flex;gap:5px;margin:5px 0;align-items:center}
#gm-terrain-catalog #gm-catalog-motion[hidden]{display:none}
#gm-terrain-catalog #gm-catalog-location button[hidden]{display:none}
#gm-terrain-catalog #gm-catalog-location{flex-wrap:wrap}
#gm-terrain-catalog #gm-catalog-location button{flex:auto}
#gm-terrain-catalog #gm-catalog-replay{border-color:#998052;color:#f3d591}
#gm-terrain-catalog button{flex:1;min-height:28px;min-width:0;padding:3px;border:1px solid #526760;background:#263d40}
#gm-terrain-catalog button:hover:enabled{filter:brightness(1.2)}
#gm-terrain-catalog button:disabled{cursor:default;opacity:.48}
#gm-terrain-catalog label{display:flex;align-items:center;gap:5px;white-space:nowrap;padding:0 4px;color:#e3cb93;cursor:pointer}
#gm-terrain-catalog .tc-meta{font-size:11px;line-height:1.65;color:#b8c8c0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
#gm-terrain-catalog .tc-meta div{display:flex;flex-wrap:wrap;column-gap:10px;justify-content:space-between}
</style>
<div class="tc-fields">
  <select id="gm-catalog-category" aria-label="地貌分类"></select>
  <select id="gm-catalog-group" aria-label="资产组"></select>
  <select id="gm-catalog-item" aria-label="地貌款号"></select>
</div>
<div class="tc-still">
  <canvas id="gm-catalog-preview" width="552" height="400" role="img" aria-label="地貌模型"></canvas>
  <div class="tc-title"><span id="gm-catalog-code"></span><span id="gm-catalog-page"></span></div>
  <output id="gm-catalog-status" role="status"></output>
</div>
<div class="tc-actions">
  <button id="gm-catalog-prev" type="button">上一件</button>
  <button id="gm-catalog-next" type="button">下一件</button>
  <label><input id="gm-catalog-clay" type="checkbox">灰模对照</label>
</div>
<div class="tc-actions">
  <button id="gm-catalog-left" type="button" title="左转 45°">左转</button>
  <button id="gm-catalog-reset" type="button">正面</button>
  <button id="gm-catalog-right" type="button" title="右转 45°">右转</button>
  <button id="gm-catalog-retry" type="button" hidden>重试</button>
</div>
<div class="tc-actions" id="gm-catalog-motion" hidden>
  <button id="gm-catalog-replay" type="button">重播动作</button>
  <label title="关闭动作与特效，查看静止模型"><input id="gm-catalog-rest" type="checkbox">显示原姿</label>
</div>
<div class="tc-actions" id="gm-catalog-location">
  <button id="gm-catalog-locate" type="button" hidden>定位此款</button>
  <button id="gm-catalog-back" type="button" hidden>返回原视角</button>
</div>
<div class="tc-meta">
  <div><span id="gm-catalog-triangles"></span><span id="gm-catalog-size" title="局部模型宽 × 高 × 深，单位为世界单位"></span></div>
  <span id="gm-catalog-materials"></span>
  <div id="gm-catalog-where"></div>
</div>`
    const q=id=>root.querySelector('#gm-catalog-'+id)
    this.q=q
    this.canvas=q('preview')
    this.clay=q('clay')
    this.rest=q('rest')
    this.category=q('category')
    this.group=q('group')
    this.item=q('item')
    root.querySelector('summary span').textContent=catalog.length+' 款 · 三维预览'
    const categories=[...new Set(catalog.map(o=>o.category))]
    optionsFor(this.category,[['','全部分类'],...categories.map(name=>[name,name])],'')
    this.inField=document.createElement('option')
    this.inField.value='field'
    this.inField.hidden=this.inField.disabled=true
    this.category.append(this.inField)
    this.filter(true)
    this.category.addEventListener('change',()=>this.filter(true),options)
    this.group.addEventListener('change',()=>this.filter(false),options)
    this.item.addEventListener('change',()=>this.select(),options)
    const click=(id,fn)=>q(id).addEventListener('click',fn,options)
    const step=delta=>{
      const count=this.item.options.length
      this.item.selectedIndex=(this.item.selectedIndex+delta+count)%count
      this.select()
    }
    click('prev',()=>step(-1))
    click('next',()=>step(1))
    click('retry',()=>this.select())
    click('left',()=>this.turn(this.yaw-45))
    click('right',()=>this.turn(this.yaw+45))
    click('reset',()=>this.turn(0))
    click('locate',()=>{
      const points=this.api.locations()?.get(this.root.dataset.id)
      if(!points?.length)return
      this.api.locate(points[this.instance%points.length])
      this.instance=(this.instance+1)%points.length
      this.refreshLocation()
    })
    click('back',()=>{
      if(this.api.canReturn())this.api.locate()
      this.refreshLocation()
    })
    click('replay',()=>{
      this.hold=false
      this.rewind()
    })
    this.rest.addEventListener('change',()=>{
      this.hold=this.rest.checked
      this.rewind()
    },options)
    this.clay.addEventListener('change',()=>this.rewind(),options)
    root.addEventListener('toggle',()=>{
      if(root.open)this.select()
      else this.unload()
    },options)
    options.signal.addEventListener('abort',()=>this.dispose(),{once:true})
    const after=panel.querySelector('#gm-terrain-lab')??panel.querySelector('header')
    after.after(root)
  }
  filter(rebuildGroups){
    const kind=this.category.value
    const items=catalog.filter(o=>kind==='field'?this.locations?.has(o.id):!kind||o.category===kind)
    if(rebuildGroups){
      const groups=[...new Map(items.map(o=>[o.group,o.group+' · '+o.name]))]
      optionsFor(this.group,[['','全部资产组'],...groups],'')
    }
    this.choices=items.filter(o=>!this.group.value||o.group===this.group.value)
    optionsFor(this.item,this.choices.map(o=>[o.id,o.id+' · '+o.variant]),this.item.value)
    this.q('prev').disabled=this.q('next').disabled=this.choices.length<2
    this.select()
  }
  refreshLocation(){
    const locations=this.api.locations?.()
    if(locations!==this.locations){
      this.locations=locations
      this.instance=0
      this.inField.hidden=this.inField.disabled=!locations?.size
      this.inField.textContent='本图可定位 · '+(locations?.size??0)+' 款'
      if(this.category.value==='field'){
        if(!locations?.size)this.category.value=''
        this.filter(true)
      }
    }
    const points=locations?.get(this.root.dataset.id)
    const count=points?.length??0
    if(this.root.dataset.id?.startsWith('W')&&this.shownPlaces!==points){
      this.shownPlaces=points
      const names=[...new Set(points?.map(p=>p.encounter))]
      this.q('where').textContent=names.length?'本图现场 · '+names.join('、'):'本图未摆放，可查看单件'
    }
    const locate=this.q('locate'),back=this.q('back')
    const returning=!!this.api.canReturn?.()
    if(locate.hidden!==!count)locate.hidden=!count
    if(back.hidden!==!returning)back.hidden=!returning
    if(count){
      const label=(count>1?'定位 '+(this.instance+1)+' / '+count:'定位此款')+(returning?'':' · 暂隐地形迷雾')
      if(locate.textContent!==label)locate.textContent=label
    }
  }
  turn(degrees){
    this.yaw=(degrees+360)%360
    if(this.playing)this.repaint=true
    else this.draw()
  }
  state(status,message=''){
    this.root.dataset.state=status
    this.q('status').textContent=message
    this.q('retry').hidden=status!=='error'
    this.q('motion').hidden=status!=='ready'||!this.motion?.active
    for(const id of ['left','right','reset','clay'])this.q(id).disabled=status!=='ready'
  }
  release(){
    this.motion?.reset()
    this.motion?.dispose()
    this.motion=null
    this.restBounds=null
    this.repaint=false
    releaseSample(this.sample)
    this.sample=null
  }
  unload(){
    this.request++
    this.deferred=false
    this.release()
    this.preview?.dispose()
    this.preview=null
    this.state('idle')
  }
  async select(){
    if(this.disposed||!this.root.open)return
    this.deferred=false
    const ticket=++this.request
    const entry=this.choices[this.item.selectedIndex]
    const {id,variant}=entry
    this.root.dataset.id=id
    this.instance=0
    this.shownPlaces=null
    this.q('where').textContent=entry.category==='战争遗迹'?'战场布景':
      entry.where?'手动组合可见于'+entry.where:'仅供单件预览'
    this.q('code').textContent=id+' · '+entry.name
    this.q('page').textContent=(this.item.selectedIndex+1)+' / '+this.choices.length
    this.canvas.setAttribute('aria-label',id+' '+variant+' 三维预览')
    for(const id of ['triangles','size','materials'])this.q(id).textContent=''
    this.release()
    this.state('loading','正在加载 '+variant+'…')
    try{
      const object=await this.api.load(id)
      if(ticket!==this.request||this.disposed||!this.root.open){
        releaseSample(object)
        return
      }
      if(this.suspended||this.hidden){
        releaseSample(object)
        this.deferred=true
        return
      }
      this.sample=object
      this.sample.visible=true
      // Count and measure the model before motion can add effect geometry.
      const info=describe(object)
      this.motion=this.api.motion?.(object,id)
      this.hold=false
      if(this.motion?.active){
        this.restBounds=info.bounds
        if(this.motion.groundSpan){
          const center=info.bounds.getCenter(new T.Vector3())
          const half=this.motion.groundSpan*.5
          this.restBounds.min.setX(center.x-half).setZ(center.z-half)
          this.restBounds.max.setX(center.x+half).setZ(center.z+half)
        }
        if(this.motion.hasParticles||this.motion.hasSpores){
          const span=this.restBounds.getSize(new T.Vector3())
          this.restBounds.max.y+=Math.max(span.x,span.y,span.z)*(this.motion.hasSpores ? .48 : .31)
        }
      }
      this.q('triangles').textContent=(object.userData.localSample?'样片 · ':'')+info.triangles+' 三角面'
      this.q('size').textContent='宽高深 '+info.size
      this.q('materials').textContent=info.surface
      this.rewind()
    }catch(error){
      if(ticket===this.request&&!this.disposed)this.fail(error)
    }
  }
  get playing(){
    return this.motion?.active&&!this.hold&&!this.clay.checked
  }
  get hidden(){
    return this.panel.hidden||this.panel.parentElement?.hidden
  }
  rewind(){
    if(!this.sample)return
    this.motion?.reset()
    this.startedAt=this.frameAt=undefined
    this.rest.checked=this.hold||this.clay.checked
    this.rest.disabled=this.q('replay').disabled=this.clay.checked
    this.repaint=true
    if(!this.playing)this.draw()
  }
  suspend(){
    if(this.suspended||this.disposed)return
    this.suspended=true
    if(this.playing){
      this.motion.reset()
      this.startedAt=this.frameAt=undefined
      this.repaint=true
    }
  }
  // Stage.draw supplies wall time even when the match is paused. Step the
  // isolated preview at most 25 times/s and skip readback between gestures.
  tick(now){
    if(this.disposed||this.hidden)return
    this.suspended=false
    if(!this.root.open)return
    this.refreshLocation()
    if(this.deferred){this.select();return}
    if(!this.sample)return
    if(!this.playing){
      if(this.repaint)this.draw()
      return
    }
    if(this.frameAt!==undefined&&now-this.frameAt<40)return
    this.frameAt=now
    this.startedAt??=now
    try{
      const changed=this.motion.update((now-this.startedAt)*.001,{preview:true})
      if(changed||this.repaint)this.draw()
    }catch(error){this.fail(error)}
  }
  draw(){
    if(this.disposed||!this.root.open||!this.sample)return
    if(this.suspended||this.hidden){this.repaint=true;return}
    try{
      this.preview??=new CatalogPreview(this.canvas,this.api.lighting)
      this.preview.draw(this.api,this.sample,this.yaw,this.clay.checked,this.restBounds)
      this.repaint=false
      if(this.root.dataset.state!=='ready')this.state('ready')
    }catch(error){this.fail(error)}
  }
  fail(error){
    this.release()
    this.state('error','预览失败。'+(error?.message??String(error)))
  }
  dispose(){
    if(this.disposed)return
    this.disposed=true
    this.unload()
    this.root.remove()
  }
}
