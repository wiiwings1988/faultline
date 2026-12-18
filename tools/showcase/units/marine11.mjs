import {Box3,Color,SRGBColorSpace,Vector3} from 'three'
import {units} from '../catalog.mjs'
import {Marine10Stage} from './marine10.mjs'

// The GLB carries the primary team's exact authored blue. Only an explicit
// colour override needs a private material. Maps and vertex data stay shared.
const RED=0xff3419
function playerPaint(root){
  const slots=[],copies=new Map()
  root.traverse(node=>{
    if(!node.isMesh)return
    const original=node.material
    const materials=Array.isArray(original)?original:[original]
    if(materials.some(m=>m.userData?.playerColor===true))slots.push({node,original})
  })
  function local(material){
    if(material.userData?.playerColor!==true)return material
    if(!copies.has(material))copies.set(material,material.clone())
    return copies.get(material)
  }
  function setPlayerColor(srgb=null){
    if(srgb===null){
      for(const slot of slots)slot.node.material=slot.original
      return
    }
    if(typeof srgb==='string'&&/^#[\da-f]{6}$/i.test(srgb))srgb=parseInt(srgb.slice(1),16)
    if(!Number.isInteger(srgb)||srgb<0||srgb>0xffffff)throw TypeError('队色需要 0xRRGGBB 或 #RRGGBB')
    const color=new Color().setHex(srgb,SRGBColorSpace)
    for(const slot of slots){
      slot.tinted??=Array.isArray(slot.original)?slot.original.map(local):local(slot.original)
      slot.node.material=slot.tinted
    }
    for(const material of copies.values())material.color.copy(color)
  }
  return {
    setPlayerColor,
    setTeam(team){setPlayerColor(team===1?RED:null)},
    dispose(){
      setPlayerColor(null)
      for(const material of copies.values())material.dispose()
      copies.clear()
      slots.length=0
    }
  }
}

// Use the authored top-level assemblies. The child meshes of a multi-
// material part share its transform and are never detached or rebuilt.
export class Marine11Stage extends Marine10Stage {
  instances=new Set()
  constructor(gltf){
    super(gltf)
    this.pieces=this.root.children.map(node=>({node,origin:node.position.clone()}))
    for(const name of units.marine11.parts.arm.show){
      if(!this.pieces.some(({node})=>node.name===name)){
        this.dispose()
        throw Error('机枪兵 11 的整身模型缺少分件 '+name)
      }
    }
  }
  create(team=0){
    // The first instance is the original assembly used by the static
    // section viewer and rig binder. Snapshot the node hierarchy before
    // either can move pieces or replace a material on this instance.
    const root=this.template?this.template.clone():this.root
    this.template??=this.root.clone()
    const paint=playerPaint(root)
    paint.setTeam(team)
    const instance={
      root,sample(){},setPlayerColor:paint.setPlayerColor,setTeam:paint.setTeam,
      dispose:()=>{
        root.removeFromParent()
        paint.dispose()
        this.instances.delete(instance)
      }
    }
    this.instances.add(instance)
    return instance
  }
  dispose(){
    for(const instance of this.instances)instance.dispose()
    this.template=null
    super.dispose()
  }
  select(part){
    if(this.part===part)return this.focus
    this.part=part
    const {show}=units.marine11.parts[part]
    const box=new Box3()
    for(const {node,origin} of this.pieces){
      node.position.copy(origin)
      node.visible=show?show.includes(node.name):part!=='bare'||!['L2','L3'].includes(node.name)
      if(!node.visible)continue
      if(part==='split'){
        if(node.name==='L2')node.position.x+=.47
        if(node.name==='L3')node.position.x+=1.03
      }
      if(show)box.expandByObject(node,true)
    }
    // The whole body keeps exactly the same framing with or without the
    // shield. Isolated views orbit the assembly, not the soldier's feet.
    this.focus=null
    if(show){
      if(box.isEmpty())throw Error('左臂分件没有可显示的网格')
      const size=box.getSize(new Vector3())
      this.focus={center:box.getCenter(new Vector3()),height:size.y,width:Math.hypot(size.x,size.z)}
    }
    return this.focus
  }
}
