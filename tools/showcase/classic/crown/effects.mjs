// FX are sampled from animation phase. Pause, scrub and reverse inspection are exact.
// The trail follows the actual animated blade tips in world space, projected by the current camera.
import {newPose,sample} from './model.mjs'
import {actor} from './scene.mjs'
const sat=x=>Math.min(1,Math.max(0,x))
const smooth=x=>{x=sat(x);return x*x*(3-2*x)}
const cache=new WeakMap()
function bladePaths(m){
 if(cache.has(m))return cache.get(m)
 const p=newPose(m),paths=[[],[]]
 for(let j=0;j<=240;j++){
   const a=sample(m,p,2,j/240)
   for(const [id,s,k,offset] of [[0,-1,1.04,64],[1,1,.91,96]]){
    function transform(x,y,z){
      return [0,1,2].map(i=>a[offset+i]*x+a[offset+i+4]*y+a[offset+i+8]*z+a[offset+i+12])
    }
    paths[id].push([transform(1.48+k*1.24,1.40-k*1.364,-s*1.2614),transform(1.48+k*.50,1.40-k*.137,-s*1.0875)])
   }
 }
 cache.set(m,paths);return paths
}
const mix=(a,b,u)=>[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u]
const hash=i=>{let n=Math.sin(13.1*i+1.49)*12775;return n-Math.floor(n)}
function patch(c,pts,color,opacity){
 if(opacity<.004||pts.length<3)return
 c.globalAlpha=sat(opacity);c.fillStyle=color
 c.beginPath();c.moveTo(...pts[0])
 for(let i=1;i<pts.length;i++)c.lineTo(...pts[i])
 c.closePath();c.fill()
}
function aura(c,p,r,alpha,edge=false){
 if(alpha<=0||r<.1)return
 const [x,y]=p,g=c.createRadialGradient(x,y,0,x,y,r)
 g.addColorStop(0,edge?'#fff2b4':'#ff9636')
 g.addColorStop(.21,edge?'#ffac37c4':'#ff5c17a0')
 g.addColorStop(.60,'#fa3c0e37')
 g.addColorStop(1,'#f9450300')
 c.fillStyle=g;c.globalAlpha=sat(alpha);c.fillRect(x-r,y-r,r*2,r*2)
}
function needle(c,p,a,r,w,color,opacity,tail=.14){
 const x=Math.cos(a),y=Math.sin(a)
 const pt=(f,b)=>[p[0]+r*f*x-y*w*b,p[1]+r*f*y+x*w*b]
 patch(c,[pt(-tail,0),pt(0,1),pt(1,0),pt(.075,-1)],color,opacity)
}
function trace(c,list,w,offset,color,alpha,skew=0){
 // Each point belongs to a plane swept between the ivory tip and its cutting edge.
 const outside=[],inside=[]
 for(let i=0;i<list.length;i++){
   const[t,b]=list[i],u=i/(list.length-1),k=Math.pow(Math.sin(Math.PI*u),.74)
   const v=offset*k+skew*Math.sin(Math.PI*u*3)*k
   outside.push(mix(t,b,v))
   inside.push(mix(t,b,v+w*k*(.64+.5*u)))
 }
 patch(c,outside.concat(inside.reverse()),color,alpha)
}
export function paintFX(c,view,models,s){
 const W=c.canvas.width,H=c.canvas.height
 c.clearRect(0,0,W,H)
 if(s.clip!==2||s.classic||!s.effects)return
 const paths=bladePaths(models[0]),m=view.matrix,px=W/view.width
 c.save();c.globalCompositeOperation='lighter'
 const group=s.field
 for(let i=0;i<(group?12:1);i++){
  const {x,z,t}=actor(s,i)
  if(t<.15||t>.929)continue
  const P=(u,h,v)=>[(1+m[12]+m[0]*(u+x)+m[4]*h+m[8]*(v+z))*W/2,
                    (1-m[13]-m[1]*(u+x)-m[5]*h-m[9]*(v+z))*H/2]
  const charge=smooth((t-.157)/.176)*(1-smooth((t-.394)/.095))
  const heat=smooth((t-.33)/.14)*(1-smooth((t-.506)/.103))
  for(const path of paths){
   const pair=u=>{
     const step=sat(u)*240,j=Math.min(239,Math.floor(step)),f=step-j
     return [0,1].map(k=>mix(P(...path[j][k]),P(...path[j+1][k]),f))
   }
   const [tip,base]=pair(t)
   const light=charge+.52*heat
   if(light>.002){
    aura(c,tip,px*.71,light*.57)
    aura(c,tip,px*.26,light*.94,true)
    const a=Math.atan2(base[1]-tip[1],base[0]-tip[0])
    needle(c,tip,a,.67*px,.038*px,'#ffe698',light)
    if(!group){
     needle(c,tip,-.28,px*.43,px*.012,'#ffcf6e',light*.82,.88)
     needle(c,tip,1.29,px*.24,px*.013,'#fff3bc',light,.82)
    }
   }
   if(t>.36&&t<.687){
    const f0=.354+smooth((t-.50)/.189)*.132
    const f1=Math.min(.50,t)
    const points=Array.from({length:group?15:31},(_,j)=>pair(f0+(f1-f0)*j/(group?14:30)))
    // A tip seen almost edge-on still needs a visible core at RTS scale.
    let sweep=0,prev=pair(.36)[0]
    for(let j=1;j<=12;j++){
     const [a,b]=pair(.36+j*.14/12)
     sweep+=(a[0]-prev[0])*(b[1]-a[1])-(a[1]-prev[1])*(b[0]-a[0])
     prev=a
    }
    const sign=sweep>=0?1:-1
    for(let j=0;j<points.length;j++){
     const [a,b]=points[j],p=points[Math.max(0,j-1)][0],q=points[Math.min(j+1,points.length-1)][0]
     const dx=q[0]-p[0],dy=q[1]-p[1],n=Math.hypot(dx,dy)||1
     const nx=-sign*dy/n,ny=sign*dx/n
     const thick=nx*(b[0]-a[0])+ny*(b[1]-a[1])
     const add=Math.max(0,.63*px-thick)
     b[0]+=nx*add;b[1]+=ny*add
    }
    const vis=(1-.52*smooth((-view.eye[0]-.24)/.54))*smooth((t-.36)/.072)*(1-smooth((t-.501)/.18))
    const g=c.createLinearGradient(...points[0][0],...points.at(-1)[0])
    g.addColorStop(0,'#fe330000');g.addColorStop(.3,'#fa39057e')
    g.addColorStop(.68,'#ff842edf');g.addColorStop(1,'#ffe78e')
    trace(c,points,1.11,-.21,g,vis*.47)
    trace(c,points,.64,-.105,g,vis*.68)
    trace(c,points,.33,-.09,'#ff6011',vis*.79)
    trace(c,points,.109,-.065,'#ffeb8d',vis*.97)
    trace(c,points,.054,-.051,'#fff9e3',vis)
    trace(c,points,.041,-.256,'#ff992e',vis*.92,.02)
    trace(c,points,.057,.34,'#ff7027',vis*.67,.028)
    if(!group)trace(c,points,.035,.54,'#ffc255',vis*.65,-.026)
   }
  }
  if(t<.481)continue
  const pos=P(3.86,.32,.18)
  const u=sat((t-.481)/.415),q=1-u,flash=1-smooth((t-.502)/.117)
  const size=px*(group?.84:1)
  const ground=P(3.84,.036,.16)
  aura(c,ground,2.14*size,flash*.66)
  aura(c,pos,1.06*size,flash,true)
  aura(c,pos,.33*size,q*q,true)
  for(const a of [-.71,.73]){
    for(const dir of [a,a+Math.PI]){
     needle(c,pos,dir,size*(1.20+u),size*.136,'#ff5c0a',flash*.63)
     needle(c,pos,dir,size*(1.34+u),size*.052,'#ffca47',flash*.98)
     needle(c,pos,dir,size*1.17,size*.026,'#fff9d5',flash)
    }
  }
  // The broken pressure ring is on the ground, not billboarded in screen space.
  const radius=(.33+1.74*(1-q*q*q))*(group?.84:1)
  for(let k=0;k<6;k++){
    const a=k*1.047+u*.47,b=a+.57+.46*hash(k)
    const pt=(j,d)=>{const v=a+(b-a)*j/12,r=radius+d*Math.sin(j*Math.PI/12);return P(3.83+Math.cos(v)*r,.04,.18+Math.sin(v)*r)}
    const outer=[],inner=[]
    for(let j=0;j<=12;j++){outer.push(pt(j,0));inner.unshift(pt(j,-.115*q))}
    patch(c,outer.concat(inner),'#ffb348',q*q*.95)
  }
  for(let k=0;k<(group?13:31);k++){
    const a=k*2.39996+hash(i)*3.4, dist=.82+hash(k+3)*1.52,lift=.28+hash(k+11)*1.44
    const point=f=>{
      const r=.08+dist*(1-(1-f)**2)
      return P(3.83+Math.cos(a)*r+f*.35,Math.max(.016,.19+lift*3.75*f*(.88-f)),.18+Math.sin(a)*r)
    }
    const front=point(u),tail=point(Math.max(0,u-.104))
    const v=Math.atan2(tail[1]-front[1],tail[0]-front[0])
    const len=Math.hypot(tail[0]-front[0],tail[1]-front[1])+.06*size
    const alpha=q*(.42+hash(k)*.8)
    needle(c,front,v,len,Math.max(.7,size*.024),'#ff6d14',alpha)
    needle(c,front,v,len*.71,Math.max(.5,size*.012),'#fff2a7',alpha)
    if(k%3===0)aura(c,front,.129*size,alpha*.68)
  }
 }
 c.restore()
}
