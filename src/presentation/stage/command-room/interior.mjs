import * as T from 'three'
import {createGantry} from './gantry.mjs'
import {createIncubator} from './incubator.mjs'
import {createSanctum} from './sanctum.mjs'

// The Terran painting already includes the closed bulkhead. Use the same
// continuous back wall in all rooms, with mirrored overscan for wide views.
function farWall(root,tex){
  const height=64,width=height*tex.image.width/tex.image.height
  const geometry=new T.PlaneGeometry(width*2.44,height*1.6)
  const {position,uv}=geometry.attributes
  for(let i=0;i<uv.count;i++)uv.setXY(i,.5+position.getX(i)/width,.5-position.getY(i)/height)
  tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping
  tex.needsUpdate=true
  const mat=new T.MeshBasicMaterial({map:tex,side:T.DoubleSide,color:0xd6d9dd,fog:false})
  const wall=new T.Mesh(geometry,mat)
  wall.position.set(0,9,-33)
  root.add(wall)
}

export function furnish(root,race,tex){
  farWall(root,tex)
  return ({terran:createGantry,zerg:createIncubator,protoss:createSanctum})[race](root)
}
