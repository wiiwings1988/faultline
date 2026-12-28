import assert from 'node:assert/strict'
import {test} from 'node:test'
import {BufferGeometry,DataTexture,Float32BufferAttribute,Group,Mesh,Raycaster,Vector3} from 'three'
import {texture,uniform} from 'three/tsl'
import {mountWarcraftStairs} from '../src/presentation/stage/environment/warcraft-stairs.mjs'
import {cliffChart,depthTint,projectedDepth,waterProfile} from '../src/presentation/stage/environment/storm/warcraft-depth.mjs'
import {warcraftVertices,surveyWarcraft} from '../src/presentation/stage/environment/storm/warcraft-survey.mjs'
import {fordGeometry,fordMaterial} from '../src/presentation/stage/environment/storm/warcraft-water.mjs'
import {addWarcraftCliffs} from '../src/presentation/stage/environment/storm/warcraft-cliff.mjs'

const bytes=(key,depth)=>depthTint(key,depth).map(n=>Math.round(n*255))

test('the four source water tables respect 10, 64 and 72 and clamp extreme depths',()=>{
  assert.deepEqual(bytes('I',10),[255,255,255,10])
  assert.deepEqual(bytes('I',64),[240,240,240,219])
  assert.deepEqual(bytes('I',72),[150,180,220,180])
  assert.deepEqual(bytes('B',64),[200,117,200,255])
  assert.deepEqual(bytes('Z',64),[117,117,200,219])
  assert.deepEqual(bytes('Z',72),[96,96,192,250])
  assert.deepEqual(bytes('G',10),[100,200,150,10])
  assert.deepEqual(bytes('G',68),[175,253,220,235])
  for(const key of 'IBZG'){
    assert.deepEqual(bytes(key,0),bytes(key,10))
    assert.deepEqual(bytes(key,255),bytes(key,72))
    assert.ok(bytes(key,37)[3]>bytes(key,10)[3])
  }
})

test('W3E water depth and cliff lookups keep the lower-left origin including the final corner',()=>{
  const grid={width:6,height:3,tileset:'I',sourceDepth:Uint8Array.of(10,28,60,40,100,166),cliffs:Uint8Array.of(0,1,15,1,0,15)}
  assert.equal(projectedDepth(grid,0,0),40)
  assert.equal(projectedDepth(grid,6,0),166)
  assert.equal(projectedDepth(grid,0,3),10)
  assert.equal(projectedDepth(grid,6,3),60)
  assert.equal(projectedDepth(grid,1.5,1.5),44.5)
  assert.equal(cliffChart(grid,0,0),0)
  assert.equal(cliffChart(grid,0,48),1)
  assert.equal(cliffChart(grid,96,0),1)
  assert.equal(cliffChart({...grid,tileset:'B'},0,0),1)
  assert.equal(cliffChart({...grid,tileset:'B'},0,48),0)
})

function fixture(tileset) {
  const width=132,height=12,count=width*height
  const walk=new Uint8Array(count),shallow=new Uint8Array(count),flooded=new Uint8Array(count).fill(1)
  for(let i=0;i<count;i++){
    if(i%width>=58 && i%width<=68)walk[i]=shallow[i]=1
    if(i%width===71)walk[i]=1
  }
  const region={
    fieldAt:(x,z)=>({water:-36,ramp:x<970&&x>944}),
    heightAt:(x,z)=>x>900&&x<1180?4:-36,
  }
  const depth=Uint8Array.from({length:(width/3+1)*(height/3+1)},(_,k)=>Math.floor(8+Math.abs(k%(width/3+1)-21)*6))
  const scenery={tileset,shallow,flooded,depth}
  const layout={width:width/4,height:height/4,walk,water:new Uint8Array(count)}
  const grid=surveyWarcraft(region,layout,scenery)
  return {width,height,region,layout,grid,scenery}
}

