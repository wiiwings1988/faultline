import {hash,polar,sat} from './brush.mjs'
import {TAU,lift,lod,floorSpread,safeDir,columnShaft,flowBeads} from './spell-shared.mjs'
import {bolt,spark} from './flight.mjs'
import {detonate,phaseIn,renewal,rim,shell,shot,trail} from './sc-shared.mjs'

function dash(b,s,t,u,f,hit){
  if(hit){spark(b,lift(s.p,13),s.pal,u,15,s.seed,lod(s,8,4));return}
  trail(b,s,t,u,f)
  if(s.reduced)return
  const q=s.start.clone().lerp(lift(s.p,19),u)
  const dir=safeDir(s.start,s.p)
  for(let i=0;i<2;i++){
    const a=dir+(i?1:-1)*Math.PI/2
    const wing=polar(q,s.radius,a,7)
    bolt(b,q,wing,s.pal,s.seed+i+Math.floor(t*16),f,1.3)
  }
}

function celestialWind(b,s,t,u,f,hit){
  if(hit){renewal(b,s,t,u,f);return}
  const {p,pal,radius:r}=s, n=lod(s,6,3)
  b.arc(p,r*sat(u*1.4),0,TAU,1.3,pal[1],.79*f,1,true)
  for(let i=0;i<n;i++){
    let prev
    for(let j=0;j<=8;j++){
      const a=TAU*i/n+u*2.31-j*.125
      const q=b.floor(polar(p,r*sat((u+.2)*1.2)*(1-.085*j),a),3+12*Math.sin(j*.36))
      if(prev)b.line(prev,q,2.4-j*.24,pal[0],f*(1-j/8))
      else b.glow(q,9,pal[1],.7*f)
      prev=q
    }
  }
}

function resurgence(b,s,t,u,f){
  const {p,pal,radius:r}=s
  const opening=sat(t*2)
  b.arc(p,r*opening,0,TAU,2.1,pal[1],1-opening,2,true)
  columnShaft(b,s,p,20,70+40*(1-u),pal,.84*f)
  shell(b,s,t,u,f)
  if(!s.reduced){
    for(const sign of [-1,1])for(let i=0;i<5;i++){
      const q=polar(p,(7-i*.6)*sign,0,15-i)
      const tip=polar(p,(54-i*6)*sign*opening,0,65-8*i+Math.sin(t*3)*4)
      b.light.tri(q,tip,lift(tip,-8),pal[0],0,.56*f,0)
      b.line(q,tip,1.6,pal[1],f,.2,0)
    }
  }
}

function blink(b,s,t,u,f){
  const {start,p,pal}=s
  const entry=b.floor(start.clone(),2)
  for(const q of [entry,p]){
    b.arc(q,22+12*u,0,TAU,1.4,pal[0],f,0,true)
    columnShaft(b,s,q,14,53,pal,.8*f)
  }
  if(!s.reduced)flowBeads(b,lift(entry,15),lift(p,13),t,pal,f,4,7,2.5)
}

function sever(b,s,t,u,f){
  const {p,pal,start}=s,aim=safeDir(start,p)+Math.PI*.5
  for(let j=0;j<2;j++){
    const dir=j===0?1:-1
    const a=polar(p,-28,aim,18+16*dir)
    const z=polar(p,28,aim,18-16*dir)
    const tip=a.clone().lerp(z,sat((u-j*.21)*3.6))
    b.ink.link(a,tip,3.4,pal[2],.75*f)
    b.line(a,tip,1.25,pal[1],.95*f)
    b.glow(tip,8,pal[0],f)
  }
}

// Ground perimeter remains fixed to the cast. Small overhead prisms, when
// present, come from the unit's current status rather than this area.
function prison(b,s,t,u,f,hit){
  if(hit){phaseIn(b,s,t,u,f);return}
  const {p,pal,radius:r}=s
  const liftHeight=sat(t*5)*f
  const n=lod(s,10,6)
  const crown=lift(p,r*.86*liftHeight)
  b.arc(p,r,0,TAU,1,pal[0],.88*f,1,true)
  for(let i=0;i<n;i++){
    const a=TAU*i/n+t*.14
    const floor=b.floor(polar(p,r,a),2)
    const left=polar(p,r*.82,a+.18,r*.53*liftHeight)
    const right=polar(p,r*.82,a+.18+TAU/n,r*.53*liftHeight)
    b.light.tri(floor,left,right,pal[0],.16*f,.03*f,.03*f)
    b.line(floor,left,.76,pal[0],.75*f)
    b.line(left,right,.56,pal[1],.5*f)
    b.line(left,crown,.66,pal[0],.64*f,.22,0)
  }
  b.glow(crown,10,pal[0],.65*f)
}

