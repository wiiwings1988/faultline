// Shared brass orrery, now carrying the actual two-army miniature.
import * as T from 'three'
import {mesh,rod,disk,box,lightPaint} from './workshop.mjs'
import {buildMiniBattle} from './mini-battle.mjs'

const {PI,sin,cos}=Math
const TAU=2*PI
export const glassRadius=2.648
function at(parent,x=0,y=0,z=0) {
  const o=new T.Group()
  o.position.set(x,y,z)
  parent.add(o)
  return o
}
function polar(parent,r,a,y) {
  const o=at(parent,r*sin(a),y,r*cos(a))
  o.rotation.y=a
  return o
}
function hoop(g,m,r,t,y) {
  const o=mesh(g,new T.TorusGeometry(r,t,6,96),m,0,y,0)
  o.rotation.x=PI/2
  return o
}

// Two independent clockwork bands pass behind the fixed housings. The top
// bezel carries a compass and twelve enamel tabs instead of screen space UI.
function orrery(kit,g) {
  const bronze=kit.metal(0xb87031), bright=kit.metal(0xffc876)
  const black=kit.metal(0x253747), inset=kit.metal(0x1b202b), oak=kit.wood(0x763f28)
  const amber=lightPaint(0xff9a22,1.3), iceLine=lightPaint(0x25d8ff,3.1)
  kit.shade(g,0,.008,0,7.68,7.68,.85)
  const staticBase=at(g)
  for(const [mat,r,y,h,top] of [
    [black,3.045,.074,.146,3.025],[bronze,3.02,.155,.072,2.912],
    [inset,2.88,.383,.421,2.714],[oak,2.826,.609,.29,2.98],
    [bronze,2.91,.748,.122,3.061],[black,3.052,.824,.081,3.057],
    [bronze,3.066,.882,.066,3.058],[inset,3.042,.931,.053,3.018],
  ]) disk(staticBase,mat,0,y,0,r,h,top,96)
  for (const [m,r,y,t] of [[bronze,3.032,.045,.021],[bright,2.98,.177,.022],
    [amber,2.871,.22,.016],[bronze,2.836,.493,.052],[iceLine,3.057,.81,.019],
    [bright,3.049,.908,.019],[bronze,2.697,.963,.026],[bright,2.993,.955,.021],
    [iceLine,glassRadius,.964,.024]]) hoop(staticBase,m,r,t,y)
  for(let i=0;i<12;i++) {
    // Recessed panes behind the rotating teeth and their fixed brackets.
    const arc=new T.CylinderGeometry(2.878,2.878,.14,12,1,true,i*TAU/12+.074,TAU/12-.148)
    mesh(staticBase,arc,iceLine,0,.369,0)
    const pod=polar(staticBase,2.958,TAU*i/12,0)
    box(pod,black,0,.455,0,.344,.766,.368,.045)
    box(pod,bronze,0,.1,.061,.508,.181,.395,.042)
    box(pod,bright,0,.798,.06,.377,.118,.302,.026)
    box(pod,inset,0,.479,.182,.232,.439,.031,.014)
    for(const s of [-1,1]) {
      rod(pod,bright,[s*.121,.194,.21],[s*.121,.746,.21],.029,8)
      for(const y of [.125,.794]) rod(pod,black,[s*.121,y,.196],[s*.121,y,.272],.036,6)
    }
    for(let j=0;j<4;j++) box(pod,i%3===0?iceLine:amber,0,.348+j*.078,.204,.136,.029,.01)
    const marker=polar(staticBase,2.836,TAU*i/12,.981)
    const prime=i%3===0
    box(marker,bronze,0,0,0,prime ? .225 : .149,.068,prime ? .308 : .218,.018)
    box(marker,prime?iceLine:amber,0,.043,0,.086,.024,.086).rotation.y=PI/4
    for (let j=1;j<12;j++) {
      const tick=polar(staticBase,2.922,TAU*(i+j/12)/12,.963)
      box(tick,j%3===0?bright:bronze,0,0,0,.013,.014,j%3===0 ? .128 : .069)
    }
  }
  kit.batch(staticBase)
  const train=at(g), meridian=at(g)
  for(let i=0;i<108;i++) {
    const tab=polar(train,2.846,TAU*i/108,.348)
    box(tab,i%3===0?bright:bronze,0,0,0,.096,.175,.098)
    box(tab,black,0,0,.053,.04,.114,.012)
  }
  for(let i=0;i<36;i++){
    const marker=polar(meridian,2.739,i*TAU/36,.97)
    disk(marker,bronze,0,.001,0,.041,.019,.041,10)
    disk(marker,i%3===0?iceLine:bright,0,.015,0,.023,.012,.023,8)
  }
  for(const o of [train,meridian]){
    kit.batch(o)
    o.traverse(a=>{if(a.isMesh){a.userData.dynamic=true;a.castShadow=false}})
  }
  const lamp=new T.PointLight(0xb6eaff,4.5,5.3,2)
  lamp.position.set(0,2.95,.27)
  g.add(lamp)
  const halo=kit.glow(g,0,1.05,0,5.2,0x317cff,.02)
  return (t,projection)=>{
    train.rotation.y=.091*t
    meridian.rotation.y=-.046*t
    const pulse=sin(t*1.72)
    lamp.intensity=(7.2+.37*pulse)*projection
    halo.material.opacity=(.068+.008*pulse)*projection
  }
}

