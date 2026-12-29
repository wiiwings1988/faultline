import * as T from 'three'
import {tavernFloor} from '../../../../../application/contracts.ts'
import {printRecordLabel} from '../tavern-record-art.ts'
import {group} from './hall.mjs'
import {box,disk,mesh,path,rod,painted,lacquer,lightPaint} from './workshop.mjs'

export const {gramophoneSite}=tavernFloor
const tau=Math.PI*2

// Draw the bell from its throat towards the listener. Its pressed flutes,
// seam wires and rolled lip all follow the same scalloped profile.
function flower(root,kit,brass,edge,black){
  const bell=group(root,-.15,1.69,-.632,-.2)
  bell.rotation.order='YXZ'
  bell.rotation.x=-.53
  const petals=10,around=petals*8,rows=12
  function profile(t,a){
    const flute=.5-.5*Math.cos(petals*a)
    const r=.076+.105*t+(.397+.068*flute)*t**3.6
    return new T.Vector3(r*Math.cos(a),r*Math.sin(a),.68*t+.043*flute*t**3)
  }
  const pos=[],colors=[],uv=[],indices=[]
  for(let i=0;i<=rows;i++){
    const t=i/rows
    for(let j=0;j<around;j++){
      const a=tau*j/around,p=profile(t,a)
      pos.push(p.x,p.y,p.z)
      uv.push(p.x+.5,p.y+.5)
      const shade=(.065+.935*t*t)*(.85-.15*Math.cos(petals*a))
      colors.push(shade,shade*(.33+.67*t),shade*t)
      if(i===rows)continue
      const k=i*around+j,l=i*around+(j+1)%around
      indices.push(k,k+around,l,l,k+around,l+around)
    }
  }
  const shell=new T.BufferGeometry()
  shell.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  shell.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  shell.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  shell.setIndex(indices)
  shell.computeVertexNormals()
  const gold=kit.metal(0xffc153).clone()
  gold.vertexColors=true
  gold.side=T.DoubleSide
  gold.roughness=.32
  mesh(bell,shell,gold)
  const rim=Array.from({length:around},(_,j)=>profile(1,tau*j/around))
  mesh(bell,new T.TubeGeometry(new T.CatmullRomCurve3(rim,true),around,.024,6,true),edge)
  for(let i=0;i<petals;i++){
    const seam=Array.from({length:8},(_,j)=>profile(.3+j*.1,tau*i/petals))
    mesh(bell,new T.TubeGeometry(new T.CatmullRomCurve3(seam),10,.009,5),brass)
  }
  disk(bell,brass,0,0,.018,.099,.077).rotation.x=Math.PI/2
  disk(bell,black,0,0,.059,.075,.009).rotation.x=Math.PI/2
}

// Reuse the vinyl and its canvas. The changer replaces the paper label
// only while the disc is inside the magazine, out of the player's sight.
function makeRecord(root,cx,cz){
  const radius=.549,segments=48,slot=-.63
  const map=painted(256,256,c=>{
    c.translate(128,128)
    c.fillStyle='#090b15'
    c.fillRect(-128,-128,256,256)
    for(let r=57;r<124;r+=3){
      c.strokeStyle=r%4===0?'#53566b':'#262839'
      c.beginPath()
      c.arc(0,0,r,0,tau)
      c.stroke()
    }
    c.fillStyle='#ffca6e'
    c.fillRect(-6,119,12,6)
  })
  // Match the dialog's 44% paper centre. Upload on a change of label
  // only, and turn the record with the UV transform as before.
  function label(id){
    printRecordLabel(map.image,id,112,()=>{map.needsUpdate=true})
  }
  label('tavern')
  map.center.set(.5,.5)
  const material=new T.MeshStandardMaterial({map,roughness:.3,metalness:.18,emissiveMap:map,emissive:0xffe6bf,emissiveIntensity:.28})
  const face=new T.CircleGeometry(radius,segments)
  const disc=mesh(root,face,material,cx,1.196,cz)
  disc.rotation.x=-Math.PI/2
  face.computeBoundingSphere()
  // Clip the disc and its shadow at the slot. Keep the UVs in disc space
  // so the label never stretches as the visible arc gets smaller.
  const {position,uv}=face.attributes
  let previous=-1
  function slide(amount){
    disc.position.x=cx-(cx-slot+radius)*amount
    disc.visible=amount<1
    const cut=T.MathUtils.clamp((slot-disc.position.x)/radius,-1,1)
    if(!disc.visible||cut===previous)return
    previous=cut
    const angle=Math.acos(cut)
    position.setXY(0,radius*cut,0)
    uv.setXY(0,.5+.5*cut,.5)
    for(let i=0;i<=segments;i++){
      const a=angle*(2*i/segments-1),x=Math.cos(a),y=Math.sin(a)
      position.setXY(i+1,radius*x,radius*y)
      uv.setXY(i+1,.5+.5*x,.5+.5*y)
    }
    position.needsUpdate=uv.needsUpdate=true
  }
  return {label,update(change,turn){
    disc.position.y=1.196+.074*T.MathUtils.smoothstep(change,.12,.22)
    slide(T.MathUtils.smoothstep(change,.22,.49))
    map.rotation=(map.rotation-turn)%tau
  }}
}

