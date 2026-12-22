import * as T from 'three'
import {Stage} from './index.mjs'
import {FrontierPlaceholderFactory} from '../models/frontier-placeholder.mjs'
import {frontierGuide} from '../ui/frontier-guide.mjs'

const FIELD_WIDTH = 1024
const FIELD_HEIGHT = 768
const BUILD_KEYS = ['mine', 'factory', 'habitat', 'circulation', 'water']
const BUILD_NAMES = {hq:'殖民指挥中心',mine:'岩矿采掘站',factory:'建材加工厂',
  habitat:'标准居住舱',circulation:'环境保障站',water:'净化取水站'}
const STATES = {construction:'施工',running:'运转',waiting:'等候',idle:'待工'}
const SHIPS = {away:'航班在途',approach:'接近基地',landed:'接驳与卸载',depart:'航班离港'}
const fmt = value => Number.isFinite(value) ? Number(value.toFixed(1)).toLocaleString('zh-CN') : '—'
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)

function emptyStageFrame(tick,map) {
  return {tick,entities:[],fx:[],money:0,pop:0,cap:0,kills:0,winner:null,map}
}

function terrainRing(center,radius,color,heightAt) {
  const base=heightAt(center.x,center.y)
  const points=Array.from({length:72},(_,i)=>{
    const a=i/72*Math.PI*2,x=Math.cos(a)*radius,z=Math.sin(a)*radius
    return new T.Vector3(x,heightAt(center.x+x,center.y+z)-base+1.2,z)
  })
  return new T.LineLoop(new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({color,transparent:true,opacity:.82,depthWrite:false}))
}
function footprintContact(building,heightAt) {
  // A contour-matched contact layer, draped over the surveyed relief. The
  // outer ring fades to zero and does not become a circular false shadow.
  const base=heightAt(building.x,building.y),w=building.width/2,d=building.height/2
  const xyz=[],rgba=[],indices=[]
  for(const [margin,alpha] of [[-3,.46],[0,.34],[7,0]]){
    const a=w+margin,b=d+margin,cut=Math.min(5,a*.2,b*.2)
    const outline=[[-a+cut,-b],[a-cut,-b],[a,-b+cut],[a,b-cut],
      [a-cut,b],[-a+cut,b],[-a,b-cut],[-a,-b+cut]]
    for(const [x,z] of outline){
      xyz.push(x,heightAt(building.x+x,building.y+z)-base+.16,z)
      rgba.push(1,1,1,alpha)
    }
  }
  for(let ring=0;ring<2;ring++)for(let i=0;i<8;i++){
    const a=ring*8+i,b=ring*8+(i+1)%8
    indices.push(a,b,b+8,a,b+8,a+8)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgba,4))
  geometry.setIndex(indices);geometry.computeBoundingSphere()
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({color:0x261f18,
    vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))
  mesh.name='frontier.foundation-contact'
  return mesh
}
function makeGhost(group) {
  const geometry=new T.PlaneGeometry(1,1,4,4).rotateX(-Math.PI/2)
  const mesh=new T.Mesh(geometry,
    new T.MeshBasicMaterial({color:0x9ce5bc,opacity:.28,transparent:true,depthWrite:false,side:T.DoubleSide}))
  mesh.visible=false
  group.add(mesh)
  const border=new T.LineLoop(new T.BufferGeometry().setFromPoints([
    new T.Vector3(-.5,0,-.5),new T.Vector3(.5,0,-.5),
    new T.Vector3(.5,0,.5),new T.Vector3(-.5,0,.5),
  ]),new T.LineBasicMaterial({color:0xa9ffca}))
  border.position.y=.85
  border.visible=false
  group.add(border)
  return {mesh,border}
}

