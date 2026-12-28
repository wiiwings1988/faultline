import {test} from 'node:test'
import assert from 'node:assert/strict'
import {HunterAudio} from '../tools/showcase/hunter-audio.mjs'

test('forward time crosses the correct version cue exactly once, even when the loop wraps',()=>{
  const sounds=[]
  const player=new HunterAudio()
  const pair={key:'attack',classic:{duration:.9},reforged:{duration:1.33},
    cues:{classic:[.18,.36],reforged:[.50]}}
  player.context={
    state:'running',
    currentTime:0,createGain:()=>({gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}}),
    createBufferSource:()=>({playbackRate:{},connect:node=>node,disconnect(){},
      start(){sounds.push([this.buffer,this.playbackRate.value])},
      stop(){this.onended()}}),
  }
  const part=buffer=>({buffer,start:0,length:.32,lead:0})
  player.bank=[[part('left'),part('right')],[part('other')]]
  player.enabled=true
  const prior=globalThis.document
  try {
    globalThis.document={hidden:false}
    player.advance(pair,true,0,.1,1)
    player.advance(pair,true,.1,.12,1)
    player.advance(pair,true,.22,.12,1)
    player.advance(pair,true,.34,.11,.5)
    player.advance(pair,false,.16,.08,1)
    player.advance(pair,false,.34,.12,.25)
    player.advance(pair,true,.95,.26,1)
    assert.deepEqual(sounds,[['left',1],['right',.5],['left',.25],['left',1]])
    globalThis.document.hidden=true
    player.advance(pair,true,.1,.16,1)
    globalThis.document.hidden=false
    player.advance(pair,true,.54,-.45,1)
    player.disable()
    player.advance(pair,true,.1,.16,1)
    assert.equal(sounds.length,4)
    assert.equal(player.playing.size,0)
  } finally {
    if(prior===undefined)delete globalThis.document
    else globalThis.document=prior
  }
})
