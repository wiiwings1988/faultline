// Offline orthographic study of local PLACEHOLDER_SC2 poses in model units.
import {Vector3} from 'three'
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {pose,base} from './reference.mjs'
import {writeFile} from 'node:fs/promises'
GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Avenir Next.ttc','Avenir')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
export const vec=(...a)=>new Vector3(...a)
export const stand=pose(),size=stand.box.getSize(vec()),origin=stand.box.getCenter(vec()),H=size.y
export const part=b=>/ForeArmR|Object02|Mesh01/.test(b)?1:/ForeArmL|Object03/.test(b)?2:/BackPack|Box10|Cylinder|Hose/.test(b)?3:/BoneArm|Shoulder/.test(b)?4:/Leg|Calf|Foot|Toe/.test(b)?5:/BoneHead|Bone06/.test(b)?6:0
export const palette=['#8293a0','#427ab2','#388f8b','#bf7a47','#91a8b4','#647887','#c8cfd2']
export const save=(c,path)=>writeFile(new URL(path,base),c.toBuffer('image/png'))
export function canvas(w,h,bg){
 const c=createCanvas(w,h),g=c.getContext('2d')
 if(bg){g.fillStyle=bg;g.fillRect(0,0,w,h)}
 return [c,g]
}
const lights=[vec(-.44,.74,.52).normalize(),vec(.8,.15,-.5).normalize()]
export function mesh(g,frame,x,y,px,az=0,el=0,opt={}){
 const {vertices,bones,indices}=frame,d=opt.center??origin
 const a=az*Math.PI/180,b=el*Math.PI/180
 const h=vec(Math.cos(a),0,-Math.sin(a)),u=vec(-Math.sin(b)*Math.sin(a),Math.cos(b),-Math.sin(b)*Math.cos(a)),z=vec(Math.cos(b)*Math.sin(a),Math.sin(b),Math.cos(b)*Math.cos(a))
 const project=(p)=>{const v=p.clone().sub(d);return [x+px*v.dot(h),y-px*v.dot(u),px*v.dot(z)]}
 const pts=vertices.map(project)
 const x0=Math.floor(Math.min(...pts.map(v=>v[0]))-2),y0=Math.floor(Math.min(...pts.map(v=>v[1]))-2)
 const w=Math.ceil(Math.max(...pts.map(v=>v[0]))-x0+3),ht=Math.ceil(Math.max(...pts.map(v=>v[1]))-y0+3)
 const [temp,tg]=canvas(w,ht)
 const data=tg.createImageData(w,ht),color=data.data
 const depth=new Float32Array(w*ht).fill(-1e6),keys=new Int32Array(w*ht).fill(-1)
 const groups=bones.map(part),rgb=(opt.colors??palette).map(str=>[1,3,5].map(k=>parseInt(str.slice(k,k+2),16)))
 const normals=[],fills=[]
 for(let i=0;i<indices.length;i+=3){
   let [l,m,n]=indices.subarray(i,i+3)
   const p=groups[l],q=groups[m],r=groups[n],which=q===r?q:p
   if(opt.only&&!opt.only.includes(which))continue
   const [ax,ay,az]=pts[l],[bx,by,bz]=pts[m],[cx,cy,cz]=pts[n]
   const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
   if(Math.abs(det)<.001)continue
   const normal=vertices[m].clone().sub(vertices[l]).cross(vertices[n].clone().sub(vertices[l])).normalize()
   const N=vec(normal.dot(h),normal.dot(u),normal.dot(z)); if(N.z<0)N.negate()
   const k=normals.length;normals.push(N)
   const diffuse=Math.max(0,N.dot(lights[0]))
   const rim=(1-N.z)**3
   const intensity=.54+.64*diffuse+.16*Math.max(0,N.dot(lights[1]))+.13*rim
   const sheen=26*Math.pow(Math.max(0,N.dot(vec(-.25,.42,.87))),10)+13*rim
   fills.push(rgb[which].map(c=>c*intensity+sheen))
   const Xmin=Math.floor(Math.min(ax,bx,cx)),Xmax=Math.ceil(Math.max(ax,bx,cx))
   const Ymin=Math.floor(Math.min(ay,by,cy)),Ymax=Math.ceil(Math.max(ay,by,cy))
   for(let v=Ymin;v<=Ymax;v++)for(let s=Xmin;s<=Xmax;s++){
    const f=((by-cy)*(s+.5-cx)+(cx-bx)*(v+.5-cy))/det
    const t=((cy-ay)*(s+.5-cx)+(ax-cx)*(v+.5-cy))/det
    const e=1-f-t
    if(Math.min(f,t,e)<-1e-6)continue
    const zd=az*f+bz*t+cz*e,j=(v-y0)*w+s-x0
    if(zd>depth[j]){depth[j]=zd;keys[j]=k}
   }
 }
 const ds=[-1,1,w,-w],reach=[3,7,15].map(s=>Math.max(1,Math.round(px*s/500)))
 for(let j=0;j<keys.length;j++){
   if(keys[j]<0)continue
   const k=keys[j],N=normals[k],c=fills[k]
   let ao=0,edge=0
   for(const di of ds){
    const id=keys[j+di]
    if(id!==k){
      const diff=id<0?1:1-N.dot(normals[id])
      edge=Math.max(edge,id<0?.62:Math.max(opt.wire?.29:0,Math.min(.46,diff*.68)))
    }
    for(const r of reach){
      const v=depth[j+di*r]-depth[j]
      if(v>r*1.1&&v<px*.27)ao+=.026
    }
   }
   for(let t=0;t<3;t++)color[j*4+t]=c[t]*(1-edge)*(1-ao)
   color[j*4+3]=255
 }
 tg.putImageData(data,0,0);g.drawImage(temp,x0,y0)
 return project
}