function storm(b,s,t,u,f,hit){
  if(hit){spark(b,lift(s.p,16),s.pal,u,16,s.seed,4);return}
  const {p,pal,radius:r,seed}=s
  const n=lod(s,5,2)
  const cadence=Math.floor(t*10)
  const centre=lift(p,55+Math.sin(t*6)*7)
  b.arc(p,r,0,TAU,.91,pal[0],.65*f,1,true)
  for(let i=0;i<n;i++){
    const k=seed+cadence*41+i*137
    const q=floorSpread(b,p,r,k,4)
    const cloud=polar(centre,r*.58,TAU*hash(k+20),9*hash(k+98))
    const alpha=f*(.34+.45*hash(k+46))
    bolt(b,cloud,q,pal,k,alpha,1.7)
    b.glow(q,16,pal[0],alpha)
    if(!s.reduced){
      bolt(b,centre,cloud,pal,k+43,.62*alpha,.75)
      b.sprite('volts',cloud,42,31,i+cadence,0x989bff,.65*alpha)
      b.sprite('whisp',cloud,72,38,t*19+i,0x7652e3,.38*f,t*.4+i)
    }
  }
  if(!s.reduced)b.pulse(centre,pal[0],(2+4*hash(seed+cadence))*f,r*1.3)
}

function feedback(b,s,t,u,f){
  const target=s.impact??lift(s.p,23)
  const {pal,start}=s
  bolt(b,start,target,pal,s.seed+Math.floor(t*17),f)
  b.arc(target,Math.max(2,28*(1-u)),0,TAU,1.35,pal[1],.96*f,7)
  b.glow(target,26,pal[0],.79*f)
  if(!s.reduced){
    for(let i=0;i<5;i++){
      const dest=polar(target,10+19*u,TAU*i/5,22*u)
      b.line(target,dest,1.34,pal[1],f,.25,0)
    }
  }
}

// The forward-moving hull is a psionic projection, bounded by the actual
// attack corridor. The late flash is generated only by a confirmed hit.
function carrier(b,s,t,u,f,hit){
  const {start,p,pal,radius:r}=s
  const direction=safeDir(start,p),side=direction+Math.PI/2
  if(hit){
    // Contact covers the beam corridor, with a flat end at the cast limit.
    const fade=(1-u)**2
    for(const offset of [-r,-r*.5,0,r*.5,r]){
      const from=polar(start,offset,side)
      const to=polar(lift(p,16),offset,side)
      b.line(from,to,offset===0?4:1.6,pal[1],fade,3,fade*.5)
    }
    return
  }
  const near=b.floor(start.clone(),1.4)
  for(const d of [-1,1]){
    // Subdivide to keep both edges above the same local surface as the units.
    let prev
    for(let i=0;i<=10;i++){
      const q=b.floor(polar(near.clone().lerp(p,i/10),r*d,side),2.4)
      if(prev)b.line(prev,q,.82,pal[0],.66)
      prev=q
    }
  }
  const k=u*u
  const body=near.clone().lerp(p,k)
  b.floor(body,12+58*(1-k))
  const nose=polar(body,38,direction),tail=polar(body,-39,direction,4)
  const crown=lift(body,15)
  for(const d of [-1,1]){
    const wing=polar(body,23*d,side)
    const engine=polar(wing,27,direction+Math.PI,4)
    const port=polar(wing,17,direction)
    b.light.tri(nose,crown,port,pal[0],.74,.34,.18)
    b.light.tri(port,crown,engine,pal[0],.18,.36,.56)
    b.light.tri(engine,crown,tail,pal[0],.57,.23,.14)
    b.line(port,nose,1,pal[1],.84)
    b.line(port,engine,.76,pal[0],.87)
    b.line(engine,polar(engine,-34,direction,3),3,pal[1],.74,.5,0)
    b.glow(engine,12,pal[0],.78)
    if(!s.reduced)b.line(engine,tail,.66,0xffdf77,.75)
  }
  b.line(nose,crown,1.52,pal[1],.93)
  b.glow(nose,13+7*u,pal[1],.68)
}

function whirl(b,s,t,u,f){
  const {p,radius:r,pal}=s
  const steps=lod(s,14,7)
  for(let d=0;d<2;d++){
    let prev
    for(let i=0;i<=steps;i++){
      const v=i/steps
      const a=t*TAU*2+Math.PI*d-v*2.6
      const next=polar(p,r*(.91-.21*v),a,20+7*Math.sin(a*2))
      if(prev){
        b.line(prev,next,(1-v)*5+.75,pal[0],.7*f*(1-v))
        b.line(lift(prev,2),lift(next,2),.98,pal[1],f*(1-v))
      }else{
        b.glow(next,12,pal[1],f)
        b.line(polar(p,12,a,17),next,1.15,pal[1],f)
      }
      prev=next
    }
  }
}

function scatter(b,s,t,u,f,hit){
  // Secondary rays are emitted only for selected recipients.
  shot(b,s,u,hit?.8:1.6)
}

export const protossSpells={
  dash,wind:celestialWind,will:renewal,resurge:resurgence,blink,sever,prison,storm,
  mirage:phaseIn,feedback,carrier,
  charge:(b,s,t,u,f,hit)=>hit?detonate(b,s,u,s.radius,false):trail(b,s,t,u,f),
  whirl,capacitor:shell,dragoon:phaseIn,phaseGun:(b,s,t,u)=>shot(b,s,u,1.88),scatter,
}
