// Local drawing of the transverse triangle contacts in cp5-legs.mjs.
// The two suits use exactly the same sagittal cut and projection per column.
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'

const ink='#142e43',muted='#526b79',blue='#21598d',warm='#b26726',alert='#c13629'
const paper='#f1f2ef',tile='#fffef9',line='#b4c5cb'
const chinese={Stand:'待机',Walk:'跨步',Attack:'点射',Death:'倒地'}
const {max,min,round,abs}=Math
export async function makeBoard(report,out){
  GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
  GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Tech')
  const canvas=createCanvas(3000,1900),g=canvas.getContext('2d')
  const box=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)}
  function text(t,x,y,n=30,c=ink,align='left',weight=500,font='Han'){
    g.fillStyle=c;g.font=weight+' '+n+'px '+font;g.textAlign=align;g.textBaseline='middle';g.fillText(t,x,y)
  }
  const number=(t,x,y,n=28,c=ink,align='center',weight=500)=>text(t,x,y,n,c,align,weight,'Tech')
  function draw(x,y,X,Y,c=line,w=1.7,dash=[]){
    g.setLineDash(dash);g.lineWidth=w;g.strokeStyle=c;g.beginPath()
    g.moveTo(x,y);g.lineTo(X,Y);g.stroke();g.setLineDash([])
  }
  function mark(x,y){
    g.beginPath();g.arc(x,y,12,0,Math.PI*2);g.fillStyle='#fffefb'
    g.fill();g.strokeStyle=alert;g.lineWidth=3.5;g.stroke()
    g.beginPath();g.arc(x,y,5.2,0,Math.PI*2);g.fillStyle=alert;g.fill()
  }
  const w=521,h=342
  // Centre of each crop (anterior depth, axial distance from knee), mm.
  const windows=[[-146,40,1.47],[-124,347,1.06],[182,425,1.25],[185,425,1.25],[-116,259,1.36]]
  function drawCut(col,id){
    const d=report.sections[col],pose=d[id]
    const x0=194+col*551,y0=id==='B'?387:749
    const [z,t,scale]=windows[col]
    const cx=x0+w*.5,cy=y0+148
    const X=a=>cx+(a-z)*scale,Y=a=>cy+(a-t)*scale
    box(x0,y0,w,h,tile)
    g.save();g.beginPath();g.rect(x0,y0,w,h-56);g.clip()
    // Lines from every intersected triangle. Different line weights keep
    // the interior interfaces visible behind the two primary hard surfaces.
    for(const [layer,c,width] of [['liner','#a2a9ab',1.6],['rubber','#817b76',2.5],
      ['opposing',warm,5],['shin',blue,5]]){
      g.strokeStyle=c;g.lineWidth=width;g.lineCap='round'
      g.beginPath()
      for(const [[a,b],[u,v]] of pose[layer]){
        g.moveTo(X(a),Y(b))
        g.lineTo(X(u),Y(v))
      }
      g.stroke()
    }
    const pins=[]
    for(const {p:[a,b]} of pose.crossings){
      if(pins.every(p=>Math.hypot(a-p[0],b-p[1])*scale>20)){
        mark(X(a),Y(b));pins.push([a,b])
      }
    }
    const bar=scale*100,left=x0+21,top=y0+260
    box(left-5,top-16,bar+116,34,'#fffef9e8')
    draw(left,top,left+bar,top,ink,3)
    for(let x of [left,left+bar])draw(x,top-6,x,top+6,ink,2.5)
    number('100 mm',left+bar+16,top,21,muted,'left')
    g.restore()
    const y=y0+h-29
    draw(x0+18,y-27,x0+w-18,y-27,line,1.2)
    if(!pose.crossings.length)text('此切面未见硬甲交点',cx,y,26,muted,'center')
    else{
      const a=pose.crossings.map(q=>round(q.p[1])),lo=min(...a),hi=max(...a)
      text('交点距膝 '+(lo===hi?lo:lo+'–'+hi)+' mm',cx,y,26,ink,'center')
    }
  }
  function header(col,d){
    const x=194+col*551+w*.5
    const joint=(d.side==='L'?'左':'右')+(d.zone==='knee'?'膝后':'踝前')
    const t=round(d.t*1000)/1000
    const side=(d.side==='R'?d.x>0:d.x<0)?'内':'外'
    text(joint+'   /   '+chinese[d.key]+' '+t+' s',x,287,32,ink,'center',700)
    text((d.zone==='knee'?'屈膝 '+round(d.B2.kneeAngle)+'°':'靴底抬角 '+round(d.B2.toeAngle)+'°')+
      '   ·   轴心向'+side+' '+abs(d.x)+' mm',x,343,25,muted,'center')
  }
  box(0,0,3000,1900,paper)
  box(79,60,12,127,alert)
  const idle=report.summary.Stand.L.B2
  const newContact=idle.knee.hard.count>report.summary.Stand.L.B.knee.hard.count
  text(newContact?'B2 待机时左膝后新增硬甲相交，抬脚时前甲碰到靴面':'机枪兵 B2 膝后与靴面活动间隙复量',118,98,51,ink,'left',700)
  text('局部纵切，脚尖朝右。上下两行取同一时刻、同一切面。',119,171,29,muted)
  for(const [x,c,name] of [[1150,blue,'胫甲改形区'],[1430,warm,'大腿或靴甲'],[1720,'#899397','内层与软接头']]){
    draw(x,173,x+49,173,c,5)
    text(name,x+65,173,27,c===blue||c===warm?c:muted)
  }
  mark(2076,173);text('硬甲交点',2105,173,27,ink)
  number('MARINE   /   CP5',2920,90,34,blue,'right',700)
  text('膝踝活动审阅',2920,169,31,muted,'right')
  draw(80,231,2920,231,ink,3)
  for(let i=0;i<report.sections.length;i++){
    header(i,report.sections[i]);drawCut(i,'B');drawCut(i,'B2')
  }
  for(const [t,y] of [['12 B',550],['12 B2',915]])number(t,125,y,32,blue,'center',700)
  text('出现硬甲相交的姿势数',80,1164,37,ink,'left',700)
  text('12 B → B2（其中可外露的 B2 姿势数）',1869,1164,26,muted,'right')
  const cols=[205,446,748,1069,1393,1711]
  box(80,1218,1790,67,ink)
  for(const [i,t] of ['动作','每侧取姿','左膝后','右膝后','左踝前','右踝前'].entries())
    text(t,cols[i],1252,27,'#fafbf7','center',600)
  for(const [i,key] of Object.keys(report.summary).entries()){
    const rows=report.summary[key],y=1327+i*78
    if(i%2===0)box(80,y-40,1790,78,tile)
    text(chinese[key]+(i===3?' 前 1.8 s':''),cols[0],y,27,ink,'center',600)
    number(rows.L.B.count,cols[1],y,27,muted)
    for(const [j,[side,zone]] of [['L','knee'],['R','knee'],['L','ankle'],['R','ankle']].entries()){
      const data=rows[side],a=data.B[zone].hard.count,b=data.B2[zone].hard.count,n=data.B2[zone].visibleHard.count
      number(a+' → '+b+' ('+n+')',cols[j+2],y,26,b>a?alert:ink,'center',b>a?700:500)
    }
    draw(80,y+38,1870,y+38,line,1.3)
  }
  draw(1925,1145,1925,1598,line,1.8)
  text('需要分开处理的两处',1980,1164,37,ink,'left',700)
  text('膝后上缘',1980,1250,30,blue,'left',700)
  const band=idle.knee.hard.y?.map(round).join('–')
  text(band?'待机时左膝后出现交线，距膝约 '+band+' mm。':'待机未见左膝后硬甲交线。',1980,1303,30)
  text('先给膝后上缘留出间隙，再复核深屈膝时的后盖。',1980,1354,30)
  draw(1980,1401,2918,1401,line,1.6)
  text('靴面搭接',1980,1450,30,blue,'left',700)
  text(idle.ankle.hard.count&&!idle.ankle.visibleHard.count?
    '左踝待机时虽有相交，七个方向均被同腿挡住。':'靴面与前缘的搭接需独立检查遮挡。',1980,1502,30)
  text('跨步抬脚和点射时，需复核前沿内侧的活动余量。',1980,1554,30)
  draw(80,1642,2920,1642,ink,3)
  for(const [i,[word,msg]] of [
    ['取姿','两件模型共用原生动作，按 60 Hz 取样。仅比较同侧胫甲改形面与相邻硬甲，剔除共用膝盖、内芯和软接头。'],
    ['读图','圆点标记三角面交线穿过纵切面的位置，邻近点合并显示。距膝沿胫骨量取，不能当作穿入深度。靴底抬角以垂直胫骨的截面为零度。'],
    ['外露','交线中点向七个方向投射，至少一向未被同侧腿部挡住即记为可外露。未计全身遮挡，实际战场可见性待验。']
  ].entries()){
    text(word,80,1705+i*60,30,ink,'left',700)
    text(msg,236,1705+i*60,29,muted)
  }
  await writeFile(out+'/legs.png',canvas.toBuffer('image/png'))
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const out='output/Marine-12/CP5/legs'
  await makeBoard(JSON.parse(await readFile(out+'/report.json','utf8')),out)
}
