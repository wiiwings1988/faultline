import test from 'node:test'
import assert from 'node:assert/strict'
import {friendlyGhost,ghostCoverage,ghostMarkers,ghostPreview} from '../src/presentation/hud/ghost-radar.ts'
import {GHOST} from '../src/units/ghost.ts'

function recorder(){
  const arcs=[],points=[],dashes=[]
  return {
    arcs,points,dashes,
    save(){},restore(){},beginPath(){},closePath(){},fill(){},stroke(){},lineTo(){},fillRect(){},
    arc(...a){arcs.push(a)},
    moveTo(...a){points.push(a)},
    setLineDash(dash){dashes.push(dash)}
  }
}
const unit={kind:'sc2_ghost',team:0,hp:100,ghostKit:true,x:300,y:600}
const post={...unit,ghost:{phase:'prone',direction:Math.PI/2,aim:1.2}}

test('the minimap only highlights live friendly ghosts, including unselected ones',()=>{
  const c=recorder()
  // filter's second callback argument is the array index, not the viewer's team.
  const ghosts=[unit,{...post,team:1},{...unit,hp:0},{...unit,kind:'sc2_marine'}].filter(e=>friendlyGhost(e,0))
  ghostMarkers(c,ghosts,null,10)
  assert.equal(c.points.length,1)
  assert.equal(c.points[0][0],unit.x)
})

test('a nonzero viewer sees only its own live markers and deployment preview',()=>{
  const c=recorder()
  const mine={...unit,team:3,x:468}
  const selection=[unit,mine,{...mine,x:610,hp:0},{...mine,x:790,started:false}]
  ghostMarkers(c,selection.filter(e=>friendlyGhost(e,3)),null,10)
  assert.deepEqual(c.points.map(point=>point[0]),[mine.x])
  ghostPreview(c,selection,{x:mine.x,y:800},10,3)
  assert.deepEqual(c.arcs.map(a=>a[0]),[mine.x,mine.x])
  assert.equal(c.arcs[0][3],Math.PI/2-GHOST.halfAngle)
})

test('an active sector uses the fixed heading, full range and unfilled inner arc',()=>{
  const c=recorder()
  ghostCoverage(c,[post,unit,{...post,ghost:{...post.ghost,phase:'pack'}}],10)
  const lo=post.ghost.direction-GHOST.halfAngle,hi=post.ghost.direction+GHOST.halfAngle
  assert.deepEqual(c.arcs,[
    [unit.x,unit.y,GHOST.range,lo,hi],
    [unit.x,unit.y,GHOST.minRange,hi,lo,true]
  ])
  assert.deepEqual(c.dashes.at(-1),[])
})

test('the deployment preview uses a common bearing and excludes existing posts',()=>{
  const c=recorder()
  ghostPreview(c,[unit,{...unit,x:500},post,{...unit,team:1}],{x:400,y:800},10)
  assert.deepEqual(c.arcs.map(a=>a[0]),[300,300,500,500])
  assert.equal(c.arcs[0][3],Math.PI/2-GHOST.halfAngle)
  assert.equal(c.arcs[2][3],c.arcs[0][3])
  assert.ok(c.dashes.at(-1).length)
  const deploying=recorder()
  ghostCoverage(deploying,[{...post,ghost:{...post.ghost,phase:'deploy'}}],10)
  assert.ok(deploying.dashes.at(-1).length)
})