test('native masks retain a dry bridge and ramp; every visible water chart matches across chunk boundaries',()=>{
  for(const code of 'IBZG') {
    const {grid,region,layout,scenery}=fixture(code)
    const before=structuredClone(layout)
    assert.equal(grid.sample(60*16+8,26),0)
    assert.equal(grid.sample(71*16+8,26),0)
    assert.equal(grid.sample(64*16+8,26),1)
    assert.equal(grid.sample(74*16+8,26),2)
    const vertices=warcraftVertices(region,grid)
    const seam=x=>{
      const g=fordGeometry(grid,vertices,x,0)
      const {position,wash,waterTint}=g.attributes
      const list=[]
      for(let i=0;i<position.count;i++){
        if(position.getX(i)!==1024)continue
        list.push([position.getZ(i),position.getY(i),...wash.array.slice(i*4,i*4+4),...waterTint.array.slice(i*4,i*4+4)])
      }
      g.dispose()
      return list.sort((a,b)=>a[0]-b[0])
    }
    assert.ok(seam(0).length>0)
    assert.deepEqual(seam(0),seam(64))
    assert.deepEqual(layout,before)
    const unavailable=surveyWarcraft(region,layout,{...scenery,depth:undefined})
    assert.equal(waterProfile(unavailable),undefined)
    const tex=new DataTexture(new Uint8Array(16),2,2)
    const mat=fordMaterial({terrainTime:uniform(0),terrainWet:uniform(.7),stormPrevailing:uniform(new Vector3(1,0,.62)),noiseMap:texture(tex)},waterProfile(grid))
    assert.ok(mat.colorNode.isNode && mat.normalNode.isNode && mat.depthWrite)
    mat.dispose();tex.dispose()
  }
})

test('a continuous dry cliff produces identical strata when a sector boundary divides its sample cells',()=>{
  const {grid}=fixture('G')
  const wet=new Uint8Array(grid.wet.length),walk=new Uint8Array(grid.walk.length)
  const region={heightAt:(x,z)=>z*.55,fieldAt:(x,z)=>({walk:false,ramp:false,flooded:false})}
  const survey={...grid,wet,walk,ramps:walk,sample:()=>0}
  const slabs=(x,width)=>{
    const keys=[]
    addWarcraftCliffs({face(points,tone){keys.push(JSON.stringify([points,tone]))}},
      {x,z:0,width,height:176,warcraft:survey,region,budget:1},region.fieldAt)
    return keys
  }
  const total=slabs(0,2048).sort()
  assert.ok(total.length>0)
  assert.deepEqual([...slabs(0,1024),...slabs(1024,1024)].sort(),total)
})

