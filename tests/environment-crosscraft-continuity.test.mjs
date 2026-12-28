import assert from 'node:assert/strict'
import {test} from 'node:test'
import {surveyWarcraft,warcraftVertices} from '../src/presentation/stage/environment/storm/warcraft-survey.mjs'
import {fordGeometry} from '../src/presentation/stage/environment/storm/warcraft-water.mjs'
import {addWarcraftCliffs} from '../src/presentation/stage/environment/storm/warcraft-cliff.mjs'
import {brushPixels} from '../src/presentation/stage/environment/warcraft-brush.mjs'

test('inland WC water feathers into its wet side while dry bridges and ramps keep every triangle clear',()=>{
  const width=132,height=12,count=width*height
  const walk=new Uint8Array(count),shallow=new Uint8Array(count),flooded=new Uint8Array(count).fill(1)
  for(let z=0;z<height;z++)for(let x=0;x<width;x++){
    const k=z*width+x
    if(x<3)walk[k]=shallow[k]=1
    if(x===63||x===68||x===70)walk[k]=1
  }
  const layout={width:width/4,height:height/4,walk,water:new Uint8Array(count)}
  const source={tileset:'G',shallow,flooded,depth:new Uint8Array((width/3+1)*(height/3+1)).fill(30)}
  const region={fieldAt:x=>({water:-36,ramp:Math.floor(x/16)===68}),heightAt:()=>4}
  const before=structuredClone(layout)
  const grid=surveyWarcraft(region,layout,source),vertices=warcraftVertices(region,grid)
  for(const x of [63,64,68,69])for(let z=0;z<=height;z++){
    const k=z*grid.stride+x
    assert.equal(vertices.dry[k],1)
    assert.equal(vertices.wash[k],0)
    assert.equal(vertices.bank[k],4)
  }
  assert.ok(vertices.wash[61]>0)
  assert.ok(vertices.wash[61]<vertices.wash[55])
  let triangles=0,wetCenter=false
  for(let X=0;X<width;X+=64){
    const geometry=fordGeometry(grid,vertices,X,0)
    assert.ok(geometry)
    const position=geometry.attributes.position,index=geometry.index.array
    const wash=geometry.attributes.wash
    for(let i=0;i<position.count;i++){
      if(position.getX(i)===69.5*16&&wash.getX(i)>0){
        assert.ok(Math.abs(position.getY(i)-4.54)<1e-5)
        wetCenter=true
      }
    }
    for(let i=0;i<index.length;i+=3){
      const x=(position.getX(index[i])+position.getX(index[i+1])+position.getX(index[i+2]))/3
      const z=(position.getZ(index[i])+position.getZ(index[i+1])+position.getZ(index[i+2]))/3
      const k=grid.index(x,z)
      assert.ok(!walk[k]||grid.wet[k])
      triangles++
    }
    geometry.dispose()
  }
  assert.ok(triangles>0)
  assert.equal(wetCenter,true)
  assert.deepEqual(layout,before)
})

test('one-cell inland streams keep a shared wet midpoint across the 64-cell geometry boundary',()=>{
  const width=132,height=12,count=width*height
  const walk=new Uint8Array(count).fill(1),shallow=new Uint8Array(count),flooded=new Uint8Array(count)
  for(let x=0;x<width;x++){
    const k=5*width+x
    shallow[k]=flooded[k]=1
  }
  const grid=surveyWarcraft({fieldAt:()=>({water:-36}),heightAt:()=>8},
    {width:width/4,height:height/4,walk,water:new Uint8Array(count)},
    {tileset:'G',shallow,flooded,depth:new Uint8Array((width/3+1)*(height/3+1)).fill(24)})
  const vertices=warcraftVertices({fieldAt:()=>({water:-36}),heightAt:()=>8},grid)
  function seam(x){
    const g=fordGeometry(grid,vertices,x,0)
    const {position,wash}=g.attributes
    const points=[]
    for(let i=0;i<position.count;i++)if(position.getX(i)===1024){
      points.push([position.getY(i),position.getZ(i),wash.getX(i)])
    }
    // Only the one wet row is subdivided. Four edge midpoints plus the
    // centre cannot exceed eight faces per local cell.
    assert.ok(g.index.count/3<=8*64)
    g.dispose()
    return points.sort((a,b)=>a[1]-b[1])
  }
  const left=seam(0),right=seam(64)
  assert.ok(left.some(p=>p[1]===5.5*16 && p[2]>0))
  assert.deepEqual(left,right)
})

test('narrow diagonal cliff strata fit their real footprint across sector boundaries',()=>{
  const width=72,height=72,count=width*height
  const walk=Uint8Array.from({length:count},(_,k)=>Number(Math.abs(k%width-Math.floor(k/width))>1))
  const region={
    heightAt:(x,z)=>48+Math.max(-48,Math.min(48,(z-x)*.9)),
    fieldAt:(x,z)=>({water:-36,walk:Math.abs(Math.floor(x/16)-Math.floor(z/16))>1,ramp:false,flooded:false}),
  }
  const grid=surveyWarcraft(region,{width:width/4,height:height/4,walk,water:new Uint8Array(count)})
  function faces(x,w){
    const result=[]
    const rocks={face(points,light,tint){
      for(const [X,Y,Z] of points){
        assert.equal(region.fieldAt(X,Z).walk,false)
        assert.ok(Y-region.heightAt(X,Z)<20)
      }
      result.push(JSON.stringify([points,light,tint]))
    }}
    addWarcraftCliffs(rocks,{x,z:0,width:w,height:width*16,region,warcraft:grid,budget:1},region.fieldAt)
    return result
  }
  const all=faces(0,width*16)
  assert.ok(all.length>0)
  assert.deepEqual([...faces(0,576),...faces(576,576)].sort(),all.sort())
})

test('native transition noise is fixed to the world and leaves the source brush and wall identities intact',()=>{
  const width=12,height=9,count=width*4*height*4
  const ids=Uint8Array.from({length:count},(_,i)=>i%(width*4)<24?2:7)
  const cliffs=Uint8Array.from({length:count},(_,i)=>i%5===0?255:0)
  const layout=()=>({width,height,native:{ids,cliffs}})
  const data=brushPixels(layout(),new Uint8Array(count))
  assert.deepEqual(data,brushPixels(layout(),new Uint8Array(count)))
  for(let i=0;i<count;i++){
    assert.equal(data[4*i],ids[i])
    assert.equal(data[4*i+3],cliffs[i])
  }
})