export function buildGramophone(kit,main){
  const {x,z,width,depth}=gramophoneSite
  const root=group(main,x,0,z)
  root.name='Taproom gramophone'
  const walnut=kit.wood(0x582c24),oak=kit.wood(0x995030)
  const black=kit.metal(0x2c2430),brass=kit.metal(0xd89742)
  // Private finishes keep the interactive trim independent of the bar's
  // shared metal palette and its window-light material substitutions.
  const edge=lacquer(0xffdb85,.29,.46)
  edge.emissive.setHex(0xffac37)
  edge.emissiveIntensity=.23
  const signal=lightPaint(0x69eaff,.55)
  kit.shade(root,0,.008,0,2.55,2.07,.8)
  for(const sx of [-1,1])for(const sz of [-1,1]){
    disk(root,black,.73*sx,.083,.56*sz,.095,.166,.133,12)
    disk(root,brass,.73*sx,.067,.56*sz,.12,.039,.12,12)
  }
  box(root,walnut,0,.58,0,1.65,.86,1.31,.055)
  for(const y of [.2,.936]){
    box(root,oak,0,y,0,1.79,.138,1.44,.036)
    box(root,brass,0,y,0,1.81,.034,1.46,.013)
  }
  box(root,walnut,0,1.035,0,width,.111,depth,.041)
  box(root,edge,0,1.022,.771,1.769,.021,.012)
  // Speaker grille with a single blue pilot jewel and two knurled knobs.
  box(root,black,0,.571,.659,1.46,.507,.047,.022)
  for(const side of [-1,1]){
    for(let i=0;i<5;i++){
      box(root,brass,side*(.156+i*.072),.57,.691,.033,.41-i*.046,.039)
    }
    disk(root,brass,side*.607,.57,.693,.098,.072).rotation.x=Math.PI/2
    disk(root,black,side*.607,.57,.735,.068,.027).rotation.x=Math.PI/2
  }
  box(root,edge,0,.57,.691,.198,.198,.043).rotation.z=Math.PI/4
  box(root,signal,0,.57,.716,.125,.125,.016).rotation.z=Math.PI/4

  disk(root,brass,.676,1.141,-.53,.146,.11,.092)
  path(root,brass,[[.676,1.18,-.53],[.676,1.48,-.53],[.525,1.66,-.568],
    [.086,1.663,-.674],[-.114,1.636,-.701],[-.15,1.69,-.632]],.071)
  disk(root,edge,.676,1.36,-.53,.086,.045)
  flower(root,kit,brass,edge,black)

  const cx=.146,cz=.095
  disk(root,black,cx,1.124,cz,.572,.074,.572,48)
  disk(root,brass,cx,1.153,cz,.584,.032,.584,48)
  disk(root,black,cx,1.18,cz,.549,.026,.549,48)
  // The bare platter is visible between records.
  for(const r of [.13,.44])mesh(root,new T.RingGeometry(r,r+.016,48),brass,cx,1.194,cz).rotation.x=-Math.PI/2
  disk(root,edge,cx,1.22,cz,.022,.071)
  disk(root,brass,.743,1.193,-.229,.076,.207)
  // A recessed brass-edged changer on the unused side of the cabinet.
  // The slot above the spindle clears the raised disc by two centimetres.
  box(root,black,-.75,1.19,cz,.24,.20,1.22)
  for(const side of [-1,1])box(root,oak,-.69,1.19,cz+side*.585,.38,.20,.06,.012)
  box(root,walnut,-.69,1.323,cz,.39,.066,1.25,.018)
  box(root,brass,-.501,1.317,cz,.022,.038,1.23,.007)
  for(const dx of [-.81,-.75,-.69])box(root,brass,dx,1.357,cz,.015,.009,1.12)
  kit.batch(root)

  // Attach moving parts after static batching so the spindle stays fixed.
  const record=makeRecord(root,cx,cz)
  const arm=group(root,.743,1.305,-.229)
  path(arm,brass,[[0,0,-.135],[0,0,.256],[-.061,0,.396],[-.21,0,.5]],.025)
  disk(arm,black,0,0,-.138,.055,.101).rotation.x=Math.PI/2
  box(arm,brass,-.21,-.023,.5,.104,.08,.15,.018).rotation.y=-.9
  rod(arm,black,[-.21,-.05,.5],[-.21,-.109,.5],.009)
  kit.batch(arm)
  arm.rotation.x=-.15

  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const {smoothstep,damp}=T.MathUtils
  let playing=false,hover=false,last,speed=0
  let mounted,requested,change=0
  function relabel(){
    mounted=requested
    record.label(mounted)
  }
  return {
    setPlaying(active){playing=!!active},
    setRecord(id){
      // A pause or a decode gap can clear the player's live source. Keep
      // the disc on the deck until another track has a scheduled drop.
      if(!id||id===requested)return
      requested=id
      if(!mounted||reduced?.matches)relabel()
    },
    highlight(active){hover=!!active},
    update(t){
      const dt=Math.max(0,t-(last??t))
      last=t
      // A single reversible half-second of travel. A later pick during
      // ejection changes the label in the slot. During insertion it draws
      // the same disc back from its current position, without a jump.
      if(reduced?.matches){
        if(mounted!==requested)relabel()
        change=0
        speed=playing?1:0
      }else{
        change=T.MathUtils.clamp(change+(mounted===requested?-dt:dt),0,.5)
        if(change===.5&&mounted!==requested)relabel()
        speed=damp(speed,playing?1:0,playing?6:3.6,dt)
      }
      if(speed<.001)speed=0
      const rate=speed*(1-smoothstep(change,0,.21))
      record.update(change,reduced?.matches?0:rate*dt*tau*5/9)
      arm.rotation.x=-Math.max(.15*smoothstep(1-speed,.04,.55),.25*smoothstep(change,0,.13))
      arm.rotation.y=.40*smoothstep(change,.08,.22)
      signal.color.setHex(0x69eaff).multiplyScalar(.55+rate*.91)
      edge.emissiveIntensity=damp(edge.emissiveIntensity,hover ? .84 : .23,12,dt)
    }
  }
}
