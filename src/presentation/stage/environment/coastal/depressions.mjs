import * as T from 'three'
import {W,H,coastalTerrain,coastalWalkable,mapLayout} from '../../../../domain/shared.ts'
import {smooth,wave} from '../terrain/surface.ts'

// Outlines follow drainage between the pads, mineral seams and outcrops.
// Each pair is a world X,Z position at the ordinary high-water line.
const hollows=[
 // South-west landing ramp, broken lip and detached runnel.
 [[454,1375],[471,1357],[501,1353],[523,1360],[541,1347],[560,1334],
  [594,1336],[611,1349],[628,1350],[615,1362],[585,1367],[581,1378],
  [607,1390],[590,1399],[565,1397],[543,1412],[510,1405],[497,1390],[467,1389]],
 [[617,1406],[634,1393],[658,1395],[645,1408],[635,1406],[623,1415]],
 // Casting yard, with a spur towards the eastern stockpile.
 [[640,1267],[652,1248],[633,1225],[648,1207],[680,1208],[699,1216],
  [706,1206],[731,1209],[724,1224],[733,1237],[744,1253],
  [777,1259],[796,1253],[778,1271],[744,1270],[712,1296],[683,1299],
  [671,1284],[680,1273],[668,1264]],
 [[785,1148],[793,1128],[822,1121],[852,1133],[866,1155],[848,1153],
  [834,1143],[822,1155],[820,1170],[797,1164]],
 [[305,1349],[325,1340],[341,1349],[336,1361],[350,1376],[319,1375],[301,1362]],
 // A narrow runnel just in front of the ore, and one along the basalt toe.
 // Leave the horizontal ground between the apron and its main pool intact.
 [[261,1081],[270,1062],[290,1057],[313,1066],[328,1058],[346,1068],
  [330,1083],[311,1082],[294,1099],[268,1097]],
 [[577,970],[597,954],[646,940],[680,917],[704,923],[696,946],
  [662,959],[649,981],[622,975],[598,991],[571,984]],
 // Between the western bases and beside the northern loading area.
 [[322,800],[343,777],[365,775],[397,743],[427,745],[442,732],[457,737],
  [445,767],[423,774],[421,793],[393,805],[379,794],[348,812]],
 [[382,830],[401,817],[416,826],[410,842],[382,847]],
 [[740,865],[757,833],[753,807],[783,781],[798,787],[798,815],
  [821,829],[835,850],[817,864],[792,847],[774,865],[749,873]],
 [[579,644],[608,638],[617,622],[644,583],[663,586],[685,595],
  [714,589],[728,604],[694,627],[665,650],[627,666],[592,665]],
 [[605,389],[631,378],[658,391],[700,381],[741,405],[724,427],
  [689,420],[656,438],[628,427],[632,412]],
 [[461,182],[477,155],[514,153],[525,169],[561,177],[530,197],[510,188],[490,200]],
 // Inlet approaches. Leave the elevated decks and the central survey clear.
 [[864,661],[883,641],[919,647],[946,626],[966,633],[977,657],
  [962,682],[938,669],[909,690],[873,681]],
 [[955,1111],[972,1094],[989,1099],[995,1119],[1018,1134],
  [1014,1156],[983,1152],[975,1137],[951,1130]],
 [[1026,541],[1062,526],[1088,539],[1080,552],[1113,564],[1090,583],[1060,566],[1037,571]],
 [[1416,633],[1432,603],[1453,599],[1457,611],[1491,623],
  [1521,613],[1506,637],[1464,656],[1437,647]],
 // East bank has its own cuts and spill channels, not a mirror of the west.
 [[1554,810],[1551,773],[1574,746],[1603,749],[1620,739],[1630,765],
  [1600,779],[1592,799],[1574,793]],
 [[1614,1191],[1622,1168],[1648,1172],[1673,1144],[1697,1143],
  [1674,1184],[1647,1199],[1630,1219]],
 [[1751,957],[1777,929],[1816,939],[1839,920],[1855,927],[1840,953],
  [1809,969],[1788,962],[1774,980],[1753,973]],
 [[2019,811],[2038,776],[2069,777],[2082,789],[2108,768],[2143,766],
  [2128,799],[2098,804],[2101,826],[2074,835],[2057,813]],
 [[2190,896],[2226,874],[2244,881],[2247,895],[2227,901],[2216,923],[2199,920]],
 [[1947,638],[1969,611],[1994,606],[2012,631],[2049,633],[2073,656],
  [2050,672],[2018,664],[1991,679],[1968,668],[1979,647]],
 [[1770,397],[1801,366],[1813,372],[1818,391],[1855,398],[1827,411],[1789,412]],
 [[1977,1341],[2002,1345],[2021,1332],[2045,1335],[2054,1364],
  [2096,1371],[2109,1388],[2083,1401],[2057,1393],[2044,1407],
  [2007,1395],[1988,1372],[1964,1366]],
 [[2174,1403],[2183,1389],[2214,1385],[2212,1404],[2203,1415],[2181,1412]]
]