function createPanel(host,defs) {
  const root=document.createElement('div')
  root.className='fd-a0'
  root.innerHTML=`
    <section class="fd-top" aria-label="经营资源">
      <div class="fd-brand"><strong>边境防线</strong><small>Frontier Defense · A0 经营原型</small></div>
      <div class="fd-stats" id="fd-stats">
        ${[['material','建材'],['rock','原矿'],['water','净水'],['alloy','合金'],
           ['population','居民 / 床位'],['service','环控名额'],['jobs','在岗 / 待业'],
           ['power','电力'],['arrival','下班接驳']].map(([id,name])=>`<div class="fd-stat"><span>${name}</span><b data-stat="${id}">—</b></div>`).join('')}
      </div>
      <div class="fd-top-actions">
        <button data-action="pause" type="button">暂停</button>
        <button data-action="reset" type="button">重开</button>
        <button data-action="home" type="button">主菜单</button>
      </div>
    </section>
    <aside class="fd-guide" aria-label="经营引导">
      <div class="fd-guide-head"><strong>开拓任务</strong><small data-read="guide-progress">第一条经营链</small><button data-action="guide-toggle" type="button" aria-label="收起或展开引导">收起</button></div>
      <div class="fd-guide-body">
        <h3 class="fd-guide-title" data-read="guide-title">建立采掘站</h3>
        <p class="fd-guide-description" data-read="guide-description">建立第一条真正运行的生产线。</p>
        <div class="fd-guide-actions">
          <button type="button" data-action="guide-build">按建议位置建造</button>
          <button type="button" data-action="guide-place">手动放置</button>
        </div>
        <ul class="fd-guide-steps" data-read="guide-steps"></ul>
        <div class="fd-guide-milestones" data-read="guide-milestones"></div>
      </div>
    </aside>
    <aside class="fd-panel" aria-label="殖民地状态">
      <h3>接驳调度</h3>
      <p>优先目标</p>
      <select id="fd-priority" aria-label="接驳优先级">
        <option value="balanced">均衡 · 人员与货物</option>
        <option value="people">居民优先</option>
        <option value="materials">工业物资优先</option>
      </select>
      <p data-read="ship">等待下一班航船</p>
      <small data-read="cargo"></small>
      <hr>
      <h3 data-read="inspect-name">经营状态</h3>
      <div class="fd-inspector" data-read="inspect">
        <p>点击建筑查看其工作状态。</p>
      </div>
      <button type="button" data-action="facility" hidden>暂停设施</button>
    </aside>
    <div class="fd-event" aria-live="polite">建立第一条建材产线，扩大可入住名额。</div>
    <section class="fd-bottom" aria-label="建筑指令">
      <div class="fd-map-wrap"><canvas class="fd-map-canvas" width="192" height="144" aria-label="殖民地小地图，点击移动镜头"></canvas><button type="button" class="fd-map-home" data-action="focus">回到基地</button></div>
      <div class="fd-bottom-head"><strong>建设设施</strong>
        <small data-read="build-hint">选择建筑后在战场放置 · Esc 取消 · WASD / 方向键移动 · 滚轮缩放</small>
      </div>
      <div class="fd-builds">
        ${BUILD_KEYS.map((kind,i)=>{
          const d=defs[kind]
          return `<button type="button" data-build="${kind}" aria-label="${BUILD_NAMES[kind]}"><b>${i+1} · ${BUILD_NAMES[kind]}</b>
            <em>${d.cost} 建材 · ${d.workers} 人 · ${d.power} 电</em>
            <small>${d.description}</small></button>`
        }).join('')}
      </div>
    </section>`
  host.replaceChildren(root)
  return root
}
function selectedBuilding(frame,id) {
  return frame?.buildings.find(b=>b.id===id)
}

/**
 * A0 is composed using the main Stage/camera/lighting. Only the worker owns
 * economy state; visual nodes interpolate detached snapshots.
 */
