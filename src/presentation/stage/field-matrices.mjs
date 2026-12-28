import {Matrix4,Object3D} from 'three'

const updateWorld = Object3D.prototype.updateMatrixWorld
const updateLocal = Object3D.prototype.updateMatrix
const multiply = Matrix4.prototype.multiplyMatrices

// Ordinary bones have a fixed homogeneous row. Keep Matrix4's operation
// order, including the signed zero from the translation column. Write once
// to the destination (a world matrix or an offset in a packed palette).
export function writeAffineProduct(parent,local,dst,at) {
  const a=parent.elements,b=local.elements
  if(a[3]!==0||a[7]!==0||a[11]!==0||a[15]!==1||
      !Object.is(b[3],0)||!Object.is(b[7],0)||!Object.is(b[11],0)||b[15]!==1||
      dst===a||dst===b)return false
  const ax=a[0],ay=a[1],az=a[2],bx=a[4],by=a[5],bz=a[6],cx=a[8],cy=a[9],cz=a[10]
  const tx=a[12],ty=a[13],tz=a[14]
  const zx=tx*0,zy=ty*0,zz=tz*0
  for(let j=0;j<12;j+=4){
    const x=b[j],y=b[j+1],z=b[j+2]
    if(!Number.isFinite(x+y+z))return false
    dst[at]=ax*x+bx*y+cx*z+zx
    dst[at+1]=ay*x+by*y+cy*z+zy
    dst[at+2]=az*x+bz*y+cz*z+zz
    dst[at+3]=0
    at+=4
  }
  const x=b[12],y=b[13],z=b[14]
  if(!Number.isFinite(x+y+z))return false
  dst[at]=ax*x+bx*y+cx*z+tx
  dst[at+1]=ay*x+by*y+cy*z+ty
  dst[at+2]=az*x+bz*y+cz*z+tz
  dst[at+3]=1
  return true
}

// Keep the hot recursive call site specific to bones. A large battle mixes
// thousands of these with many different types of mesh, light and effect.
// Always rebuild the local transform through Three, including pivots.
function updateBone(bone,draw,order) {
  if(!bone.visible)draw=null
  if (bone.updateMatrixWorld !== updateWorld || bone.updateMatrix !== updateLocal ||
      !bone.matrixAutoUpdate || bone.matrixWorldAutoUpdate !== true || !bone.parent) {
    bone.updateMatrixWorld(true)
    if(draw)draw.collect(bone,order)
    return
  }
  bone.updateMatrix()
  const world=bone.matrixWorld,parent=bone.parent.matrixWorld
  if(world.multiplyMatrices!==multiply||!writeAffineProduct(parent,bone.matrix,world.elements,0)){
    world.multiplyMatrices(parent,bone.matrix)
  }
  bone.matrixWorldNeedsUpdate = false
  const children = bone.children
  for (let i = 0, n = children.length; i < n; i++) {
    const child = children[i]
    if (child.isBone) updateBone(child,draw,order)
    else updateBranch(child,draw,order)
  }
}

// The scene has already forced propagation. Hidden branches still update
// unless explicitly retired behind a separate death rig. Skinned meshes,
// cameras and custom overrides own their entire update.
function updateBranch(node,draw,order) {
  if(!node.visible){
    if(node.fieldRetiredRig === true)return
    draw=null
  }else if(draw){
    if(node.isGroup&&!node.isBundleGroup&&!node.isClippingGroup){
      if(node.layers.mask&draw.mask)order=node.renderOrder
    }else if(node.type!=='Object3D'&&!node.isBone){
      // Delegate the entire drawable or special subtree, including its
      // children, to the original LOD / clipping / projection implementation.
      draw.roots.push(node)
      draw.orders.push(order)
      draw=null
    }
  }
  if (node.updateMatrixWorld !== updateWorld) {
    node.updateMatrixWorld(true)
    if(draw)draw.collect(node,order)
    return
  }
  if (node.matrixAutoUpdate) node.updateMatrix()
  if (node.matrixWorldAutoUpdate === true) {
    const parent = node.parent
    if (parent === null) node.matrixWorld.copy(node.matrix)
    else node.matrixWorld.multiplyMatrices(parent.matrixWorld, node.matrix)
  }
  node.matrixWorldNeedsUpdate = false
  const children = node.children
  for (let i = 0, n = children.length; i < n; i++) {
    const child = children[i]
    if (child.isBone) updateBone(child,draw,order)
    else updateBranch(child,draw,order)
  }
}

/** Equivalent to scene.updateMatrixWorld() at the field's pre-render boundary. */
export function updateFieldMatrices(scene,projection=null) {
  if (scene.updateMatrixWorld !== updateWorld || scene.updateMatrix !== updateLocal ||
      scene.parent !== null || !scene.matrixAutoUpdate || scene.matrixWorldAutoUpdate !== true) {
    return scene.updateMatrixWorld()
  }
  const draw=projection?.prepare()
  scene.updateMatrix()
  scene.matrixWorld.copy(scene.matrix)
  scene.matrixWorldNeedsUpdate = false
  const children = scene.children
  for (let i = 0, n = children.length; i < n; i++) updateBranch(children[i],draw,0)
}
