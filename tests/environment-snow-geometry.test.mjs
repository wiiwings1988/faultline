import test from 'node:test'
import assert from 'node:assert/strict'
import {snowGeometry} from '../src/presentation/stage/environment/coastal/geometry.mjs'
import {coastalToWorld,coastalWalkable} from '../src/domain/shared.ts'

// Inspect the actual rendered triangle coverage, independent of the mask's
// point-on-boundary convention. Water must never acquire a raised snow shelf.
const mesh=snowGeometry(8),positions=mesh.attributes.position,indices=mesh.index
function covered(p){
 for(let i=0;i<indices.count;i+=3){
  const a=indices.getX(i),b=indices.getX(i+1),c=indices.getX(i+2)
  const ax=positions.getX(a),az=positions.getZ(a),bx=positions.getX(b),bz=positions.getZ(b),cx=positions.getX(c),cz=positions.getZ(c)
  if(p.x<Math.min(ax,bx,cx)-1e-5||p.x>Math.max(ax,bx,cx)+1e-5||p.y<Math.min(az,bz,cz)-1e-5||p.y>Math.max(az,bz,cz)+1e-5)continue
  const sign=(x,z,u,v)=> (p.x-x)*(v-z)-(p.y-z)*(u-x)
  const s=[sign(ax,az,bx,bz),sign(bx,bz,cx,cz),sign(cx,cz,ax,az)]
  if(s.every(n=>n>=-1e-4)||s.every(n=>n<=1e-4))return true
 }
 return false
}
test('coastal snow does not bridge the zero-width lagoon/outlet water seam',()=>{
 for(const x of [485,500,515]){
  const p=coastalToWorld(x,625)
  assert.equal(coastalWalkable(p,.01),false,'navigation does not admit a body at this water seam')
  assert.equal(covered(p),false,'the snow mesh must not create a floating water-crossing strip')
 }
})
test('coastal snow still covers actual land and the two permanent crossing decks',()=>{
 for(const p of [coastalToWorld(170,575),coastalToWorld(500,450),coastalToWorld(500,680)])assert.equal(covered(p),true)
 for(const p of [coastalToWorld(500,550),coastalToWorld(500,760)])assert.equal(covered(p),false)
})