test('all four pre-oriented Naga stair meshes follow the walking profile and retain parapets and UVs',()=>{
  for(const [id,dx,dz] of [[0,1,0],[1,0,1],[2,-1,0],[3,0,-1]]){
    // Local coordinates from the original six-tread grade. Two broad
    // triangles must still follow a curved bank across the full stair width.
    const triangle=(coords,indices)=>{
      const g=new BufferGeometry()
      g.setAttribute('position',new Float32BufferAttribute(coords.flatMap(([u,v,y])=>[u*dx-v*dz,y,u*dz+v*dx]),3))
      g.setAttribute('uv',new Float32BufferAttribute(coords.flatMap(([u,v])=>[(u+56)/124,(v+110.49)/220.98]),2))
      g.setIndex(indices)
      return new Mesh(g)
    }
    const deck=triangle([[-56,-90,48.3],[-56,90,48.3],[68,-90,4.6],[68,90,4.6],
      [0,120,55],[5,120,28],[0,120,28]],[0,1,2,1,3,2,4,5,6])
    const overlay=triangle(Array.from({length:23},(_,i)=>[i*5,i%2?110.49:-110.49,48-i*2]),
      Array.from({length:51},(_,i)=>i%23))
    const model=new Group()
    model.add(overlay,deck)
    const original=deck.geometry.attributes.position.array.slice()
    const p=Object.freeze({x:500,y:400,angle:id===3?Math.PI/2:0,scaleX:1.17,scaleY:.87,scaleZ:1.2,anchor:60})
    const at=(run,side)=>{
      const x=(run*dx-side*dz)*p.scaleX,z=(run*dz+side*dx)*p.scaleY
      return [p.x+Math.cos(p.angle)*x+Math.sin(p.angle)*z,p.y+Math.cos(p.angle)*z-Math.sin(p.angle)*x]
    }
    const region={heightAt:(x,z)=>60+(x-500)*.14+(z-400)*.17+6*Math.cos((x+z)*.035)}
    const group={label:'ZTr'+id+'_0',model,items:[p]}
    const resources=new Set(),root=new Group()
    assert.equal(mountWarcraftStairs(root,{...group,label:'ZPsh_0'},region,resources),false)
    assert.equal(mountWarcraftStairs(root,group,region,resources),true)
    assert.equal(root.children.length,1)
    const mesh=root.children[0],g=mesh.geometry
    assert.equal(resources.size,1)
    assert.ok(resources.has(g))
    assert.notEqual(g,deck.geometry)
    assert.equal(mesh.material,deck.material)
    assert.deepEqual(deck.geometry.attributes.position.array,original)
    for(const run of [-51,-21,8,48,62])for(const side of [-78,-15,29,80]){
      const [x,z]=at(run,side)
      const ray=new Raycaster(new Vector3(x,180,z),new Vector3(0,-1,0))
      const [hit]=ray.intersectObject(mesh)
      const offset=hit.point.y-region.heightAt(x,z)
      assert.ok(offset>.1 && offset<3.4)
      assert.ok(Math.abs(hit.uv.x-(run+56)/124)<1e-5)
      assert.ok(Math.abs(hit.uv.y-(side+110.49)/220.98)<1e-5)
    }
    const pillar=g.attributes.position
    assert.ok(pillar.getY(4)-pillar.getY(6)>30)
    for(const geometry of [g,deck.geometry,overlay.geometry])geometry.dispose()
    deck.material.dispose()
    overlay.material.dispose()
  }
})

test('island headlands round blocked natural banks without moving a waterfall, masonry, water, or walkable corner',()=>{
  const w=60,h=48,n=w*h
  const walk=new Uint8Array(n),shallow=new Uint8Array(n),flooded=new Uint8Array(n)
  for(let i=0;i<n;i++){
    const x=i%w
    if(x<=21 || x>=26)walk[i]=1
    if(x>=25)flooded[i]=1
    if(x>=26)shallow[i]=1
  }
  const region={fieldAt:()=>({water:-36}),heightAt:(x,z)=>Math.max(2,Math.min(97,97-(x/16-23)*32))}
  const layout={width:w/4,height:h/4,walk,water:new Uint8Array(n)}
  const cliffWidth=w/3+1
  const cliffs=new Uint8Array(cliffWidth*(h/3+1)).fill(15)
  cliffs.fill(1,0,cliffWidth*4)
  const falls={kindId:'LWw0',x:400,y:192}
  const scenery={tileset:'Z',shallow,flooded,depth:new Uint8Array(cliffs.length).fill(30),cliffs,props:[falls]}
  const grid=surveyWarcraft(region,layout,scenery)
  const plain=warcraftVertices(region,{...grid,tileset:'B'})
  const island=warcraftVertices(region,grid)
  assert.deepEqual(island.surface,plain.surface)
  assert.deepEqual(island.y,plain.y)
  assert.deepEqual(island.coverage,plain.coverage)
  const varied=new Set()
  for(let k=0;k<island.bank.length;k++){
    const x=k%(w+1),z=Math.floor(k/(w+1))
    if(x===25&&z>=22&&z<35)varied.add(Math.round(island.bank[k]))
    if(island.bank[k]===plain.bank[k])continue
    assert.equal(island.pinned[k],0)
    assert.ok(Math.hypot(x*16-falls.x,z*16-falls.y)>=126)
    assert.equal(cliffs[Math.round(x/3)+Math.round((h-z)/3)*cliffWidth],15)
    assert.ok(island.bank[k]<plain.bank[k])
    assert.ok(island.y[k]-island.bank[k]<=55.001)
  }
  assert.ok(varied.size>=4)
})