// A short quadratic fillet on both sides of each corner preserves the
// straight runs and re-entrant banks. Keep the authored footprint even
// where the most extreme point was the tip of a narrow inlet.
function roundedBank(outline){
 const bank=[],count=outline.length
 for(let i=0;i<count;i++){
  const before=outline[(i+count-1)%count],p=outline[i],after=outline[(i+1)%count]
  const ax=before[0]-p[0],az=before[1]-p[1],bx=after[0]-p[0],bz=after[1]-p[1]
  const a=Math.hypot(ax,az),b=Math.hypot(bx,bz)
  const trim=Math.min(13,.41*a,.41*b)
  for(let j=0;j<=4;j++){
   const t=j/4,u=trim*(1-t)**2/a,v=trim*t*t/b
   bank.push([p[0]+ax*u+bx*v,p[1]+az*u+bz*v])
  }
 }
 for(const axis of [0,1]){
  const original=outline.map(p=>p[axis]),rounded=bank.map(p=>p[axis])
  const min=Math.min(...original),low=Math.min(...rounded)
  const scale=(Math.max(...original)-min)/(Math.max(...rounded)-low)
  for(const p of bank)p[axis]=min+(p[axis]-low)*scale
 }
 return bank
}

// Distance to the nearest segment, signed by the path crossing parity.
// Keep the interior smooth even where two bays meet at a narrow neck.
function distance(ring,x,z){
 let inside=false,nearest=Infinity
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[j],b=ring[i],dx=b[0]-a[0],dz=b[1]-a[1]
  const u=x-a[0],v=z-a[1]
  if((a[1]>z)!==(b[1]>z)&&u<dx*v/dz)inside=!inside
  const t=Math.max(0,Math.min(1,(u*dx+v*dz)/(dx*dx+dz*dz)))
  nearest=Math.min(nearest,(u-t*dx)**2+(v-t*dz)**2)
 }
 return (inside?1:-1)*Math.sqrt(nearest)
}

export function bayDepressions(){
 const step=2,cols=W/step+1,rows=H/step+1,data=new Uint8Array(cols*rows)
 const map=mapLayout('coastal')
 const exclusions=[
  ...map.rocks.map(p=>[p.x,p.y,p.r-1]),
  ...map.ores.map(p=>[p.x,p.y,25]),
  ...map.starts.map(p=>[p.x,p.y,142]),
  ...map.relaySpots.map(p=>[p.x,p.y,48]),
  [map.turret.x,map.turret.y,46]
 ]
 const decks=[coastalTerrain.bridge,coastalTerrain.dyke]
 for(const outline of hollows){
  const ring=roundedBank(outline)
  const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1])
  const left=Math.min(...xs)-16,right=Math.max(...xs)+16
  const top=Math.min(...zs)-16,bottom=Math.max(...zs)+16
  const obstacles=exclusions.filter(([x,z,r])=>x+r>left&&x-r<right&&z+r>top&&z-r<bottom)
  const clear=coastalWalkable({x:(left+right)/2,y:(top+bottom)/2},Math.hypot(right-left,bottom-top)/2+6)
  for(let j=Math.ceil(top/step);j<=bottom/step;j++)for(let i=Math.ceil(left/step);i<=right/step;i++){
   const x=i*step,z=j*step
   if(!clear&&!coastalWalkable({x,y:z},6))continue
   const u=x*1000/W,v=z*800/H
   if(decks.some(d=>u>=d.x&&u<=d.x+d.w&&v>=d.y&&v<=d.y+d.h))continue
   const dx=8*(wave(457,x/32,z/29)-.5),dz=7*(wave(189,z/26,x/34)-.5)
   let d=distance(ring,x+dx,z+dz)+1.3*(wave(231,x/13,z/12)-.5)
   // Approach the front of the 131 x 109 foundation rather than cutting
   // off the entire reflection of the facade with a large circular gap.
   for(const p of map.bays)d=Math.min(d,Math.max(Math.abs(x-p.x)-70,Math.abs(z-p.y)-61))
   // Blend into the clearance boundary from the inside only.
   for(const [cx,cz,r] of obstacles){
    const limit=Math.hypot(x-cx,z-cz)-r-5
    d=Math.min(d,limit)-Math.max(0,6-Math.abs(d-limit))**2/24
   }
   if(d<=-5)continue
   const bed=smooth(-5,16,d)*(.81+.19*wave(395,x/41,z/32))
   const k=j*cols+i
   data[k]=Math.max(data[k],Math.round(255*bed))
  }
 }
 const texture=new T.DataTexture(data,cols,rows,T.RedFormat,T.UnsignedByteType)
 texture.wrapS=texture.wrapT=T.ClampToEdgeWrapping
 texture.minFilter=texture.magFilter=T.LinearFilter
 texture.needsUpdate=true
 return texture
}
