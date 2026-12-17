// Reproduce the Environment-03.3 Forge and apron, with a coastal bridge assembly.
import {readFile,writeFile} from 'node:fs/promises'
const forge=await readFile('tmp/hud-sketch/operations2/lib/art/forge.js','utf8')
const basin=await readFile('tmp/hud-sketch/operations2/lib/art/basin.js','utf8')
const pad=basin.slice(basin.indexOf('function makePad()'))
const source=`import * as T from 'three'
// Original 03.3 Forge/makePad. Regenerate with import-structures.mjs.
${forge}
${pad}
function forgeGeometry(b,origin=[0,0,0]){
 const p=[],n=[],c=[];
 for(let i=0;i<b.vertices.length;i+=11){
  p.push(b.vertices[i]-origin[0],b.vertices[i+1]-origin[1],b.vertices[i+2]-origin[2]);
  n.push(...b.vertices.slice(i+3,i+6));
  const color=new T.Color().setRGB(...b.vertices.slice(i+6,i+9),T.SRGBColorSpace);c.push(color.r,color.g,color.b);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('normal',new T.Float32BufferAttribute(n,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setIndex(b.indices);g.computeBoundingSphere();return g;
}
export function landingPadGeometry(){return forgeGeometry(makePad(),[333,.10,25])}
export function bridgeDeckGeometry(width,depth){
 const b=new Forge(),r=rng(8263),nx=Math.ceil(width/47),nz=4,dx=width/nx,dz=depth/nz;
 // Rolled modules, bevelled load-bearing edges, recessed joints and bolt heads.
 for(let x=0;x<nx;x++)for(let z=0;z<nz;z++){
  const X=-width/2+(x+.5)*dx,Z=-depth/2+(z+.5)*dz;
  b.box(X,-2.5,Z,dx-.65,5,dz-.55,['#485563','#515c68','#434f5a'][floor(r()*3)],.68,0);
  for(const a of [-1,1])for(const d of [-1,1])b.cyl(X+a*(dx*.5-3.1),-.02,Z+d*(dz*.5-3.2),.72,.88,.35,6,'#8a8a7d',2);
  if(z===0||z===nz-1){
   b.box(X,.12,Z+(z===0?-1:1)*(dz*.5-5),dx*.68,.22,1.8,x%3===0?'#b28b46':'#8f783e',.09);
   for(let j=0;j<4;j++)b.box(X+dx*.37+j*.63,-.03,Z, .34,.19,16,'#17232b',.05);
  }
 }
 for(const z of [-depth/2,depth/2]){
  b.box(0,-4,z,width,10,5,'#25323f',.8,2);
  for(let x=-width/2+23;x<width/2;x+=47)b.box(x,-1,z,5,4,9,'#756b4e',.5);
 }
 b.box(0,-2,0,width-5,2,1.2,'#1c2834',.3);
 return forgeGeometry(b);
}
`
await writeFile('src/presentation/stage/environment/coastal/landing-pad.mjs',source)
console.log('Imported original Forge/apron and assembled coastal load-bearing deck')
