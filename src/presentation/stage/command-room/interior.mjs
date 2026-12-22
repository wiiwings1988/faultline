import * as T from 'three'
import {createGantry} from './gantry.mjs'
import {createIncubator} from './incubator.mjs'
import {createSanctum} from './sanctum.mjs'

const {smoothstep}=T.MathUtils

// A real back wall behind the near machinery. Its UV origin follows the
// room's vanishing point, independently of where the UI crops the camera.
function farWall(root,tex,race){
  const group=new T.Group()
  group.position.set(0,9,-33)
  root.add(group)
  const height=64,width=height*tex.image.width/tex.image.height
  const pts=(u,v)=>new T.Vector2((u-.5)*width,(.5-v)*height)
  const polygon=coords=>coords.map(([x,y])=>pts(x,y))
  const shell=new T.Shape(polygon([[-.72,-.3],[1.72,-.3],[1.72,1.3],[-.72,1.3]]))
  // Use the exact lip of the blast door as a through-opening. The two
  // panels slide behind the bulkhead, showing the original flight deck.
  const cut=[[.362,.337],[.459,.337],[.500,.337],[.640,.337],[.672,.388],[.672,.70],[.629,.77],[.5,.77],[.369,.77],[.329,.704],[.329,.388]]
  if(race==='terran')shell.holes.push(new T.Path(polygon(cut)))
  tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping
  tex.needsUpdate=true
  const mat=new T.MeshBasicMaterial({map:tex,side:T.DoubleSide,color:0xd6d9dd,fog:false})
  function plate(path,z){
    const g=new T.ShapeGeometry(path),uv=g.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setXY(i,.5+uv.getX(i)/width,.5+uv.getY(i)/height)
    const mesh=new T.Mesh(g,mat)
    mesh.position.z=z;group.add(mesh)
    return mesh
  }
  plate(shell,0)
  if(race!=='terran')return ()=>{}
  const left=plate(new T.Shape(polygon([[-.01,.32],[.501,.32],[.501,.79],[-.01,.79]])),-.13)
  const right=plate(new T.Shape(polygon([[.499,.32],[1.01,.32],[1.01,.79],[.499,.79]])),-.15)
  const reveal=new T.PointLight(0xffb360,0,65,1.45)
  reveal.position.set(0,12,-23);root.add(reveal)
  return (t,activity)=>{
    const u=t%32
    const action=Math.max(
      smoothstep(u,1.55,3.68)*(1-smoothstep(u,5.68,7.95)),
      smoothstep(u,16.35,18.3)*(1-smoothstep(u,20.8,23.1)),
      activity)
    left.position.x=-width*.178*action
    right.position.x=width*.178*action
    reveal.intensity=action*284
  }
}

export function furnish(root,race,tex){
  const wall=farWall(root,tex,race)
  const fixtures=({terran:createGantry,zerg:createIncubator,protoss:createSanctum})[race](root)
  return (t,p,activity)=>{
    wall(t,activity)
    fixtures(t,p,activity)
  }
}
