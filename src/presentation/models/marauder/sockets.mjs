import * as T from 'three'

// Grounded in the same bind-space mouth centres used in the structural
// study. The right tube belongs to Object02, not the entire forearm.
export function attachMuzzle(rig,joint,x,y,z) {
  const index=rig.bones.findIndex(b=>b.name===joint)
  if (index<0) throw new Error('Missing marauder launch joint: '+joint)
  const socket=new T.Object3D()
  socket.name='Marauder.'+joint+'.Muzzle'
  socket.position.set(x,y,z).applyMatrix4(rig.boneInverses[index])
  rig.bones[index].add(socket)
  return socket
}

