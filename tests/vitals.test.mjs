import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createCanvas} from '@napi-rs/canvas'
import {D} from '../src/domain/shared.ts'
import {IndustrialFactory} from '../src/presentation/models/industrial/index.mjs'
import {FieldCamera} from '../src/presentation/stage/camera.mjs'
import {overhead,Vitals} from '../src/presentation/stage/vitals.mjs'

const rect={left:17,top:44,width:1120,height:595}
const field=()=>new FieldCamera({getBoundingClientRect:()=>rect})

test('overhead anchors clear visible roofs through yaw, construction and zoom',()=>{
  const camera=field(),factory=new IndustrialFactory(),vertex=new Vector3()
  for(const kind of ['worker','striker','ranger','hq','bay','turret','relay']){
    const body=factory.create(kind,0)
    const root=body.root
    root.position.set(625,0,1070)
    for(let i=0;i<8;i++){
      const angle=i*Math.PI/4,build=D[kind].building?(i+1)/8:1
      root.rotation.y=D[kind].building && kind!=='turret'?0:Math.PI/2-angle
      root.scale.y=.075+.925*build
      body.update({id:1,angle,build,moving:true,cargo:i%2},i/5)
      root.updateMatrixWorld(true)
      camera.zoom(camera.project(625,1070),i<4?-100:100)
      const label=overhead(camera,root)
      let top=Infinity
      root.traverseVisible(mesh=>{
        if(!mesh.isMesh) return
        for(let j=0;j<mesh.geometry.attributes.position.count;j++){
          mesh.getVertexPosition(j,vertex).applyMatrix4(mesh.matrixWorld).project(camera.camera)
          top=Math.min(top,(1-vertex.y)*rect.height/2)
        }
      })
      assert.ok(Math.abs(label.x-rect.width/2)<1e-6,kind)
      assert.ok(Math.abs(label.y-top)<1,kind+' roof mismatch '+(label.y-top))
    }
    body.dispose()
  }
  factory.dispose()
})

test('health blocks show condition, maintain position and prioritize selection on overlap',()=>{
  const factory=new IndustrialFactory(),camera=field()
  const body=factory.create('striker',0)
  body.root.position.set(625,0,1070)
  body.root.updateMatrixWorld(true)
  const e={kind:'striker',id:12,team:0,hp:195},selected=new Set([12])
  for(const scale of [1,1.25,1.75]){
    const canvas=createCanvas(1,1),labels=new Vitals(canvas)
    labels.resize(rect,scale)
    const draw=()=>{
      const other={body,e:{...e,id:13,hp:1}}
      labels.draw(camera,[other,{body,e}],selected)
      const {width,height}=canvas
      const data=canvas.getContext('2d').getImageData(0,0,width,height).data
      const rows=[]
      for(let i=3;i<data.length;i+=4){
        if(data[i] && rows.at(-1)!==Math.floor(i/(4*width))) rows.push(Math.floor(i/(4*width)))
      }
      assert.equal(rows.at(-1)-rows[0]+1,rows.length,'stacked duplicate bar')
      const y=rows[Math.floor(rows.length/2)]
      const row=Array.from({length:width},(_,x)=>data.slice((y*width+x)*4,(y*width+x+1)*4))
      const start=row.findIndex(p=>p[3]>0),end=row.findLastIndex(p=>p[3]>0)
      assert.ok(Math.abs((start+end+1)/2-width/2)<=.5)
      return {row:row.slice(start,end+1),y}
    }
    e.hp=195
    const full=draw()
    const green=([r,g,b])=>g>r*2&&g>b*2
    assert.ok(full.row.filter((p,i)=>green(p)&&!green(full.row[i-1])).length>=4)
    e.hp=97
    const mid=draw()
    assert.equal(mid.y,full.y)
    assert.ok(mid.row.some(([r,g,b])=>r>200&&g>160&&b<80))
    e.hp=1
    const low=draw()
    assert.equal(low.y,full.y)
    assert.equal(low.row.filter(([r,g,b])=>r>200&&g<100&&b<100).length,1)
    labels.draw(camera,[],selected)
    assert.equal(canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some(Boolean),false)
  }
  body.dispose()
  factory.dispose()
})
