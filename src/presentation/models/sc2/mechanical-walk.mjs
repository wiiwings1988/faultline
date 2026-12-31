// PLACEHOLDER_SC2. Authored Walk has two phases where the lifted leg
// cuts under the floor before the stance foot has transferred the load.
// Curves are [cycle fraction, lift in model units] from the skinned soles.
// The two Odin foot carriages have independent translation controls.
import {AnimationClip, VectorKeyframeTrack, Vector3, Quaternion, LinearInterpolant} from 'three'
const odin = {
  Dummy05:[[0,.31],[.06,.26],[.14,.20],[.22,.13],[.30,.08],[.40,.045],[.49,0],[.56,.015],[.61,.034],[.74,.049],[.89,.052],[.92,.097],[.955,.226],[1,.31]],
  Dummy07:[[0,.004],[.10,.018],[.22,.012],[.40,.004],[.425,.03],[.455,.153],[.50,.282],[.56,.279],[.61,.232],[.68,.143],[.76,.065],[.91,.026],[1,.004]],
}
const fenix = {
  L:[[0,.065],[.06,.104],[.10,.159],[.16,.211],[.208,.223],[.25,.158],[.29,.05],[.316,0],[.855,0],[.938,.028],[1,.065]],
  R:[[0,0],[.22,.017],[.45,.05],[.48,.062],[.533,.113],[.574,.207],[.64,.288],[.695,.285],[.75,.224],[.79,.09],[.81,0],[1,0]],
}

const cache = new WeakMap()

// Bake the vertical clearance once into a private Walk clip. Resolve local
// axes at the same phase so turning the chassis does not rotate the lift.
export function mechanicalClips(key, clips, rig) {
  if(cache.has(clips))return cache.get(clips)
  const source=clips.find(c=>c.name==='Walk')
  if(!source)return clips
  const tracks=new Map(source.tracks.map(t=>[t.name,t]))
  const q=new Quaternion(), v=new Vector3()
  function raise(name,curve,weight) {
    const part=rig.getObjectByName(name)
    if(!part)return
    const id=name+'.position'
    const origin=tracks.get(id)?.createInterpolant()
    const basis=[]
    for(let n=part.parent;n&&n!==rig;n=n.parent) {
      basis.unshift({rotation:tracks.get(n.name+'.quaternion')?.createInterpolant(),rest:n.quaternion})
    }
    const lift=new LinearInterpolant(curve.map(p=>p[0]),curve.map(p=>p[1]*weight),1)
    const bind=part.position.toArray()
    const N=90, times=new Float32Array(N+1), values=new Float32Array(3*(N+1))
    for(let i=0;i<=N;i++){
      const t=times[i]=source.duration*i/N
      v.set(0,lift.evaluate(i/N)[0],0)
      for(const {rotation,rest} of basis) {
        if(rotation)q.fromArray(rotation.evaluate(t))
        else q.copy(rest)
        v.applyQuaternion(q.invert())
      }
      const p=origin?.evaluate(t)??bind
      values[i*3]=p[0]+v.x
      values[i*3+1]=p[1]+v.y
      values[i*3+2]=p[2]+v.z
    }
    tracks.set(id,new VectorKeyframeTrack(id,times,values))
  }
  if(key==='scx_odin'){
    for(const [name,curve] of Object.entries(odin))raise(name,curve,1)
  }else{
    // Distribute travel across the three articulations of each front strut.
    for(const [side,curve] of Object.entries(fenix)){
      raise('Bone_Hip_Front_'+side,curve,.24)
      raise('Bone_Leg_Front_'+side,curve,.36)
      raise('Bone_LegFoot_Front_'+side,curve,.40)
    }
  }
  const walk=new AnimationClip(source.name,source.duration,[...tracks.values()])
  const result=clips.map(c=>c===source?walk:c)
  cache.set(clips,result)
  return result
}
