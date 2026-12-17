import * as T from 'three'
import {W,H,coastalTerrain,coastalToWorld,coastalWalkable,mapLayout} from '../../../../domain/shared.ts'
import {shoreline} from './geometry.mjs'
import {groundSnow} from '../terrain/snowpack.ts'
import {createWindUniforms,updateWindUniforms,windShader} from '../weather/wind-shader.mjs'
const random=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
const tau=Math.PI*2

// The 03.3 shore's segmented blades, seed heads and frayed cloth use the same
// supported spring in the colour and shadow pass; nothing moves its root.
const bend=`${windShader}
attribute vec3 shoreAnchor;attribute vec2 shoreLever;attribute float shoreKind,shoreScale;
varying float shoreType,shoreHeight;varying vec2 shoreChart;
vec3 coastalShoreBend(vec3 p){
 float u=shoreLever.x,q=shoreLever.y,scale=shoreScale,gust=envBase(shoreAnchor.xz),strength=clamp(gust/.78,0.,1.6);vec2 direction=envWind.xy,across=vec2(-direction.y,direction.x);
 if(shoreKind<.5){
  float response=1.-exp(-max(0.,gust)*.9),load=min(.72,.08*min(strength,1.)+.86*response),flutter=strength*.055*sin(envTime*6.2+q-dot(shoreAnchor.xz,direction)*.047);
  vec2 recoil=envSpring(shoreAnchor.xz,0.);recoil/=1.+length(recoil)/.48;
  p.xz+=direction*(u*load)+across*(u*flutter)+u*recoil;p.y-=u*(.18*load+.42*load*load+.22*dot(recoil,recoil));
 }else{
  float spread=smoothstep(.025,.74,gust+.18*strength),reach=u*67.*scale,clothLoad=min(gust,1.5);
  float wave=envTime*7.5-u*12.8-dot(shoreAnchor.xz,direction)*.024+q*3.1,flutter=(.63*sin(wave)+.37*sin(wave*1.71+q))*strength,fringe=u*u*sin(envTime*15.4-u*23.1+q*5.2)*strength;
  float a=1.09*sin(q*29.4),droop=(5.1+.87*a)*sin(u*3.141592654*.88)*scale;
  p.xz=shoreAnchor.xz+direction*reach*(.10+.90*spread)+across*scale*(u*(5.2+5.8*clothLoad)*flutter+fringe*2.6);
  p.y=shoreAnchor.y-q*24.*scale-droop+u*u*1.2*a*scale-reach*.45*(1.-spread)+scale*(u*(2.3*clothLoad+3.2*flutter)+fringe*2.1);
  vec2 recoil=envSpring(shoreAnchor.xz,1.);recoil/=1.+length(recoil)/.8;p.xz+=reach*.72*recoil;p.y+=u*3.5*dot(recoil,across)*scale;
 }
 return p;
}
`
class Builder {
 p=[];c=[];root=[];lever=[];kind=[];scale=[];ix=[]
 vertex(p,color,root,lever,kind=0,scale=1){const n=this.p.length/3;this.p.push(...p);this.c.push(...color);this.root.push(...root);this.lever.push(...lever);this.kind.push(kind);this.scale.push(scale);return n}
 quad(a,b,c,d){this.ix.push(a,b,d,a,d,c)}
 append(geometry,matrix,color){geometry.applyMatrix4(matrix);const p=geometry.attributes.position,index=geometry.index,offset=this.p.length/3;for(let i=0;i<p.count;i++)this.vertex([p.getX(i),p.getY(i),p.getZ(i)],color,[0,0,0],[0,0]);if(index)for(let i=0;i<index.count;i++)this.ix.push(offset+index.getX(i));else for(let i=0;i<p.count;i++)this.ix.push(offset+i);geometry.dispose()}
 geometry(dynamic=true){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));g.setIndex(this.ix);if(dynamic){g.setAttribute('shoreAnchor',new T.Float32BufferAttribute(this.root,3));g.setAttribute('shoreLever',new T.Float32BufferAttribute(this.lever,2));g.setAttribute('shoreKind',new T.Float32BufferAttribute(this.kind,1));g.setAttribute('shoreScale',new T.Float32BufferAttribute(this.scale,1))}g.computeVertexNormals();g.computeBoundingSphere();return g}
}
function deform(material,uniforms,colour=false){
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms)
  shader.vertexShader=bend+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nshoreType=shoreKind;shoreHeight=position.y-shoreAnchor.y;shoreChart=shoreLever;transformed=coastalShoreBend(transformed);')
  if(colour){
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float shoreType,shoreHeight;varying vec2 shoreChart;uniform float shoreArid;')
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    if(shoreType<.5){
     diffuseColor.rgb*=.72+smoothstep(.3,18.,shoreHeight)*.38;
     diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.23,.98,.61),shoreArid*.68);
    }else{
     float h=abs(shoreChart.y-.51),bar=abs(shoreChart.x+.30*h-.41);
     float edge=1.-smoothstep(.033,.053,bar);edge+=.86*(1.-smoothstep(.008,.026,abs(bar-.119)));
     float mark=clamp(edge,0.,1.)*smoothstep(.021,.144,h+.02)*(1.-smoothstep(.39,.41,h));
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.935,.676,.374),mark*.86);
     diffuseColor.rgb*=.90+.09*sin(shoreChart.x*141.+sin(shoreChart.y*233.));
    }
   `)
   shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)))*faceDirection;')
  }
 }
 material.customProgramCacheKey=()=> 'coastal.03.3.segmented-shore.'+colour
 return material
}
function isDeck(x,z,margin=14){
 const px=x/W*1000,pz=z/H*800
 return [coastalTerrain.bridge,coastalTerrain.dyke].some(r=>px>r.x-margin&&px<r.x+r.w+margin&&pz>r.y-margin&&pz<r.y+r.h+margin)
}
function clearOfSites(x,z){return !mapLayout('coastal').homes.concat(mapLayout('coastal').bays,mapLayout('coastal').starts).some(p=>Math.hypot(x-p.x,z-p.y)<112)}

/** 03.3 shore model construction, located by public shoreline/blocker data. */
export class CoastalShore {
 snowAnchors=[]
 constructor(root,wind){
  this.wind=wind;this.root=new T.Group();this.root.name='coastal.original-segmented-shore';root.add(this.root)
  this.uniforms={...createWindUniforms(),shoreArid:{value:0}}
  const b=new Builder(),solid=new Builder(),r=random(210713);let tufts=0,blades=0,flags=0
  const tuft=(x,z,size,bloom=true)=>{
   if(!coastalWalkable({x,y:z})||isDeck(x,z)||!clearOfSites(x,z))return
   this.snowAnchors.push({x,z,size})
   tufts++;const count=Math.round(11+r()*9),rootY=-.65
   for(let i=0;i<count;i++){
    blades++;const theta=r()*tau,dx=Math.cos(theta),dz=Math.sin(theta),spread=r()**.8,l=size*(.55+.68*r())*(1-.2*spread),width=(.57+r()*.87)*1.12,roll=theta+.8*r(),ax=Math.cos(roll)*width,az=Math.sin(roll)*width,phase=r()*tau,tip=bloom&&i%6===0
    const top=new T.Color([0xd9b45e,0x96ac53,0xbed37a,0xebce7b,0x779546][i%5]),bottom=new T.Color(0x2a371f),tone=.62+.52*r(),lean=size*(.078+spread*.65);let previous
    for(let j=0;j<=(tip?7:4);j++){
     const f=Math.min(1,j*.25),u=tip&&j>=5?(j-4)/3:0,x0=x+dx*(size*.42*spread+lean*f*f)+u*1.3,z0=z+dz*(size*.42*spread+lean*f*f),y0=rootY+l*(f*(1-.19*spread*f)+.29*u)
     const w=(tip?[.37,.45,.38,.32,.24,1.33,1.22,.09]:[.32,.8,.79,.47,.03])[j]
     const color=(tip&&j>4?new T.Color(j===7?0xffe9b2:0xdfb46d):bottom.clone().lerp(top,f)).multiplyScalar(tone).toArray(),lever=[l*(f*f+u*.4),phase]
     const ends=[b.vertex([x0+ax*w,y0,z0+az*w],color,[x,rootY,z],lever),b.vertex([x0-ax*w,y0,z0-az*w],color,[x,rootY,z],lever)]
     if(previous)b.quad(previous[0],previous[1],ends[0],ends[1]);previous=ends
    }
   }
  }
  const outline=shoreline()
  for(let i=0;i<outline.length;i++){
   const a=outline[i],c=outline[(i+1)%outline.length],dx=c.x-a.x,dz=c.y-a.y,length=Math.hypot(dx,dz),nx=-dz/length,nz=dx/length
   // Two uneven rows form a band, with small gaps and sparse back-growing tufts.
   for(let distance=r()*10;distance<length;distance+=7+r()*8){
    const t=distance/length,x=a.x+dx*t,z=a.y+dz*t
    for(let row=0;row<2;row++){
     if(row&&r()<.24)continue
     const inward=7+row*15+r()*9,side=(r()-.5)*7,X=x+nx*inward+dx/length*side,Z=z+nz*inward+dz/length*side
     tuft(X,Z,18+r()*14,row===0||r()>.4)
    }
   }
  }
  // Patchy rock-foot clusters preserve the old shore's second silhouette band.
  for(const rock of mapLayout('coastal').rocks)for(let j=0;j<11;j++){
   const a=j*tau/11+r()*.3,d=rock.r+6+r()*19
   tuft(rock.x+Math.cos(a)*d,rock.y+Math.sin(a)*d,14+r()*15,j%2===0)
  }
  const metal=new T.Color(0x514e45),oxide=new T.Color(0x865535),topMetal=new T.Color(0xbc8c5c),dark=new T.Color(0x23272b),q=new T.Quaternion(),axis=new T.Vector3(0,1,0)
  const tube=(x,y,z,top,bottom,h,n,color)=>solid.append(new T.CylinderGeometry(top,bottom,h,n),new T.Matrix4().makeTranslation(x,y,z),color.toArray())
  const rod=(a,c,radius,color)=>{const A=new T.Vector3(...a),C=new T.Vector3(...c),d=C.clone().sub(A),m=new T.Matrix4().compose(A.add(C).multiplyScalar(.5),q.setFromUnitVectors(axis,d.clone().normalize()),new T.Vector3(1,1,1));solid.append(new T.CylinderGeometry(radius,radius,d.length(),5),m,color.toArray())}
  const pennant=(x,z,s,n)=>{
   flags++;const top=66*s,seed=random(21+n*13),tone=new T.Color([0xc84b26,0xce552a,0xa34624,0xb14b2a][n%4]),holes=[[.71,.59,.05,.085],[.56,.83,.032,.067],[.66,.22,.023,.041],[.39,.61,.025,.043]]
   tube(x,top*.51,z,.84*s,1.5*s,top*1.03,7,metal);tube(x,4,z,2.6,4.2,9,8,dark)
   for(const f of [.18,.54,.66,.962,1.017])tube(x,f*top,z,1.6,1.8,1.8,7,f>.9?topMetal:oxide)
   for(const d of [-1,1]){rod([x+d*9,1,z],[x,23*s,z],.71,dark);rod([x,top*.61,z],[x+d*14,2,z+d*2],.245,metal)}
   let previous
   for(let j=0;j<=19;j++){
    const row=[],v=j/19
    for(let i=0;i<=41;i++){
     const u=i/41,a=1.09*Math.sin(v*29.4),u2=u+.028*Math.sin(v*12+n)*u**3,droop=(5.1+.87*a)*Math.sin(u*Math.PI*.88)
     const color=(i<2?new T.Color(0xe7b577):tone.clone()).multiplyScalar((j>0&&j<19?.92:.44)+.12*seed()).toArray()
     row.push(b.vertex([x+.5+u2*67*s,top*.963-v*24*s-droop*s+u*u*1.2*a*s,z-u*67*s*.235],color,[x,top*.963,z],[u,v],1,s))
     if(!i||!j)continue
     const tail=.805+.148*Math.sin(43*v+n)+.042*Math.sin(v*24)+.083*seed()
     if(u>tail||((j===6||j===13||j===14)&&u>.51+.13*seed())||holes.some(([a,c,w,h])=>Math.hypot((u-a)/w,(v-c)/h)<.85+.3*seed())||(j===19&&i>11&&seed()<.36))continue
     b.quad(previous[i-1],previous[i],row[i-1],row[i])
    }
    previous=row
   }
  }
  for(const [i,p]of mapLayout('coastal').rocks.entries()){
   if(i%2)continue
   const d=Math.hypot(W/2-p.x,H/2-p.y),x=p.x+(W/2-p.x)/d*(p.r+15),z=p.y+(H/2-p.y)/d*(p.r+15)
   if(coastalWalkable({x,y:z})&&!isDeck(x,z))pennant(x,z,.98+r()*.35,i)
  }
  this.material=deform(new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.88,metalness:.02}),this.uniforms,true)
  this.mesh=new T.Mesh(b.geometry(),this.material);this.mesh.name='coastal.03.3.grass-seedheads-frayed-flags';this.mesh.castShadow=this.mesh.receiveShadow=true;this.mesh.frustumCulled=false
  this.mesh.customDepthMaterial=deform(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide}),this.uniforms);this.root.add(this.mesh)
  this.metalMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.65,metalness:.58});this.masts=new T.Mesh(solid.geometry(false),this.metalMaterial);this.masts.castShadow=this.masts.receiveShadow=true;this.root.add(this.masts)
  this.counts={tufts,blades,flags,vertices:b.p.length/3,triangles:b.ix.length/3}
 }
 update(time,settings={}){
  this.root.visible=settings.vegetation!==false
  this.uniforms.shoreArid.value=settings.weather==='sand'?1:Math.min(1,groundSnow(settings))
  updateWindUniforms(this.uniforms,this.wind,time)
 }
 stats(){return {...this.counts}}
 dispose(){if(this.disposed)return;this.disposed=true;this.mesh.geometry.dispose();this.mesh.material.dispose();this.mesh.customDepthMaterial.dispose();this.masts.geometry.dispose();this.metalMaterial.dispose();this.root.removeFromParent();this.root.clear()}
}