export async function startFrontier({arena,labels,host,loading,chunkLoader,defs,previewPlacement,map,origin,createMatch}) {
  const world=p=>({x:p.x+origin.x,y:p.y+origin.y})
  const local=p=>({x:p.x-origin.x,y:p.y-origin.y})
  document.title='断层前线 · Frontier Defense 经营原型'
  document.documentElement.style.setProperty('--top','66px')
  document.documentElement.style.setProperty('--bottom','140px')
  await chunkLoader.loadStyle('presentation/ui/frontier-a0.css')
  const panel=createPanel(host,defs)
  const stateEls=new Map([...panel.querySelectorAll('[data-stat]')].map(el=>[el.dataset.stat,el]))
  const read=key=>panel.querySelector('[data-read="'+key+'"]')
  const eventText=panel.querySelector('.fd-event')
  const tags=document.createElement('div')
  tags.className='fd-tags'
  document.body.append(tags)
  const stage=new Stage(arena,labels,chunkLoader)
  // Mount the original, full battlefield terrain rather than a separate board.
  // The domain rules use the same surveyed Storm Ridge parcel for walk/build.
  await stage.environment.load()
  stage.configureEnvironment({scene:'terrain',weather:'clear',creep:false,fogVisible:false,weatherVisible:true})
  stage.accept(emptyStageFrame(0,map),performance.now())
  const root=new T.Group()
  root.name='frontier.a0'
  root.position.set(origin.x,0,origin.y)
  stage.scene.add(root)
  const localHeight=(x,y)=>stage.surfaceHeightAt(x+origin.x,y+origin.y)
  const ghost=makeGhost(root)
  const marker=new T.Group()
  marker.name='frontier.guide.marker'
  root.add(marker)
  const markerTag=document.createElement('span')
  markerTag.className='fd-tag fd-guide-marker'
  markerTag.dataset.guide='true'
  tags.append(markerTag)
  markerTag.hidden=true
  let markerKey='',markerRing=null
  const factory=new FrontierPlaceholderFactory()
  await factory.load()
  const instances=new Map()
  const keyPressed=new Set()
  let frame=null, prior=null, frameAt=0, paused=false, chosen=null, inspecting=null
  let cursor=null, drag=null, raf=0, last=performance.now(), match=null, disposed=false
  let stageTick=-1, guide=null, guideKey='', guideHidden=false
  const mapCanvas=panel.querySelector('.fd-map-canvas')
  const mapContext=mapCanvas.getContext('2d')
  const mapBase=document.createElement('canvas')
  mapBase.width=mapCanvas.width;mapBase.height=mapCanvas.height
  const mapBaseContext=mapBase.getContext('2d')
  // Sample the terrain under the designated colony parcel for the minimap.
  for(let y=0;y<mapBase.height;y+=3)for(let x=0;x<mapBase.width;x+=3){
    const h=localHeight(x/mapBase.width*FIELD_WIDTH,y/mapBase.height*FIELD_HEIGHT)
    const shade=Math.max(0,Math.min(18,Math.round(h*1.9+9)))
    mapBaseContext.fillStyle=`rgb(${38+shade},${47+shade},${44+shade})`
    mapBaseContext.fillRect(x,y,3,3)
  }

  const tagFor=key=>{
    if(instances.get(key)?.tag)return instances.get(key).tag
    const tag=document.createElement('span')
    tag.className='fd-tag';tags.append(tag)
    return tag
  }
  function upsert(key,kind,makeTag=false) {
    let entry=instances.get(key)
    if(!entry) {
      const visual=factory.create(kind)
      root.add(visual.root)
      entry={visual,tag:makeTag?tagFor(key):null}
      instances.set(key,entry)
    }
    return entry
  }
  function releaseInstance(item){
    for(const layer of [item.zone,item.contact])if(layer){layer.geometry.dispose();layer.material.dispose()}
    item.visual.dispose();item.tag?.remove()
  }
  const positionTag=(entry,p,height,text,state,selected=false,source=false)=>{
    if(!entry.tag)return
    const w=world(p),q=stage.camera.project(w.x,w.y,height)
    entry.tag.style.left=q.x+'px';entry.tag.style.top=q.y+'px'
    entry.tag.textContent=text
    entry.tag.dataset.state=state||''
    entry.tag.dataset.selected=String(selected)
    entry.tag.dataset.source=String(source)
  }
  const liveTime=now=>frame ? Math.max(0,frame.time ?? frame.tick/20) +
    (paused?0:Math.min(.05,Math.max(0,now-frameAt)/1000)) : 0
  function interpolate(items,old,alpha,id) {
    const from=old?.find(item=>item.id===id)
    const to=items.find(item=>item.id===id)
    if(!from||!to)return to
    return {...to,x:from.x+(to.x-from.x)*alpha,y:from.y+(to.y-from.y)*alpha,
      moving:distance(from,to)>.01}
  }
  function syncVisuals(now) {
    if(!frame)return
    const time=liveTime(now),alpha=paused?1:Math.min(1,Math.max(0,now-frameAt)/50)
    const valid=new Set()
    function show(key,kind,e,move,tag,height=0,angle=0) {
      valid.add(key)
      const item=upsert(key,kind,Boolean(tag))
      item.visual.root.position.set(move.x,localHeight(move.x,move.y),move.y)
      item.visual.root.rotation.y=angle
      item.visual.update({...e,x:move.x,y:move.y},time)
      if(e.width&&e.height&&BUILD_NAMES[e.kind]&&!item.contact){
        item.contact=footprintContact(e,localHeight)
        item.visual.root.add(item.contact)
      }
      if((kind==='rock'||kind==='waterSource'||kind==='pad')&&e.r&&!item.zone){
        item.zone=terrainRing(move,e.r,kind==='waterSource'?0x75cce0:0xe2b675,localHeight)
        item.visual.root.add(item.zone)
      }
      if(tag)positionTag(item,move,height,tag,e.state,inspecting===e.id,kind==='rock'||kind==='waterSource')
      return item
    }
    if(frame.terrain) {
      const {rock,water}=frame.terrain,landingPad=frame.landingPad
      if(rock)show('source:rock','rock',rock,rock,'岩矿区 · 剩余'+fmt(rock.remaining),60)
      if(water)show('source:water','waterSource',water,water,'水源 · 净化取水站',3)
      if(landingPad)show('source:pad','pad',landingPad,landingPad,'接驳坪',3)
      const hq=frame.buildings.find(b=>b.kind==='hq')
      const wh=frame.terrain.warehouse
      if(wh) {
        show('source:warehouse','warehouse',{stock:frame.stock},wh,'工业货场',26)
      } else if(hq) {
        const item=show('source:warehouse','warehouse',{stock:frame.stock},{x:hq.x+43,y:hq.y+38},null)
        item.visual.root.scale.setScalar(.32)
      }
    }
    for(const b of frame.buildings) {
      const name=BUILD_NAMES[b.kind]??b.kind
      const state=b.state??'idle'
      const suffix=state==='construction'?' · '+Math.floor((b.progress??0)*100)+'%': ' · '+(STATES[state]??state)
      show('b:'+b.id,b.kind,b,b,name+suffix,b.kind==='hq'?77:43)
      if(state==='construction'){
        const worker={x:b.x+b.width/2+18,y:b.y+b.height/2+12}
        show('work:'+b.id,'scv',{id:b.id,state:'running',moving:false},worker,null,0,Math.atan2(b.x-worker.x,b.y-worker.y))
      }
    }
    for(const truck of frame.trucks) {
      const move=interpolate(frame.trucks,prior?.trucks,alpha,truck.id)??truck
      const dx=(truck.targetX??truck.x)-truck.x,dy=(truck.targetY??truck.y)-truck.y
      show('t:'+truck.id,'hauler',truck,move,null,0,Math.abs(dx)+Math.abs(dy)>.1?Math.atan2(dx,dy):0)
    }
    for(const resident of frame.residents) {
      const move=interpolate(frame.residents,prior?.residents,alpha,resident.id)??resident
      const old=prior?.residents.find(r=>r.id===resident.id)
      const angle=old&&distance(old,resident)>0.01?Math.atan2(resident.x-old.x,resident.y-old.y):0
      show('r:'+resident.id,'civilian',{...resident,moving:move.moving},move,null,0,angle)
    }
    if(frame.ship&&frame.ship.state!=='away') {
      const prev=prior?.ship
      const move=prev?.state===frame.ship.state?{x:prev.x+(frame.ship.x-prev.x)*alpha,y:prev.y+(frame.ship.y-prev.y)*alpha}:frame.ship
      show('ship','lander',frame.ship,move,SHIPS[frame.ship.state]??'接驳航船',82,frame.ship.state==='depart'?Math.PI*.4:-Math.PI*.6)
    }
    for(const [key,item] of instances)if(!valid.has(key)) {
      releaseInstance(item)
      instances.delete(key)
    }
  }
  function updateGhost() {
    const visible=Boolean(chosen&&cursor)
    ghost.mesh.visible=visible;ghost.border.visible=visible
    if(!visible)return
    const d=defs[chosen]
    const result=frame?previewPlacement(frame,chosen,Math.round(cursor.x),Math.round(cursor.y)):{ok:false}
    const color=result.ok?0x99f6bf:0xff976b
    ghost.mesh.material.color.setHex(color);ghost.border.material.color.setHex(color)
    const y=localHeight(cursor.x,cursor.y)
    ghost.mesh.position.set(cursor.x,y+.8,cursor.y);ghost.border.position.set(cursor.x,y+1.25,cursor.y)
    ghost.mesh.scale.set(d.width,1,d.height);ghost.border.scale.set(d.width,1,d.height)
    for(const mesh of [ghost.mesh,ghost.border]){
      // The footprint is draped over the same sampled terrain as the models.
      const geometry=mesh.geometry,position=geometry.attributes.position
      for(let i=0;i<position.count;i++){
        const x=cursor.x+position.getX(i)*d.width
        const z=cursor.y+position.getZ(i)*d.height
        position.setY(i,localHeight(x,z)-y)
      }
      position.needsUpdate=true;geometry.computeBoundingSphere()
    }
    read('build-hint').textContent='放置：'+BUILD_NAMES[chosen]+' · '+(result.ok?'左键确认 · Esc或右键取消':result.reason??'等待殖民地状态')
  }
  function notify(message,error=false) {
    eventText.textContent=message
    eventText.dataset.error=String(error)
  }
  function refreshGuide(force=false) {
    if(!frame)return
    const key=[frame.buildings.length,frame.stock.material,frame.milestones?.materialDelivered,
      frame.milestones?.immigrantsSettled,Math.floor(frame.tick/5)].join('|')
    if(!force&&guide&&guideKey===key)return
    guideKey=key
    guide=frontierGuide(frame,defs,previewPlacement)
    read('guide-progress').textContent=guide.index+' / '+guide.total
    read('guide-title').textContent=guide.title
    read('guide-description').textContent=guide.description
    const steps=read('guide-steps')
    steps.replaceChildren(...guide.steps.map(step=>{
      const li=document.createElement('li')
      li.className='fd-guide-step';li.dataset.done=String(step.done);li.dataset.current=String(step.kind===guide.kind)
      li.textContent=step.label
      return li
    }))
    const milestones=read('guide-milestones')
    milestones.replaceChildren(...guide.milestones.map(item=>{
      const row=document.createElement('div');row.dataset.done=String(item.done)
      const label=document.createElement('strong'),detail=document.createElement('small')
      label.textContent=(item.done?'✓ ':'· ')+item.label;detail.textContent=item.detail
      row.append(label,detail);return row
    }))
    const build=panel.querySelector('[data-action=guide-build]'),place=panel.querySelector('[data-action=guide-place]')
    build.hidden=place.hidden=!guide.kind
    build.disabled=!guide.point
    build.textContent=guide.kind?'建议位置建造'+BUILD_NAMES[guide.kind]:'建议位置建造'
    for(const btn of panel.querySelectorAll('[data-build]')) btn.dataset.recommended=String(btn.dataset.build===guide.kind)
  }
  function drawGuideMarker(now) {
    const point=guideHidden||chosen?null:guide?.point
    if(!point){marker.visible=false;markerTag.hidden=true;return}
    const key=point.x+':'+point.y+':'+guide.kind
    if(markerKey!==key){
      markerKey=key
      if(markerRing){marker.remove(markerRing);markerRing.geometry.dispose();markerRing.material.dispose()}
      markerRing=terrainRing(point,Math.max(defs[guide.kind].width,defs[guide.kind].height)*.58,0xffd18a,localHeight)
      marker.add(markerRing)
    }
    marker.visible=true;marker.position.set(point.x,localHeight(point.x,point.y),point.y)
    markerRing.material.opacity=.72+.24*Math.sin(now*.005)
    const p=world(point),screen=stage.camera.project(p.x,p.y,9)
    markerTag.hidden=false
    markerTag.style.left=screen.x+'px';markerTag.style.top=screen.y+'px'
    markerTag.textContent='建议建造 · '+BUILD_NAMES[guide.kind]
  }
  function drawMap() {
    if(!frame||!mapContext)return
    const g=mapContext,w=mapCanvas.width,h=mapCanvas.height
    const sx=w/FIELD_WIDTH,sy=h/FIELD_HEIGHT
    g.drawImage(mapBase,0,0)
    function circle(p,r,color){
      g.beginPath();g.ellipse(p.x*sx,p.y*sy,r*sx,r*sy,0,0,Math.PI*2)
      g.fillStyle=color;g.fill()
    }
    circle(frame.terrain.rock,frame.terrain.rock.r,'#a99468')
    circle(frame.terrain.water,frame.terrain.water.r,'#508aaf')
    circle(frame.landingPad,frame.landingPad.r,'#706e61')
    for(const b of frame.buildings){
      g.fillStyle=b.state==='construction'?'#d2b16b':'#9dbbd4'
      g.fillRect((b.x-b.width/2)*sx,(b.y-b.height/2)*sy,b.width*sx,b.height*sy)
    }
    for(const t of frame.trucks)circle(t,8,'#e1b86f')
    for(const r of frame.residents)circle(r,4,'#a5d9b2')
    if(guide?.point){g.strokeStyle='#f9d38b';g.lineWidth=1.4;g.strokeRect(guide.point.x*sx-4,guide.point.y*sy-4,8,8)}
    const bounds=stage.camera.bounds(),view=local({x:bounds.x,y:bounds.y})
    g.strokeStyle='#f5ede0';g.lineWidth=1
    g.strokeRect(view.x*sx,view.y*sy,bounds.w*sx,bounds.h*sy)
  }
  function setStat(key,value) { const el=stateEls.get(key);if(el)el.textContent=value }
  function renderPanel() {
    if(!frame)return
    for(const key of ['material','rock','water','alloy'])setStat(key,fmt(frame.stock[key]))
    setStat('population',fmt(frame.population)+' / '+fmt(frame.beds))
    setStat('service',fmt(frame.service))
    setStat('jobs',fmt(frame.jobs.employed)+' / '+fmt(frame.jobs.available))
    setStat('power',fmt(frame.power.used)+' / '+fmt(frame.power.capacity))
    setStat('arrival',Number.isFinite(frame.nextArrival)?Math.ceil(frame.nextArrival)+'秒':'—')
    read('ship').textContent=SHIPS[frame.ship?.state]??'等待下一班航船'
    read('cargo').textContent='下班预计 '+fmt(frame.nextPassengers)+'人 / '+fmt(frame.nextMaterials)+'建材；剩余货运额度 '+fmt(frame.cargoBudget)
    const priority=panel.querySelector('#fd-priority')
    if(frame.arrivalPriority&&priority.value!==frame.arrivalPriority)priority.value=frame.arrivalPriority
    panel.querySelector('[data-action=pause]').textContent=paused?'继续':'暂停'
    for(const btn of panel.querySelectorAll('[data-build]')) {
      btn.dataset.active=String(btn.dataset.build===chosen)
      btn.dataset.affordable=String(frame.stock.material>=defs[btn.dataset.build].cost)
    }
    read('build-hint').textContent=chosen?
      '放置：'+BUILD_NAMES[chosen]+' · 左键确认 · Esc或右键取消':
      '选择建筑后在战场放置 · Esc 取消 · WASD / 方向键移动 · 滚轮缩放'
    const b=selectedBuilding(frame,inspecting)
    read('inspect-name').textContent=b?BUILD_NAMES[b.kind]:'殖民地经营'
    const info=read('inspect')
    info.replaceChildren()
    const lines=b?[
      '工况：'+(STATES[b.state]??b.state)+(b.state==='construction'?' '+Math.floor((b.progress??0)*100)+'%':''),
      '岗位：'+fmt(b.workers)+' / '+fmt(b.workerNeed)+' · 电力：'+fmt(b.power)+' / '+fmt(b.powerNeed),
      (b.reason||defs[b.kind]?.description||'起步居住、仓储和接驳'),
      '进料：'+fmt(b.input)+' · 出料：'+fmt(b.output),
    ]:[
      '采矿 → 自动运输 → 加工 → 建材入库。',
      '扩建住区、环控和水源，接收新居民。',
      '空闲居民自动承接各产业岗位。',
    ]
    for(const line of lines) {
      const p=document.createElement('p');p.textContent=line;info.append(p)
    }
    const facility=panel.querySelector('[data-action=facility]')
    facility.hidden=!b||b.kind==='hq'||b.kind==='habitat'||b.state==='construction'
    facility.textContent=b?.enabled?'暂停本设施':'恢复本设施'
    refreshGuide()
  }
  let lastNote=''
  function accept(next,isPaused) {
    if(disposed)return
    if(next.tick===0&&frame?.tick!==0) {
      inspecting=null;chosen=null;prior=null
      stageTick=-1
      guide=null;guideKey=''
      for(const [key,item] of instances){releaseInstance(item);instances.delete(key)}
      lastNote=''
    }
    prior=frame;frame=next;frameAt=performance.now();paused=isPaused
    if(next.tick!==stageTick) {
      stage.accept(emptyStageFrame(next.tick,map),frameAt)
      stageTick=next.tick
    }
    if(next.message&&next.message!==lastNote) {notify(next.message);lastNote=next.message}
    renderPanel()
    loading.hidden=true
  }
  function choose(kind) {
    chosen=chosen===kind?null:kind
    inspecting=null
    renderPanel();updateGhost()
  }
  const pointer=e=>local(stage.camera.ground({x:e.clientX,y:e.clientY}))
  function onMove(e) {
    cursor=pointer(e)
    if(drag){stage.camera.pan(drag.x-e.clientX,drag.y-e.clientY);drag={x:e.clientX,y:e.clientY};cursor=pointer(e)}
    updateGhost()
  }
  function onDown(e) {
    if(e.button===1){drag={x:e.clientX,y:e.clientY};e.preventDefault();return}
    if(e.button!==0||!frame)return
    cursor=pointer(e)
    if(chosen){
      match?.place(chosen,Math.round(cursor.x),Math.round(cursor.y))
      return
    }
    const hit=frame.buildings.filter(b=>Math.abs(cursor.x-b.x)<=b.width/2&&Math.abs(cursor.y-b.y)<=b.height/2)
      .sort((a,b)=>distance(cursor,a)-distance(cursor,b))[0]
    inspecting=hit?.id??null
    renderPanel()
  }
  const onUp=()=>{drag=null}
  const onContext=e=>{e.preventDefault();chosen=null;renderPanel();updateGhost()}
  const onWheel=e=>{e.preventDefault();stage.camera.zoom({x:e.clientX,y:e.clientY},e.deltaY);cursor=pointer(e);updateGhost()}
  const onKey=e=>{
    if(['SELECT','INPUT','TEXTAREA','BUTTON'].includes(e.target?.tagName))return
    if(e.code==='Escape'){chosen=null;updateGhost();renderPanel();e.preventDefault();return}
    if(/^Digit[1-5]$/.test(e.code)&&frame){choose(BUILD_KEYS[Number(e.code.slice(-1))-1]);e.preventDefault()}
    if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){keyPressed.add(e.code);e.preventDefault()}
  }
  const onKeyUp=e=>keyPressed.delete(e.code)
  const onBlur=()=>{keyPressed.clear();drag=null}
  const onResize=()=>stage.resize()
  const listeners=[
    [arena,'pointermove',onMove],[arena,'pointerdown',onDown],
    [window,'pointerup',onUp],[arena,'contextmenu',onContext],
    [arena,'wheel',onWheel,{passive:false}],[window,'keydown',onKey],
    [window,'keyup',onKeyUp],[window,'blur',onBlur],[window,'resize',onResize],
  ]
  for(const [target,type,handler,opts] of listeners)target.addEventListener(type,handler,opts)
  panel.addEventListener('click',e=>{
    const button=e.target.closest('button')
    if(!button)return
    if(button.dataset.action==='home'){
      const url=new URL(location.href);url.search='?menu=1';location.href=url.href;return
    }
    if(button.dataset.action==='reset') {
      chosen=null;inspecting=null;updateGhost();match?.reset();return
    }
    if(button.dataset.action==='focus'){
      stage.camera.reset();stage.camera.look(world({x:FIELD_WIDTH/2,y:FIELD_HEIGHT/2}));return
    }
    if(button.dataset.action==='guide-toggle'){
      guideHidden=!guideHidden
      panel.querySelector('.fd-guide-body').hidden=guideHidden
      button.textContent=guideHidden?'展开':'收起'
      button.setAttribute('aria-expanded',String(!guideHidden));return
    }
    if(!frame)return
    if(button.dataset.action==='guide-build'||button.dataset.action==='guide-place'){
      refreshGuide(true)
      if(!guide?.kind)return
      if(button.dataset.action==='guide-build'){
        if(guide.point){
          chosen=null;cursor=null
          const p=world(guide.point),bounds=stage.camera.bounds()
          if(p.x<bounds.x||p.x>bounds.x+bounds.w||p.y<bounds.y||p.y>bounds.y+bounds.h)stage.camera.look(p)
          match?.place(guide.kind,guide.point.x,guide.point.y);updateGhost()
        }
      }else{
        chosen=guide.kind;inspecting=null
        if(guide.point){cursor=guide.point;stage.camera.look(world(guide.point))}
        renderPanel();updateGhost()
      }
      return
    }
    if(button.dataset.build){choose(button.dataset.build);return}
    if(button.dataset.action==='pause')match?.pause(!paused)
    if(button.dataset.action==='facility'){
      const b=selectedBuilding(frame,inspecting)
      if(b)match?.setEnabled(b.id,!b.enabled)
    }
  })
  panel.querySelector('#fd-priority').addEventListener('change',e=>match?.setArrivalPriority(e.target.value))
  mapCanvas.addEventListener('click',e=>{
    const rect=mapCanvas.getBoundingClientRect()
    const p={x:(e.clientX-rect.left)/rect.width*FIELD_WIDTH,y:(e.clientY-rect.top)/rect.height*FIELD_HEIGHT}
    stage.camera.look(world(p))
  })
  stage.camera.setMap(map)
  stage.camera.look(world({x:FIELD_WIDTH/2,y:FIELD_HEIGHT/2}))
  stage.resize()
  function render(now) {
    if(disposed)return
    const dt=Math.max(0,Math.min(.05,(now-last)/1000));last=now
    const dx=(keyPressed.has('KeyD')||keyPressed.has('ArrowRight')?1:0)-(keyPressed.has('KeyA')||keyPressed.has('ArrowLeft')?1:0)
    const dy=(keyPressed.has('KeyS')||keyPressed.has('ArrowDown')?1:0)-(keyPressed.has('KeyW')||keyPressed.has('ArrowUp')?1:0)
    if(dx||dy)stage.camera.pan(dx*dt*650,dy*dt*650)
    if(frame) {
      syncVisuals(now)
      updateGhost()
      drawGuideMarker(now)
      drawMap()
      stage.draw({frame:emptyStageFrame(frame.tick,map),view:stage.camera.bounds(),selection:[],mode:'',cursor:null,
        speed:1,scenario:'training',modal:'',selectSeq:0},undefined,now,true,undefined,undefined)
    }
    raf=requestAnimationFrame(render)
  }
  const dispose=()=>{
    if(disposed)return
    disposed=true
    cancelAnimationFrame(raf)
    match?.dispose()
    for(const [target,type,handler,opts] of listeners)target.removeEventListener(type,handler,opts)
    for(const item of instances.values())releaseInstance(item)
    instances.clear()
    factory.dispose()
    markerRing?.geometry.dispose();markerRing?.material.dispose()
    root.removeFromParent()
    stage.dispose();tags.remove();panel.remove()
  }
  window.addEventListener('pagehide',dispose,{once:true})
  try {
    match=await createMatch({snapshot:accept,placement:result=>{
      if(result.ok){
        inspecting=result.id??null
        chosen=null;cursor=null;updateGhost()
        notify('建造已安排。')
      }else notify(result.reason??'位置无法建造。',true)
      renderPanel()
    },error:message=>{notify(message,true);loading.hidden=true}})
    raf=requestAnimationFrame(render)
  }catch(error){dispose();throw error}
}
