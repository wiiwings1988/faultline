import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as T from 'three'
import {texture,uniform} from 'three/tsl'
import {FieldSurvey} from '../src/domain/field-survey.ts'
import {surveyWarcraft,warcraftVertices} from '../src/presentation/stage/environment/storm/warcraft-survey.mjs'
import {fordGeometry,originalWarcraft} from '../src/presentation/stage/environment/storm/warcraft-water.mjs'
import {addRocks} from '../src/presentation/stage/environment/storm/props-rocks.mjs'

const w=128,h=128,stride=w+1
const sample=(x,z)=>x+z*w
function scene() {
  const walk=new Uint8Array(w*h).fill(1)
  const water=new Uint8Array(w*h),ramps=new Uint8Array(w*h),elevation=new Uint8Array(w*h)
  const shallow=new Uint8Array(w*h),flooded=new Uint8Array(w*h)
  const heights=new Float32Array(stride*(h+1))
  for(let z=0;z<h;z++)for(let x=0;x<w;x++){
    const k=sample(x,z)
    if(x>=22 && x<=47){
      walk[k]=0
      if(z>=57 && z<=68)ramps[k]=walk[k]=1
    }
    if(z>=25 && z<50 && x>51){
      flooded[k]=1
      if(z>=29 && z<46){walk[k]=0;water[k]=1}
      else shallow[k]=1
    }
  }
  for(let z=0;z<=h;z++)for(let x=0;x<=w;x++){
    const slope=Math.min(1,Math.max(0,(x-31)/7))
    heights[z*stride+x]=x>=53 && z>=30 && z<46 ? -48 : 88*(1-slope)
  }
  const survey=new FieldSurvey({columns:w,rows:h,walk,ramps,water,elevation,heights})
  const region={heightAt:survey.heightAt.bind(survey),fieldAt:survey.fieldAt.bind(survey)}
  const layout={width:w/4,height:h/4,water,walk,warcraft:true}
  return {region,layout,scenery:{shallow,flooded},ramps,heights}
}

test('WPM fords add a surface only when observed in the source; a bridge and a ramp remain dry',()=>{
  const {region,layout,scenery}=scene()
  const unknown=surveyWarcraft(region,layout)
  assert.equal(unknown.sample(65*16,26*16),0)
  scenery.shallow[sample(36,62)]=1
  scenery.flooded[sample(36,62)]=1
  scenery.flooded[sample(81,66)]=1
  const grid=surveyWarcraft(region,layout,scenery),verts=warcraftVertices(region,grid)
  assert.equal(grid.sample(65*16,26*16),1)
  assert.equal(grid.sample(65*16,38*16),2)
  assert.equal(grid.sample(36*16,62*16),0)
  assert.equal(grid.sample(81*16,66*16),0)
  for(const [x,z] of [[36,62],[37,62],[36,63],[37,63]]){
    const k=z*stride+x
    assert.equal(verts.ramp[k],1)
    assert.equal(verts.coverage[k],0)
  }
  assert.equal(verts.y[38*stride+65],verts.sea)
})

test('all four corners of each traversable cell retain the survey height; wet seams share exact coordinates and weights',()=>{
  const {region,layout,scenery,heights}=scene()
  const grid=surveyWarcraft(region,layout,scenery),verts=warcraftVertices(region,grid)
  for(let z=0;z<h;z++)for(let x=0;x<w;x++){
    if(!layout.walk[sample(x,z)])continue
    for(const k of [x+z*stride,x+1+z*stride,x+(z+1)*stride,x+1+(z+1)*stride]){
      assert.equal(verts.y[k],heights[k])
    }
  }
  const seam=(x,z)=>{
    const g=fordGeometry(grid,verts,x,z)
    const p=g.attributes.position,m=g.attributes.wash,edge=[]
    for(let i=0;i<p.count;i++)if(p.getX(i)===1024)edge.push([p.getZ(i),p.getY(i),m.getX(i),m.getY(i),m.getZ(i)])
    g.dispose()
    return edge.sort((a,b)=>a[0]-b[0])
  }
  const left=seam(0,0),right=seam(64,0)
  assert.ok(left.length>5)
  assert.deepEqual(left,right)
})

test('fracture beds respect the complete ramp and only occur on confirmed blocked slopes',()=>{
  const {region,layout,scenery}=scene()
  const grid=surveyWarcraft(region,layout,scenery)
  const rock=(r,slot)=>{
    const root=new T.Group(),mat=new T.MeshBasicMaterial()
    const tile={x:0,z:slot*1024,width:1024,height:1024,seed:137,budget:1,region:r,warcraft:grid,cliffSite:r.fieldAt}
    const result=addRocks(root,mat,tile,()=>null)
    for(const child of root.children){
      const pos=child.geometry.attributes.position
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i), z=pos.getZ(i)
        const p=r.fieldAt(x,z)
        assert.ok(!p.walk && !p.ramp && !p.flooded && !grid.sample(x,z))
        assert.ok(pos.getY(i)-p.bed<20)
      }
      child.geometry.dispose()
    }
    mat.dispose()
    return result.outcrops
  }
  assert.ok(rock(region,0)>0)
  assert.ok(rock(region,1)>0)
  assert.equal(rock({...region,heightAt:()=>20},0),0)
})