// Polar contour lines and moving crests on the surface of the projection lens.
function skySea(parent,time) {
  const material=new T.ShaderMaterial({
    uniforms:{time},vertexShader:`
      varying vec2 vP;
      void main(){
        vP=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 vP; uniform float time;
      float crest(float x, float width) {
        return 1.-smoothstep(0.,width+fwidth(x),abs(x));
      }
      void main() {
        vec2 p=vP;
        float r=length(p);
        float a=atan(p.y,p.x);
        float tide=time*.54;
        float wave=sin(dot(p,vec2(8.,4.))-tide)+.52*cos(13.*p.x+2.*sin(6.*p.y)+tide);
        float swells=sin(r*29.-1.7*tide+wave)*.5+.5;
        vec3 c=mix(vec3(.003,.036,.114),vec3(.014,.30,.422),swells*.37+.26*(1.-r));
        c+=vec3(.012,.217,.281)*pow(swells,8.);
        vec2 grid=abs(fract(p*9.+.5)-.5);
        float line=1.-smoothstep(0.,.021+fwidth(p.x)*8.,min(grid.x,grid.y));
        float ring=crest(r-.89,.004)+crest(r-.908,.002)+crest(r-.32,.003);
        float pulse=fract(.71+.187*time);
        float wake=crest(r-pulse,.009)*sin(pulse*3.14159);
        float marks=step(.78,cos(a*72.+time*.5))*smoothstep(.91,.94,r)*(1.-smoothstep(.965,.98,r));
        float crossRay=pow(max(0.,cos(8.*a)),32.)*smoothstep(.1,.5,r)*(1.-smoothstep(.65,.91,r));
        c+=vec3(.038,.748,1.2)*(.11*line+.54*ring+.36*wake+.68*marks+.27*crossRay);
        c+=vec3(.021,.86,1.25)*exp(-r*r*6.);
        gl_FragColor=vec4(c*1.77,1.);
      }`})
  const sea=mesh(parent,new T.CircleGeometry(2.649,112),material,0,.967,0)
  sea.rotation.x=-PI/2
  sea.castShadow=sea.receiveShadow=false
  sea.userData.dynamic=true
}

// Three also traverses hidden groups during updateMatrixWorld. While the
// real field covers the shelf its hidden skeletons have no visible pose.
class Miniature extends T.Group{
  updateMatrixWorld(force){
    if(this.visible)super.updateMatrixWorld(force)
  }
}
// Keep the full silhouettes and ground contacts during the circular reveal.
export function buildAtlas(kit){
  const root=at(kit.stage)
  root.name='Central table'
  const time={value:0}
  const gears=orrery(kit,root)
  skySea(root,time)
  const display=new Miniature()
  display.position.y=.974
  root.add(display)
  display.name='Miniature • peninsula defense'
  const battle=buildMiniBattle(kit,display)
  let amount=1,last=0,energy=1
  return {
    root,accept:battle.accept,warm:battle.warm,
    get energy(){return energy},
    update(t){
      time.value=t
      energy=amount*(1+.05*sin(1.72*t))
      gears(t,amount)
      const dt=last?Math.min(.09,Math.max(0,t-last)):0
      last=t
      if(display.visible)battle.update(t,dt)
    },
    setProjection(value){
      amount=value
      display.visible=value>0
    }
  }
}
