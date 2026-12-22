import * as T from 'three'
import {W,H,coastalTerrain,coastalToWorld,mapLayout,coastalWalkable} from '../../../../domain/shared.ts'
import {landingPadGeometry,bridgeDeckGeometry} from './landing-pad.mjs'
import {wetDeck} from '../wet-film.mjs'

function mesh(root,geometry,material,x,y,z){const m=new T.Mesh(geometry,material);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;root.add(m);return m}
function box(root,material,x,y,z,w,h,d){return mesh(root,new T.BoxGeometry(w,h,d),material,x,y,z)}
function rod(root,material,a,b,r=2){const p=new T.Vector3(...a),q=new T.Vector3(...b),delta=q.clone().sub(p);const m=mesh(root,new T.CylinderGeometry(r,r,delta.length(),8),material,...p.add(q).multiplyScalar(.5).toArray());m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());return m}
function label(root,text,x,y,z){
 const canvas=document.createElement('canvas');canvas.width=384;canvas.height=64;const ctx=canvas.getContext('2d')
 ctx.fillStyle='#132126db';ctx.fillRect(0,4,384,55);ctx.fillStyle='#e0cc95';ctx.fillRect(0,4,4,55);ctx.font='600 24px "Hiragino Sans GB",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,194,32)
 const map=new T.CanvasTexture(canvas),s=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthTest:true,depthWrite:false}));s.position.set(x,y,z);s.scale.set(142,23.7,1);root.add(s);return s
}
/** Public map landmarks only. Real buildings, ores and units come from Actors. */
export function createLandmarks(root,mats){
 const group=new T.Group();group.name='coastal.public-landmarks';root.add(group)
 const p=coastalToWorld(coastalTerrain.boss.x,coastalTerrain.boss.y)
 const survey=new T.MeshBasicMaterial({color:0x9b814d,transparent:true,opacity:.23,depthWrite:false})
 const ring=mesh(group,new T.RingGeometry(151,152.4,96).rotateX(-Math.PI/2),survey,p.x,.08,p.y);ring.castShadow=false
 for(let i=0;i<8;i++){const a=i*Math.PI/4;box(group,mats.ochre,p.x+Math.cos(a)*155,.12,p.y+Math.sin(a)*155,3,.18,10)}
 // No invented creature model. A subtle survey boundary identifies the
 // reserved encounter area until its actual unit and rules are introduced.
 label(group,'采坑 · 中立目标预留',p.x,15,p.y-152)
 coastalTerrain.camps.forEach((q,i)=>{const c=coastalToWorld(q.x,q.y),m=mesh(group,new T.RingGeometry(9,10.5,20).rotateX(-Math.PI/2),survey,c.x,.08,c.y);m.name='coastal.camp-marker-'+i;m.castShadow=false})
 const pump=coastalToWorld(coastalTerrain.pump.x,coastalTerrain.pump.y)
 box(group,mats.steel,pump.x,-.12,pump.y,35,.2,25)
 for(let j=0;j<3;j++)box(group,mats.ochre,pump.x-11+j*11,.11,pump.y,5,.2,19)
 return group
}
export function addBasePads(root,mats){
 const geo=landingPadGeometry(),mat=wetDeck(new T.MeshStandardMaterial({vertexColors:true,roughness:.73,metalness:.22,side:T.DoubleSide}),mats.uniforms)
 for(const site of coastalTerrain.bases){
  const p=coastalToWorld(site.x,site.y),pad=mesh(root,geo,mat,p.x,0,p.y)
  pad.name='coastal.original-03-3-landing-apron-'+site.id;pad.castShadow=false
 }
 return mat
}
export function addCrossings(root,mats){
 const bridge=coastalTerrain.bridge,origin=coastalToWorld(bridge.x,bridge.y),p={x:origin.x+72,y:origin.y},w=bridge.w*W/1000-144,d=bridge.h*H/800
 const deck=mats.bridge.clone();deck.color.setHex(0xffffff);deck.vertexColors=true;deck.side=T.DoubleSide;deck.onBeforeCompile=mats.bridge.onBeforeCompile;deck.customProgramCacheKey=()=> 'coastal.03.3.forged-deck'
 wetDeck(deck,mats.uniforms)
 const b=mesh(root,bridgeDeckGeometry(w,d),deck,p.x+w/2,0,p.y+d/2);b.name='coastal.permanent-wide-bridge'
 // Deck joints, low side bearings and piers below the rules' Y=0 surface.
 for(let x=14;x<w;x+=76)box(root,mats.steel,p.x+x,.08,p.y+d/2,1.2,.08,d-10)
 for(const x of [.18,.5,.82]){
  box(root,mats.steel,p.x+w*x,-15,p.y+d/2,11,19,d+10)
  for(const z of [.18,.82])box(root,mats.concrete,p.x+w*x,-42,p.y+d*z,22,68,22)
 }
 for(const z of [p.y-7,p.y+d+7])for(let x=45;x<w-30;x+=62){
  const X=p.x+x
  if(coastalWalkable({x:X,y:z}))continue
  box(root,mats.steel,X,5,z,5,10,4)
  box(root,mats.rail,X+22,8,z,45,3,3)
 }
 for(const z of [p.y+2,p.y+d-2]){
  rod(root,mats.ochre,[p.x+18,-16,z],[p.x+w-18,-16,z],5.5)
  for(let x=44;x<w-40;x+=70){
   const X=p.x+x
   if(coastalWalkable({x:X,y:z+(z<p.y+d*.5?-12:12)}))continue
   rod(root,mats.steel,[X,-8,z],[X+58,-32,z],2.1)
   rod(root,mats.steel,[X,-32,z],[X+58,-8,z],2.1)
   box(root,mats.ochre,X,.13,z+(z<p.y+d*.5?7:-7),29,.15,4)
  }
 }
 // The sea dyke is an earth embankment with one engineered channel span.
 // The public road remains unchanged; the old kilometre-long steel slab was
 // a visual artefact over ordinary land on both sides of this opening.
 const r=coastalTerrain.dyke,a=coastalToWorld(r.x,r.y),dh=r.h*H/800
 const left=W*.465,right=W*.535,span=right-left,mid=(left+right)/2
 const dyke=mesh(root,bridgeDeckGeometry(span,dh),deck,mid,0,a.y+dh/2);dyke.name='coastal.permanent-dyke-and-culvert'
 for(const x of [left+15,right-15]){
  box(root,mats.concrete,x,-29,a.y+dh/2,28,58,dh+14)
  box(root,mats.ochre,x,-10,a.y+dh/2,8,10,dh+18)
 }
 for(const z of [a.y-5,a.y+dh+5]){
  rod(root,mats.steel,[left,-7,z],[right,-7,z],3.2)
  for(let x=left+9;x<right;x+=23){box(root,mats.steel,x,5,z,2,10,3);rod(root,mats.rail,[x,9,z],[Math.min(x+23,right),9,z],1)}
 }
 for(let x=left+25;x<right-20;x+=39)box(root,mats.steel,x,.03,a.y+dh/2,1,.06,dh-8)
}
export function addIndustrialDecor(root,mats,rockHeightAt=(x,z)=>0){
 const decor=new T.Group();decor.name='coastal.industrial-coast';root.add(decor)
 const map=mapLayout('coastal')
 // Footings stay inside the public blocked disks; no hidden ground footprint.
 for(const index of [0,1,2,3]){
  const rock=map.rocks[index];if(!rock)continue
  const first=decor.children.length
  const x=rock.x,z=rock.y,base=rockHeightAt(x,z),h=base+44+index*9
  box(decor,mats.steel,x,base+6,z,20,12,18)
  for(const s of [-1,1])rod(decor,mats.ochre,[x+s*9,base+6,z-8],[x+s*6,h,z+3],1.4)
  rod(decor,mats.steel,[x-6,h,z+3],[x+6,h,z+3],1.2)
  const lamp=mesh(decor,new T.CylinderGeometry(4.2,5,10,8),new T.MeshStandardMaterial({color:0xc9984d,emissive:0xff8c24,emissiveIntensity:1.2}),x,h+2,z+3);lamp.castShadow=false
  for(let i=first;i<decor.children.length;i++)decor.children[i].userData.rockAnchor=rock
 }
 for(const [i,sign]of [[2,-1],[3,1]]){
  const rock=map.rocks[i];if(!rock)continue
  const first=decor.children.length
  const x=rock.x,z=rock.y,base=rockHeightAt(x,z)
  for(const s of [-1,1])rod(decor,mats.steel,[x+s*7,base,z-6],[x+s*7,base+6,z-6],2)
  box(decor,mats.ochre,x,base+21,z,21,38,23)
  rod(decor,mats.ochre,[x,base+41,z],[x+sign*96,base+82,z+25],3.5)
  rod(decor,mats.steel,[x,base+41,z],[x+sign*89,base+80,z+25],1)
  rod(decor,mats.steel,[x+sign*89,base+80,z+25],[x+sign*89,base+23,z+25],.7)
  mesh(decor,new T.TorusGeometry(5,.7,5,14),mats.ochre,x+sign*89,base+21,z+25)
  for(let k=first;k<decor.children.length;k++)decor.children[k].userData.rockAnchor=rock
 }
 const outlet=coastalTerrain.outlet,q=coastalToWorld(outlet.x,outlet.y)
 // Utility mains run along rejected channel walls, below the playable ledge.
 for(const s of [-1,1]){
  const x=q.x+(s>0?outlet.w*W/1000+5:-5)
  rod(decor,mats.ochre,[x,-21,q.y+5],[x,-21,H-100],7)
  for(let z=q.y+18;z<H-100;z+=65)box(decor,mats.steel,x,-28,z,18,17,5)
 }
 return decor
}
