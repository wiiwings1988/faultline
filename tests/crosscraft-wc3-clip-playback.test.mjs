import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {Wc3ClipAction,createWc3ClipMixer} from '../src/presentation/models/wc3/clip-playback.mjs'

// Keep two different time tables in the same clip. One can hit a cached
// interval while its neighbour advances several keys or loops back to zero.
test('WC3 channels retain their own interval on cache hits, blends, backward seeks and repeats',()=>{
  const scene=new T.Group()
  for(const name of ['arm','finger','sword']){
    const b=new T.Bone()
    b.name=name
    scene.add(b)
  }
  function motion(name,sign){
    const position=(name,times)=>new T.VectorKeyframeTrack(name+'.position',times,
      times.flatMap(t=>[t*sign,-2*t*sign,t*t]))
    return new T.AnimationClip(name,1,[
      position('arm',[0,.1,.16,.17,.25,.3,.42,.54,.7,.95,1]),
      position('finger',[0,.6,1]),
      new T.VectorKeyframeTrack('sword.scale',[0,.39,.4,1],[1,1,1,1,1,1,0,0,0,0,0,0],T.InterpolateDiscrete),
    ])
  }
  const walk=motion('Walk',1),attack=motion('Attack 1',-1)
  const a=scene.clone(),b=scene.clone()
  const native=new T.AnimationMixer(a)
  const fast=createWc3ClipMixer(b,{scene,animations:[walk,attack]})
  const first=[native,fast].map(m=>m.clipAction(walk).play())
  assert.ok(first[1] instanceof Wc3ClipAction)
  function advance(dt){
    native.update(dt)
    fast.update(dt)
    for(let i=0;i<3;i++){
      for(const key of ['position','scale']){
        const left=a.children[i][key],right=b.children[i][key]
        assert.ok(left.distanceTo(right)<1e-12,a.children[i].name+'.'+key)
      }
    }
  }
  for(const dt of [.12,.04,.001,.01,.05,.039,.045])advance(dt)
  for(const [i,m] of [native,fast].entries()){
    m.clipAction(attack).reset().play().crossFadeFrom(first[i],.19,false)
  }
  for(const dt of [.016,.019,.026,.037,.02,.04,.07,.25,.5,.06,-.1,.12,0])advance(dt)
})
