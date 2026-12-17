import * as T from 'three'
import {createWindUniforms,updateWindUniforms,windShader} from '../weather/wind-shader.mjs'
const source=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
const deformation=`${windShader}
attribute vec3 anchor;attribute vec2 leverage;attribute float vegetationKind;
vec3 environmentBend(vec3 p){
 float u=leverage.x,q=leverage.y,kind=vegetationKind,gust=envBase(anchor.xz),strength=clamp(gust/.78,0.,1.6);vec2 direction=envWind.xy,across=vec2(-direction.y,direction.x);
 if(kind<.5){
  float response=1.-exp(-max(0.,gust)*.9),bend=min(.72,.08*min(strength,1.)+.86*response);
  float flutter=strength*.055*sin(envTime*6.2+q-dot(anchor.xz,direction)*.047);
  vec2 recoil=envSpring(anchor.xz,0.);recoil/=1.+length(recoil)/.48;
  p.xz+=direction*(u*bend)+across*(u*flutter)+u*recoil;p.y-=u*(.18*bend+.42*bend*bend+.22*dot(recoil,recoil));
 }else{
  float spread=smoothstep(.025,.74,gust+.18*strength),reach=u*67.;
  float wave=envTime*7.5-u*12.8-dot(anchor.xz,direction)*.024+q*3.1;
  float flutter=(.63*sin(wave)+.37*sin(wave*1.71+q))*strength,fringe=u*u*sin(envTime*15.4-u*23.1+q*5.2)*strength;
  p.xz=anchor.xz+direction*(reach*(.1+.9*spread))+across*(u*(5.2+5.8*min(gust,1.5))*flutter+fringe*2.6);
  p.y=anchor.y-q*24.-reach*.45*(1.-spread)+u*(2.3*min(gust,1.5)+3.2*flutter)+fringe*2.1;
  vec2 recoil=envSpring(anchor.xz,1.);recoil/=1.+length(recoil)/.8;p.xz+=reach*.72*recoil;p.y+=u*3.5*dot(recoil,across);
 }
 return p;
}
`
class Builder {
 p=[];c=[];roots=[];levers=[];kinds=[];indices=[]
 vertex(p,c,anchor,lever,phase,kind){const i=this.p.length/3;this.p.push(...p);this.c.push(...c);this.roots.push(...anchor);this.levers.push(lever,phase);this.kinds.push(kind);return i}
 quad(a,b,c,d){this.indices.push(a,b,d,a,d,c)}
 geometry(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));g.setAttribute('anchor',new T.Float32BufferAttribute(this.roots,3));g.setAttribute('leverage',new T.Float32BufferAttribute(this.levers,2));g.setAttribute('vegetationKind',new T.Float32BufferAttribute(this.kinds,1));g.setIndex(this.indices);g.computeVertexNormals();return g}
}
function patchMaterial(material,uniforms){
 material.onBeforeCompile=shader=>{Object.assign(shader.uniforms,uniforms);shader.vertexShader=deformation+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=environmentBend(transformed);')}
 material.customProgramCacheKey=()=> 'environment-vegetation-03.5'
 return material
}
/** Actual ribbons, spikelets, torn cloth and metal masts. One bend for both passes. */
export class Vegetation {
 constructor(scene,wind,{width=2560,height=1664,rocks=[]}={}){
  this.wind=wind;this.root=new T.Group();this.root.name='environment.vegetation';scene.add(this.root);this.uniforms=createWindUniforms()
  const b=new Builder(),r=source(210713),tau=Math.PI*2
  const tuft=(x,z,size,bloom)=>{
   const count=Math.round(9+r()*10)
   for(let i=0;i<count;i++){
    const theta=r()*tau,dx=Math.cos(theta),dz=Math.sin(theta),spread=r()**.8,l=size*(.55+.68*r())*(1-.2*spread),w=.57+r()*.87,phase=r()*tau,tip=bloom&&i%6===0
    const col=new T.Color([0xd9b45e,0x96ac53,0xbed37a,0xebce7b,0x779546][i%5]),dark=new T.Color(0x2a371f),shade=.62+.52*r();let previous
    for(let j=0;j<=(tip?7:4);j++){
     const f=Math.min(1,j*.25),u=tip&&j>=5?(j-4)/3:0,h=l*(f*(1-.19*spread*f)+.29*u),lean=size*(.078+spread*.65)
     const x0=x+dx*(size*.42*spread+lean*f*f)+u*1.3,z0=z+dz*(size*.42*spread+lean*f*f),width=(tip?[.37,.45,.38,.32,.24,1.33,1.22,.09]:[.32,.8,.79,.47,.03])[j]*w
     const tone=tip&&j>4?new T.Color(j===7?0xffe9b2:0xdfb46d):dark.clone().lerp(col,f);tone.multiplyScalar(shade)
     const ends=[b.vertex([x0+dz*width,h,z0-dx*width],tone.toArray(),[x,0,z],l*(f*f+u*.4),phase,0),b.vertex([x0-dz*width,h,z0+dx*width],tone.toArray(),[x,0,z],l*(f*f+u*.4),phase,0)]
     if(previous)b.quad(previous[0],previous[1],ends[0],ends[1]);previous=ends
    }
   }
  }
  // Existing collision circles locate rock-side grass; never hide open lanes.
  for(const rock of rocks)for(let i=0;i<8;i++){const a=r()*tau,rad=rock.r+5+r()*13;tuft(rock.x+Math.cos(a)*rad,rock.y+Math.sin(a)*rad,10+r()*16,i%2===0)}
  for(let i=0;i<110;i++){const x=20+r()*(width-40),z=i%2?12+r()*12:height-24+r()*12;tuft(x,z,17+r()*18,true)}
  const flagPoints=[[width*.17,height-35],[width*.48,height-24],[width*.77,22],[width*.12,42],[width*.82,height-28],[width*.39,30]]
  const steel=new T.MeshStandardMaterial({color:0x514e45,roughness:.63,metalness:.58})
  this.mastGeometry=new T.CylinderGeometry(.85,1.6,70,8)
  flagPoints.forEach(([x,z],n)=>{
   const mast=new T.Mesh(this.mastGeometry,steel);mast.position.set(x,35,z);mast.castShadow=true;this.root.add(mast)
   const W=41,H=19,tone=new T.Color([0xc84b26,0xce552a,0xa34624][n%3]),random=source(21+n*7),rows=[]
   for(let j=0;j<=H;j++){
    const row=[],v=j/H
    for(let i=0;i<=W;i++){
     const u=i/W,a=1.09*Math.sin(v*29.4),droop=(5.1+.87*a)*Math.sin(u*Math.PI*.88),c=tone.clone().multiplyScalar(.75+.25*random())
     if(i<2)c.setHex(0xe7b577)
     const index=b.vertex([x+u*67,66*.963-v*24-droop+u*u*1.2*a,z-u*67*.235],c.toArray(),[x,66*.963,z],u,v,1);row.push(index)
     if(!i||!j)continue
     const tail=.805+.148*Math.sin(43*v+n)+.042*Math.sin(v*24)+.083*random()
     if(u>tail||((j===6||j===13||j===14)&&u>.51+.13*random())||Math.hypot((u-.7)/.052,(v-.59)/.085)<1||Math.hypot((u-.39)/.025,(v-.61)/.043)<1)continue
     b.quad(rows[j-1][i-1],rows[j-1][i],row[i-1],index)
    }
    rows.push(row)
   }
  })
  this.steel=steel;this.material=patchMaterial(new T.MeshStandardMaterial({vertexColors:true,roughness:.88,side:T.DoubleSide}),this.uniforms)
  this.mesh=new T.Mesh(b.geometry(),this.material);this.mesh.name='environment.grass-and-torn-flags';this.mesh.castShadow=this.mesh.receiveShadow=true;this.mesh.frustumCulled=false
  this.mesh.customDepthMaterial=patchMaterial(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide}),this.uniforms);this.root.add(this.mesh)
 }
 update(time,settings={}){this.wind.configure(settings);updateWindUniforms(this.uniforms,this.wind,time)}
 stats(){return {vertices:this.mesh.geometry.attributes.position.count,flags:6}}
 reset(){}
 dispose(){this.mesh.geometry.dispose();this.material.dispose();this.mesh.customDepthMaterial.dispose();this.mastGeometry.dispose();this.steel.dispose();this.root.removeFromParent();this.root.clear()}
}
