// No. 07 • a folded wing, with the left web split into tongues of flame.
// The chart follows the casting in mm. Only the buried back is left open.
import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {castAt} from './shoulders.mjs'
import {group,mesh} from './geo.mjs'

// Distances in the same chart as the cast dome, in metres. Keep the
// flame separated from the ribs and centre the keel on the exposed cheek.
// The signed relief height (including its buried root) stays independent.
export const center = [.125, .041]
export function batRelief(shell,m){
 const relief=group(shell,'07 • Flamewing')
 const buckets=new Map([[m.oxidised,[]],[m.brass,[]],[m.gold,[]]])
 const pos=([x,y,z])=>castAt(center[0]+x*.001,center[1]+y*.001,z*.001)
 const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1])
 function triangle(mat,a,b,c){
  // Subdivide long chords, including their matching edge on the next face.
  const ab=distance(a,b),bc=distance(b,c),ca=distance(c,a)
  if(Math.max(ab,bc,ca)>79){
   if(bc>ab&&bc>ca)return triangle(mat,b,c,a)
   if(ca>ab)return triangle(mat,c,a,b)
   const p=a.map((n,i)=>(n+b[i])*.5)
   triangle(mat,a,p,c);triangle(mat,p,b,c);return
  }
  buckets.get(mat).push(...pos(a),...pos(b),...pos(c))
 }
 function inlay(rows,face=m.brass,edge=m.gold){
  const pts=rows.map(([x,y])=>new T.Vector2(x,y))
  if(T.ShapeUtils.isClockWise(pts)){pts.reverse();rows.reverse()}
  const next=i=>(i+1)%rows.length
  const normals=pts.map((pt,i)=>{
   const {x,y}=pts[next(i)].clone().sub(pt).normalize()
   return new T.Vector2(y,-x)
  })
  // Miter the edge of the raised face. Short tips get a blunter cut to
  // avoid a projecting needle where the leading and trailing edges meet.
  const lip=rows.map(([x,y,h],i)=>{
   const bisect=normals[i].clone().add(normals[(i+rows.length-1)%rows.length]).normalize()
   bisect.multiplyScalar(Math.min(11,4.8/Math.max(.1,bisect.dot(normals[i]))))
   return [x+bisect.x,y+bisect.y,h-7]
  })
  const root=lip.map(([x,y])=>[x,y,-5])
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(pts,[]))triangle(face,rows[a],rows[b],rows[c])
  for(let i=0;i<rows.length;i++){
   const j=next(i)
   for(const [mat,lo,hi] of [[m.oxidised,root,lip],[edge,lip,rows]]){
    triangle(mat,lo[i],lo[j],hi[j]);triangle(mat,hi[j],hi[i],lo[i])
   }
  }
 }
 // The central keel and broad right remex share a single outline. Two
 // scooped bites and a recurved wingtip are cut through to the bare iron.
 inlay([
  [0,-136,23],[25,-80,32],[56,-49,32],[84,-42,25],[112,-53,19],
  [110,-8,26],[123,20,29],[149,31,27],[183,11,19],
  [182,57,25],[198,78,26],[225,84,24],[250,67,18],
  [251,106,21],[270,132,21],[313,164,18],
  [222,147,29],[141,118,34],[71,84,36],[0,35,42],
  [-38,52,36],[-85,85,31],[-79,55,32],[-39,-5,34],
  [-90,26,32],[-113,56,30],[-126,110,28],[-166,168,19],
  [-158,116,27],[-177,62,24],[-175,35,26],[-148,-4,26],
  [-141,33,27],[-124,-11,23],[-95,-41,19],
  [-68,-34,30],[-33,-63,31]
 ])
 inlay([
  [-181,-26,21],[-226,0,25],[-251,37,27],[-256,85,27],[-274,130,24],[-305,165,19],
  [-248,142,25],[-216,116,27],[-206,90,28],[-215,34,25]
 ],m.oxidised,m.brass)
 inlay([
  [-187,105,22],[-215,149,23],[-246,173,18],[-204,163,25],[-184,141,23]
 ],m.brass,m.gold)
 for(const [material,array] of buckets){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(array,3))
  const casting=mergeVertices(g,.00001)
  casting.computeVertexNormals()
  mesh(relief,casting,material,'Flamewing • '+material.name)
 }
}