test('reapplying and leaving the original style restores the exact field and releases every added geometry',()=>{
  const {region,layout,scenery}=scene()
  const bytes=new Uint8Array(stride*(h+1)*4).fill(28)
  const field=new T.DataTexture(bytes,stride,h+1)
  const ground={root:new T.Group(),uniforms:{
    terrainTime:uniform(0),terrainWet:uniform(.7),stormPrevailing:uniform(new T.Vector3(1,0,.7)),
    noiseMap:texture(new T.Texture()),stormField:texture(field),
  }}
  const relief=originalWarcraft(layout,region,scenery)
  for(let n=0;n<2;n++){
    relief.apply(ground)
    relief.apply(ground)
    assert.equal(ground.root.children.length,1)
    assert.equal(field.image.data[(62*stride+30)*4+3],115)
    assert.equal(relief.heightAt(711,345),region.heightAt(711,345))
    const group=ground.root.children[0],count=group.children.length
    let removed=0,materials=0
    assert.ok(count>=2)
    for(const mesh of group.children)mesh.geometry.addEventListener('dispose',()=>removed++)
    group.children[0].material.addEventListener('dispose',()=>materials++)
    relief.restore()
    assert.equal(ground.root.children.length,0)
    assert.equal(removed,count)
    assert.equal(materials,1)
    assert.equal(field.image.data,bytes)
    assert.equal(ground.warcraftSurvey,undefined)
  }
  field.dispose()
  ground.uniforms.noiseMap.value.dispose()
})

test('floating props can sample before applying the theme, on both triangles, with no step across a connected water body',()=>{
  const {region,layout,scenery}=scene()
  const relief=originalWarcraft(layout,region,scenery)
  assert.equal(relief.heightAt(65*16,38*16),-36)
  const surface=relief.waterHeightAt(65*16,26*16)
  assert.ok(Math.abs(surface-.54)<1e-5)
  for(let j=26;j<=48;j++)for(const offset of [.2,.8]){
    const x=(65+offset)*16,z=(j+offset)*16
    assert.ok(Math.abs(relief.waterHeightAt(x,z)-surface)<1e-5)
  }
  const dryX=34*16,dryZ=62*16
  assert.equal(relief.waterHeightAt(dryX,dryZ),region.heightAt(dryX,dryZ))
  assert.equal(relief.heightAt(65*16,38*16),-36)
})

test('the ramp light normal rolls into its landing without changing geometry or the weather chart after restoration',()=>{
  const {region,layout,scenery}=scene()
  const data=new Uint8Array(stride*(h+1)*4)
  const mask=new T.DataTexture(data,stride,h+1)
  const field=new T.DataTexture(data.slice(),stride,h+1)
  const ground={root:new T.Group(),shoreMask:mask,uniforms:{
    terrainTime:uniform(0),terrainWet:uniform(.7),stormPrevailing:uniform(new T.Vector3(1,0,.7)),
    noiseMap:texture(new T.Texture()),stormField:texture(field),
  }}
  const terrace=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial())
  terrace.name='storm.terrace'
  const position=new T.Float32BufferAttribute([31*16,88,60*16, 20*16,88,20*16],3)
  const normal=new T.Float32BufferAttribute([0,1,0,0,1,0],3)
  terrace.geometry.setAttribute('position',position)
  terrace.geometry.setAttribute('normal',normal)
  ground.root.add(terrace)
  const original=position.array.slice()
  const relief=originalWarcraft(layout,region,scenery)
  relief.apply(ground)
  assert.ok(normal.getX(0)>.1)
  assert.equal(normal.getX(1),0)
  assert.deepEqual(position.array,original)
  const k=38*stride+65
  assert.equal(mask.image.data[4*k],255)
  assert.ok(Math.abs(mask.image.data[4*k+2]*320/255-64-relief.waterHeightAt(65*16,38*16))<.64)
  relief.restore()
  assert.deepEqual(position.array,original)
  assert.deepEqual(Array.from(normal.array),[0,1,0,0,1,0])
  assert.equal(mask.image.data,data)
  terrace.material.dispose();terrace.geometry.dispose()
  ground.uniforms.noiseMap.value.dispose();field.dispose();mask.dispose()
})

test('a raised non-traversable shoreline can be beveled without moving a dry landing or changing source heights',()=>{
  const {region,layout,scenery}=scene()
  const bank={...region,heightAt(x,z){
    return x===65*16 && (z===29*16 || z===30*16)?18:region.heightAt(x,z)
  }}
  const grid=surveyWarcraft(bank,layout,scenery)
  const vertices=warcraftVertices(bank,grid)
  const land=29*stride+65,blocked=30*stride+65
  assert.equal(vertices.pinned[land],1)
  assert.equal(vertices.bank[land],18)
  assert.equal(vertices.pinned[blocked],0)
  assert.ok(vertices.bank[blocked]<18)
  assert.equal(bank.heightAt(65*16,30*16),18)
  const decor=originalWarcraft(layout,bank,scenery)
  assert.equal(decor.heightAt(65*16,30*16),vertices.bank[blocked])
  assert.equal(decor.heightAt(65*16,29*16),18)
  assert.ok(decor.waterHeightAt(65*16,30*16)>=decor.heightAt(65*16,30*16))
  for(let i=0;i<vertices.y.length;i++){
    if(vertices.pinned[i])assert.equal(vertices.bank[i],vertices.y[i])
    assert.ok(vertices.y[i]-vertices.bank[i]<=24.001)
  }
})
