import * as T from 'three'
import {buildFacade} from '../night-shift/facade.mjs'
import {buildServiceBay} from '../night-shift/service-bay.mjs'
import {buildRoof} from '../night-shift/roof.mjs'
import {buildExhaust} from '../night-shift/exhaust.mjs'
import {foundryFinish} from '../night-shift/foundry-finish.mjs'
import {finishTerrainPiece} from '../terrain-lab.mjs'
import {asUniformNode} from '../tsl-material.mjs'
import {buildLookout} from './lookout.mjs'
import {buildFooting,footingShader} from './footing.mjs'
import {buildIntake} from './intake.mjs'
import {riverContact} from './river-contact.mjs'
import {buildRoadLamp} from './road-lamp.mjs'

// Fixed public location on the south-west bank, never derived from unit
// positions or exploration. Only attach to the existing full-size landmark.
export function mountStormFoundry(layer,region,surface,wind,terrain,lights){
  const host=layer.children.find(node=>node.name==='theme.foundry' &&
    node.userData.seat && node.position.x===2840 && node.position.z===7576)
  if(!host)return null
  const mount=new T.Group()
  mount.name='storm.riverside-foundry'
  mount.position.copy(host.getObjectByName('Foundry').position)
  host.add(mount)
  mount.updateWorldMatrix(true,false)
  const {x,y,z}=host.position
  const focus={x:x-35*host.scale.x,y:z-(y+21*host.scale.y)/Math.tan(.7),depth:450}
  const storm=asUniformNode(surface.industrialRain??surface.terrainWet)
  const surfaceFinish=foundryFinish(host,surface,null,{standalone:true})
  const facade=buildFacade({suspended:false})
  const ground=footingShader(mount,storm,facade.lamps,facade.windows)
  const roof=buildRoof()
  const service=buildServiceBay(surface)
  const lookout=buildLookout()
  const parts=[facade,roof,lookout,service]
  const panes=[]
  const attach=part=>{
    finishTerrainPiece(part.root,surface)
    part.root.traverse(n=>{
      if(!n.material?.isMeshBasicNodeMaterial)return
      n.castShadow=false
      panes.push(n.material)
    })
    mount.add(part.root)
  }
  for(const part of parts)attach(part)
  const vapor=buildExhaust(mount,surface,wind,{standalone:true})
  mount.add(vapor.root)
  // Two short-range practicals total. The bulbs, sills and wet glints also
  // render on the reduced lighting tier without either real-time light.
  const lens=facade.lamps[1]
  const lamp=lights.door
  lamp.color.set(lens.color)
  lamp.distance=host.scale.x*53
  lamp.position.set(lens.x+1,lens.y-1.4,lens.z+1).applyMatrix4(mount.matrixWorld)
  let enabled=true,footing,intake,contact,post
  surfaceFinish.show(true)
  return {
    focus,ground,
    get enabled(){return enabled},
    get riverMaterial(){return contact?.material},
    configure(value){
      enabled=!!value
      ground.enabled.value=enabled?1:0
      mount.visible=enabled
      if(post)post.root.visible=enabled
      surfaceFinish.show(enabled)
      contact?.show(enabled)
    },
    leave(){contact?.show(false)},
    // The caller can supply the pending fitted lattice before the terrain
    // handover. All of these meshes then take part in material prewarming.
    prepareSeat(relief){
      if(footing)return
      const count=panes.length
      try{
        footing=buildFooting(mount,region,relief)
        attach(footing)
        post=buildRoadLamp(region,relief,storm,lights.road)
        if(post){
          finishTerrainPiece(post.root,surface)
          post.root.traverse(n=>{if(n.material?.isMeshBasicNodeMaterial)n.castShadow=false})
          post.attachLight()
          layer.add(post.root)
        }
        intake=buildIntake(mount,region,relief)
        if(intake){
          attach(intake)
          contact=riverContact(terrain,mount)
        }
      }catch(error){
        panes.length=count
        for(const part of [footing,intake,post])if(part){
          part.root.removeFromParent()
          part.dispose()
        }
        footing=intake=post=null
        throw error
      }
      parts.push(footing)
      if(intake)parts.push(intake)
      if(post)ground.postHeight.value=post.level
    },
    seat(relief){
      this.prepareSeat(relief)
      contact?.show(enabled)
    },
    update(time,camera,profile){
      const full=profile?.tier!=='low'&&!camera.fit
      const rain=storm.value
      if(post){
        // MapThemes has culled this independent anchor against the viewport.
        post.root.visible=post.root.visible&&enabled&&!camera.fit
        ground.postHeight.value=post.root.visible?post.level:-500
        if(post.root.visible)post.update(rain,full)
      }
      if(!host.visible||!enabled)return
      service.root.visible=!camera.fit&&(full||camera.factor>1.18)
      footing.root.visible=!camera.fit
      vapor.root.visible=full
      if(vapor.root.visible)vapor.update(time,0)
      for(const pane of panes)pane.color.setScalar(.11+rain*2.47)
      lamp.intensity=full ? (95+rain*2370)*host.scale.x**2 : 0
    },
    dispose(){
      mount.removeFromParent()
      contact?.dispose()
      surfaceFinish.show(false)
      surfaceFinish.dispose()
      vapor.dispose()
      post?.dispose()
      for(const part of parts)part.dispose()
      lamp.intensity=0
      mount.clear()
    },
  }
}
