// Orthographic drafting for the 01J review, dimensions in thousandths of H.
// The same landmarks drive every plate. No meshes, skinning or game inputs.
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {writeFile} from 'node:fs/promises'
GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
const dir=new URL('../../../../docs/units/sc2_reaper/',import.meta.url)
const W=3000,H=2060
const ink='#0e1723',black='#08121d',text='#edf4fb',grey='#a8bdcc',grid='#1a2938',rule='#40576b'
const mint='#5bdece',gold='#ffc074',silver='#d5cec2',steel='#99958e',dark='#414953',brass='#b8814c'
const tau=Math.PI*2,rad=tau/360
const sides=[-1,1],add=([x,y,z],[a,b,c])=>[x+a,y+b,z+c],mul=(p,k)=>p.map(v=>v*k)
const towards=(a,b,k)=>add(mul(a,1-k),mul(b,k))
const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0)
const unit=v=>mul(v,1/Math.hypot(...v))
function fold(a,b,L1,L2,pole){
  const v=add(b,mul(a,-1)),len=Math.hypot(...v),axis=unit(v)
  const across=unit(add(pole,mul(axis,-dot(axis,pole))))
  const d=(len*len+L1*L1-L2*L2)/(2*len)
  return add(add(a,mul(axis,d)),mul(across,Math.sqrt(L1*L1-d*d)))
}
function frame(s,upper,open){
  const root=[s*40,upper?800:705,-123]
  const center=open?[s*320,upper?868:570,upper?-104:-157]:[s*(upper?159:135),upper?765:501,-201]
  const hinge=open?[s*(upper?490:433),upper?1075:611,upper?-150:-157]:[s*(upper?282:250),upper?879:515,upper?-265:-201-Math.sqrt(1449)]
  const r=upper?140:105,pivot=add(center,[-s*r,0,0]),back=add(center,[s*r,0,0])
  const elbow=upper?fold(root,pivot,80,90,[s*.25,1,0]):fold(root,pivot,111,118,[s,-.2,-.3])
  const aux=upper?fold(back,hinge,105,112,[s,0,0]):towards(back,hinge,.5)
  return {root,elbow,pivot,center,r,back,aux,hinge}
}
let page,g
function label(t,x,y,sz=31,c=text,align='left',font='Han',w=400){
  g.font=w+' '+sz+'px '+font;g.fillStyle=c;g.textAlign=align;g.textBaseline='middle';g.fillText(t,x,y)
}
function line(p,c,w=1,d=[]){
  g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y))
  g.lineJoin='round';g.lineCap='round';g.strokeStyle=c;g.lineWidth=w;g.setLineDash(d);g.stroke();g.setLineDash([])
}
function polygon(p,c,e=black,w=1.6){
  g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y))
  g.closePath();g.fillStyle=c;g.fill()
  if(w){g.strokeStyle=e;g.lineWidth=w;g.stroke()}
}
function circle([x,y],r,c,e=black,w=1.5){
  g.beginPath();g.arc(x,y,r,0,tau);g.fillStyle=c;g.fill()
  if(w){g.strokeStyle=e;g.lineWidth=w;g.stroke()}
}
function plate(n,title,desc){
  page=createCanvas(W,H);g=page.getContext('2d')
  g.fillStyle=ink;g.fillRect(0,0,W,H)
  line([[92,68],[151,68]],mint,7)
  label('断层前线    /    死神    /    01J    +    四翼猎鹰',187,68,30,grey)
  label('V  /  0'+n,2908,68,34,gold,'right','Mono')
  label(title,90,152,70,text,'left','Han',700)
  label(desc,2908,158,33,grey,'right')
  for(const y of [228,1924])line([[90,y],[2910,y]],rule,2)
}
async function save(name,note){
  label(note,90,1984,29,grey)
  label('01H   /   82%     +     01J',2910,1984,30,text,'right','Mono')
  await writeFile(new URL('Reaper-01J-'+name+'.png',dir),page.toBuffer('image/png'))
}
// X is to the wearer's left, Y up, Z forward. All dimensions refer to
// the centerline of the pilot, even when the spread wings are asymmetric.
function project(cx,cy,k,az,el,h){
  const a=az*rad,b=el*rad,C=Math.cos(a),S=Math.sin(a),U=Math.cos(b),V=Math.sin(b)
  return ([x,y,z])=>[cx+k*(C*x-S*z),cy+k*((S*x+C*z)*V-(y-h)*U),(S*x+C*z)*U+(y-h)*V]
}
function draw(cx,cy,k,az,el,{open=false,naked=false,axes=false,team='#196cff',attack=false,h=500,turn=0,tilt=0,step=false}={}){
  const P=project(cx,cy,k,az,el,h)
  const cos=Math.cos(turn*rad),sin=Math.sin(turn*rad)
  const pitch=Math.cos(tilt*rad),lean=Math.sin(tilt*rad)
  const point=([x,y,z])=>{
    const a=(y-550)*pitch-z*lean,b=z*pitch+(y-550)*lean
    return P([x*cos-a*sin,550+x*sin+a*cos,b])
  }
  const layers=[],over=[],lw=Math.max(.7,3.1*k)
  const later=(p,fn,offset=0)=>layers.push([point(p)[2]+offset,fn])
  function beam(a,b,r,col=steel,r2=r,offset=0){
    later(towards(a,b,.5),()=>{
      const A=point(a),B=point(b),ang=Math.atan2(B[1]-A[1],B[0]-A[0])
      function edge(t,s){const [x,y]=towards(A,B,t),u=(r*(1-t)+r2*t)*s*k;return [x-u*Math.sin(ang),y+u*Math.cos(ang)]}
      polygon([edge(0,.68),edge(.12,1),edge(.81,1),edge(1,.64),edge(1,-.64),edge(.81,-1),edge(.12,-1),edge(0,-.68)],col,black,lw)
      polygon([edge(.06,.82),edge(.8,.95),edge(1,.57),edge(1,0),edge(.55,.38),edge(.2,.25)],'#15202c68',null,0)
      line([edge(.14,-.78),edge(.8,-.78)],'#fff5e892',lw*.8)
    },offset)
  }
  function bolt(a,r,col=brass){
    later(a,()=>{const A=point(a);circle(A,r*k,col,black,lw);circle(A,r*k*.46,dark,black,lw*.55)},r*.6)
  }
  // Octagonal, tapered sections. Each section is a two-dimensional drafting
  // outline. Visible panels are sorted by their depth for each projection.
  function shell(x,z,sections,col=steel){
    const band=([y,r,s,dz=0,dx=0])=>[[-.64,-1],[.64,-1],[1,-.56],[1,.56],[.64,1],[-.64,1],[-1,.56],[-1,-.56]].map(([u,v])=>[x+u*r+dx,y,z+v*s+dz])
    const loops=sections.map(band)
    const drawPanel=(p,tone)=>{
      const pts=p.map(point)
      const depth=pts.reduce((a,q)=>a+q[2]/pts.length,0)
      layers.push([depth,()=>{polygon(pts,col,black,lw*.65);if(tone)polygon(pts,tone,null,0)}])
    }
    drawPanel(loops[0],'#1622356a')
    drawPanel(loops.at(-1),'#fffcee44')
    for(let i=1;i<loops.length;i++)for(let j=0;j<8;j++){
      const a=loops[i-1],b=loops[i],n=(j+1)%8
      drawPanel([a[j],a[n],b[n],b[j]],['#101b2d35','#fffced22','#17243040','#fdf9f130','','#09142633','#1e243444','#ffffff23'][j])
    }
  }
  const slab=(x,y,z,w,h,d,c)=>shell(x,z,[[y-h*.5,w*.47,d*.47],[y+h*.5,w*.5,d*.5]],c)
  const spine=[[0,497,0],[0,672,0],[0,800,0],[0,926,10]]
  over.push(spine)
  shell(0,0,[[446,88,65],[509,100,76],[645,80,60],[810,137,82],[840,89,57]],dark)
  for(let i=0;i<3;i++)slab(0,576+46*i,48,110,36,47,steel)
  shell(0,0,[[692,86,79],[758,130,100],[818,112,83],[843,70,66]],silver)
  slab(0,550,0,214,43,156,steel);slab(0,551,80,62,36,13,silver)
  slab(54,786,95,39,12,8,'#ffab25')
  slab(0,717,-91,85,266,45,dark)
  for(let i=0;i<5;i++)slab(0,610+i*50,-119,62,43,19,silver)
  shell(0,10,[[828,40,40],[905,47,46]],dark)
  shell(0,12,[[853,37,50,19],[897,60,70],[948,65,70],[986,49,52],[1000,27,30]],steel)
  slab(0,923,81,108,37,25,black)
  for(const s of sides){
    beam([0,916,101],[s*49,929,91],6,'#ffad22',8)
    beam([0,942,91],[s*54,961,65],12,silver,14)
    bolt([s*62,920,6],21,brass)
    for(const y of [705,800])bolt([s*40,y,-123],12,brass)
    const shoulder=[s*135,798,0],elbow=[s*200,624,-16],wrist=[s*220,529,9],grip=[s*222,488,20]
    over.push([spine[2],shoulder,elbow,wrist,grip])
    beam(shoulder,elbow,41,dark,36);bolt(elbow,38,dark)
    beam(towards(shoulder,elbow,.41),towards(shoulder,elbow,.64),46,steel,43)
    shell(144*s,0,[[748,52,65],[808,58,73],[849,34,50,-4,-14*s]],silver)
    beam(elbow,wrist,50,steel,35);beam(towards(elbow,wrist,.75),wrist,41,silver,36)
    beam(wrist,grip,35,dark,29)
    beam([s*221,504,3],[s*225,483,66],18,dark)
    beam([s*224,505,64],[s*234,355,72],27,steel,21)
    beam([s*234,380,72],[s*234,353,72],22,silver)
    slab(s*225,439,99,9,44,12,'#e59932')
    const hip=[s*66,498,0],knee=[s*87,316,14],ankle=[s*95,87,0]
    if(step){
      const bent=s<0?44:9
      knee[1]=498-182*Math.cos(bent*rad);knee[2]=182*Math.sin(bent*rad)
      ankle[1]=knee[1]-222*Math.cos(35*rad);ankle[2]=knee[2]-222*Math.sin(35*rad)
    }
    over.push([spine[0],hip,knee,ankle])
    beam(hip,knee,63,dark,40);beam(towards(hip,knee,.09),towards(hip,knee,.73),71,steel,57)
    beam(towards(hip,knee,.56),towards(hip,knee,.78),63,silver,57)
    bolt(knee,44,dark);slab(knee[0],knee[1],knee[2]+33,81,72,48,silver)
    beam(knee,ankle,28,dark,28,-20)
    beam(towards(knee,ankle,.16),towards(knee,ankle,.43),55,steel,44)
    for(let q=.47;q<.81;q+=.106)beam(towards(knee,ankle,q),towards(knee,ankle,q+.071),35,brass,35,6)
    const [x,y,z]=ankle
    shell(x,z,[[y-87,53,111,36],[y-63,53,111,36]],dark)
    shell(x,z,[[y-61,53,109,35],[y-27,48,92,35],[y+9,40,50],[y+30,48,46]],silver)
    bolt([x+43*s,y,-5],23,brass)
  }
  const kd8=[[-103,548,70],[-134,454,89]]
  beam(...kd8,24,dark)
  for(const t of [.27,.6])beam(towards(...kd8,t),towards(...kd8,t+.17),25,'#ff8e19',25,9)
  function ring(center,r,angle,empty=false,pod=false){
    const d=pod?26:r===105?30:36
    const a=angle*rad,co=Math.cos(a),si=Math.sin(a)
    const uv=(u,v,b)=>add(center,[u,v*co+b*si,-v*si+b*co])
    const polar=(t,w,b)=>point(uv(w*Math.cos(t),w*Math.sin(t),b))
    const loop=(w,b)=>Array.from({length:48},(_,i)=>polar(i*tau/48,w,b))
    const sign=point(uv(0,0,1))[2]>point(center)[2]?1:-1
    const face=sign*d
    const rim=(outer,inner,z,c)=>{
      g.beginPath()
      for(const [i,t] of [...loop(outer,z),...loop(inner,z).reverse()].entries()){
        if(i%48===0)g.moveTo(...t.slice(0,2));else g.lineTo(...t.slice(0,2))
        if(i%48===47)g.closePath()
      }
      g.fillStyle=c;g.fill('evenodd');g.lineWidth=lw*.85;g.strokeStyle=black;g.stroke()
    }
    later(center,()=>{
      const bore=r===105?74:r*.795
      if(!empty){
        polygon(loop(bore+1,0),black)
        for(let j=0;j<8;j++){
          const t=tau*j/8
          polygon([[0,.17],[.12,.52],[.52,.985],[1.12,.97],[.68,.55],[.37,.2]].map(([u,l])=>polar(t+u,l*bore,sign*2)),team,black,lw*.4)
        }
        polygon(loop(.215*r,sign*6),brass,black,lw)
        polygon(loop(.12*r,sign*7),gold,black,lw*.65)
      }
      for(let j=0;j<48;j++){
        const t=j*tau/48,q=(j+1)*tau/48
        const near=polar(t+.065,r,0)[2]>point(center)[2]
        const R=near?r:bore
        polygon([polar(t,R,-d),polar(t,R,d),polar(q,R,d),polar(q,R,-d)],near?['#98928a','#767271','#534f4d','#817e7a'][Math.floor(j/4)%4]:dark,black,0)
        if(j%4===0)line([polar(t,R,-d),polar(t,R,d)],black,lw*.66)
      }
      rim(r,bore,face,silver)
      for(let i=0;i<12;i++){
        const t=i*tau/12
        line([polar(t,bore,face),polar(t,r,face)],dark,lw*.75)
        if(empty&&i%4===3)line([polar(t+.03,bore-2,face),polar(t+.28,bore-2,face)],gold,8*k)
      }
    })
  }
  function blade(base,end,s,width,seq){
    const [x,y,z]=base,dx=end[0]-x,dy=end[1]-y,dz=end[2]-z,L=Math.hypot(dx,dy)
    const p=(u,v,b=0)=>[x+dx*u-s*dy/L*v*width,y+dy*u+s*dx/L*v*width,z+dz*u+b]
    const arc=[[0,0],[.14,.47],[.42,.57],[.94,.13],[1,0],[.66,-.12],[.44,-.45],[.16,-.47]]
    later(p(.5,0),()=>{
      const depth=point(p(0,0,1))[2]>point(base)[2]?1:-1
      const path=(arr,b)=>arr.map(([u,v])=>point(p(u,v,b)))
      for(const a of [.27,.49]){
        polygon(path([[a,0],[a+.27,-1.05],[a+.17,-1.02],[a-.04,-.66]],0),team,black,lw*.8)
      }
      polygon(path(arc,-depth*9),dark,black,lw)
      for(let i=0;i<arc.length;i++){
        const seg=[arc[i],arc[(i+1)%arc.length]]
        polygon([...path(seg,-depth*9),...path(seg,depth*9).reverse()],steel,dark,lw*.45)
      }
      polygon(path(arc,depth*9),seq%2?steel:silver,black,lw)
      polygon(path([[.15,.29],[.41,.08],[1,0],[.66,-.12],[.44,-.45],[.16,-.47]],depth*9),'#30394755',null,0)
      line(path([[.22,.39],[.4,.48],[.94,.1]],depth*9),'#fbf4df',lw*.8)
      line(path([[.35,-.4],[.42,.02],[.39,.45]],depth*9),dark,lw*.65)
    })
  }
  if(!naked)for(const s of sides){
    for(const upper of [true,false]){
      const {root,elbow,pivot,center,r,back,aux,hinge}=frame(s,upper,open)
      beam(root,elbow,24,steel);beam(elbow,pivot,23,dark);bolt(elbow,22);bolt(pivot,23)
      if(upper){beam(back,aux,23,dark);beam(aux,hinge,24,steel);bolt(aux,21)}
      else beam(back,hinge,21,steel)
      bolt(back,24);bolt(hinge,29)
      const tips=upper?[[800,1447],[920,1213],[859,922],[585,800]]:[[920*.82,595],[660,362],[512,331]]
      tips.forEach(([x,y],i)=>{
        const L=Math.hypot(x-(upper?490:433),y-(upper?1075:611))
        const dx=upper?[45,10,-42,-63][i]:[-2,-31,-62][i],dz=upper?-i*19:i*7
        const tip=open?[s*x,y,hinge[2]]:add(hinge,[s*dx,-Math.sqrt(L*L-dx*dx-dz*dz),dz])
        blade(hinge,tip,s,upper?84:61,i)
      })
      ring(center,r,open&&upper?90:0,!upper&&attack)
      if(!upper&&attack){
        const c=[s*860,570,turn?-287:-80]
        ring(c,70,90,false,true)
        if(!turn)for(const j of sides)beam(add(c,[j*43,-21,0]),add(c,[j*43,-21,110]),8,silver)
      }
    }
  }
  layers.sort((a,b)=>a[0]-b[0]);for(const [,fn]of layers)fn()
  if(axes)for(const chain of over){
    const q=chain.map(point);line(q,black,5);line(q,mint,2.5)
    for(const v of q)circle(v,5,mint,black,1.5)
  }
}
const angles=[[0,0,'正面'],[-90,0,'角色右侧'],[180,0,'背面'],[90,0,'角色左侧'],[180,90,'顶视'],[0,-90,'仰视'],[-35,40,'右前斜俯'],[-145,40,'右后斜俯']]
for(const [i,name,title,desc,opt] of [
  [1,'Unrigged','本体  /  挂点与关节','背部露出四个承力点     ·     青线为关节投影，橙筒在角色右髋',{naked:true,axes:true}],
  [2,'Ground','地面  /  收翼行军','主羽向背后收拢     ·     上下两对涡轮贴背竖置，手枪走外侧',{}],
  [3,'Open','展开  /  上翼承载','上环转平，主羽保持展开     ·     下环竖直，叶轮筒全部入座',{open:true}]
]){
  plate(i,title,desc)
  const k=.37
  for(const [j,[az,el,t]] of angles.entries()){
    const col=j%4,row=Math.floor(j/4),cx=447+702*col,top=245+row*835
    const cy=top+424,mid=row&&col<2?500:row?850:700
    const left=cx-351,right=cx+351
    for(let q=-9;q<=9;q++){
      line([[cx+q*37,top+101],[cx+q*37,top+774]],q?grid:rule,q?1:1.4)
      line([[left+5,cy+37*q],[right-5,cy+37*q]],grid,1)
    }
    if(!row){
      for(const y of [0,316,498,798,1000]){
        const v=cy-(y-mid)*k
        line([[left+6,v],[right-6,v]],y===0?grey:rule,1.5,y===0?[]:[7,9])
        if(!col)label((y/1000).toFixed(2),left-8,v,20,grey,'right','Mono')
      }
    }
    if(col)line([[left,top+18],[left,top+781]],rule,1.4)
    label('0'+(j+1),left+30,top+50,30,mint,'left','Mono')
    label(t,left+108,top+50,36,text,'left','Han',700)
    label(j<4?Math.abs(az)+'°':j<6?'Z +↑':'40°',right-34,top+50,28,grey,'right','Mono')
    draw(cx,cy,k,az,el,{...opt,h:mid})
    if((j===4||j===5)){
      line([[cx,cy-161],[cx,cy-225]],mint,3)
      polygon([[cx,cy-232],[cx-9,cy-213],[cx+9,cy-213]],mint,mint,0)
      label('前',cx+37,cy-206,25,mint)
    }
  }
  await save(name,'同姿装配图   /   H 为站直盔顶至靴底，格距 0.10 H。各页按同一组挂点正投影，展开页保留站姿供对照。')
}
// Enlarged shoulder linkage. This is an endpoint study, not swept collision.
plate(4,'上翼  /  环轴和折臂','同一套杆长     ·     环座绕横轴转动，主羽独立开合     /     单位 H ÷ 1000')
for(const [idx,open] of [false,true].entries()){
  const left=100+idx*1440
  label(open?'02    展翼悬停':'01    贴背收翼',left,304,40,text,'left','Han',700)
  label(open?'横轴转平 90°':'扇面竖置 0°',left+1320,304,30,mint,'right')
  const f=frame(-1,true,open)
  for(const top of [false,true]){
    const y=top?1440:744
    const Q=project(left+128,top?y-145*1.97:y,1.97,180,top?90:0,top?0:874)
    g.save();g.translate(left+640,y);g.scale(.835,.835);g.translate(-left-640,-y)
    for(let n=0;n<13;n++)line([[left+128+n*98.5,y-370],[left+128+n*98.5,y+370]],grid,1)
    for(let n=-3;n<=3;n++)line([[left+40,y+n*98.5],[left+1310,y+n*98.5]],grid,1)
    const {root,elbow,pivot,center,back,aux,hinge}=f
    const q=center
    const A=Q(root),B=Q(elbow),C=Q(pivot),O=Q(q),D=Q(back),E=Q(aux),F=Q(hinge)
    label(top?'顶视':'后视',left+1310,y-326,27,grey,'right')
    if(top===open){
      circle(O,275,'#a7a5a0',black,3);circle(O,225,'#132231',black,2)
      for(let i=0;i<8;i++){
        const a=i*tau/8
        polygon([[.1,39],[.18,110],[.5,222],[1.1,222],[.64,127],[.44,42]].map(([d,r])=>[O[0]+r*Math.cos(a+d),O[1]+r*Math.sin(a+d)]),'#1662ea')
      }
      circle(O,55,brass,black,4)
    }else{
      const x=O[0]-276,t=O[1]-70
      polygon([[x,t+12],[x+25,t],[x+525,t],[x+552,t+12],[x+552,t+130],[x+524,t+142],[x+24,t+142],[x,t+130]],steel)
      line([[x+2,t+32],[x+550,t+32]],silver,8);line([[x+2,t+111],[x+550,t+111]],dark,12)
    }
    for(const [a,b]of [[A,B],[B,C],[D,E],[E,F]]){line([a,b],black,60);line([a,b],steel,48);line([a,b],silver,14)}
    line([[C[0]-53,C[1]],[D[0]+50,D[1]]],mint,3,[15,9])
    for(const [i,p] of [A,B,C,D,E,F].entries()){
      circle(p,23,i===2||i===3?mint:gold,black,3);circle(p,10,ink)
      let dx=[-43,0,-42,50,48,46][i],dy=[10,-48,40,40,-38,-37][i]
      if(!open&&top&&i===0){dy=-40;dx=-55}
      if(!open&&!top&&i===0)dx=-57
      if(!open&&top&&i===3)dy=-43
      if(!open&&top&&i===5){dx=-51;dy=40}
      if(!open&&top&&i===2)dy=56
      if(!open&&top&&i===1){dx=54;dy=-10}
      if(open&&top&&i===4){dx=60;dy=-22}
      if(open&&top&&i===5){dx=60;dy=12}
      label('ABCDEF'[i],p[0]+dx,p[1]+dy,28,text,'center','Mono',700)
    }
    g.restore()
  }
  label('A  背轨      B  内铰      C / D  环轴      E  外铰      F  主羽轴',left,1830,32,text)
}
line([[1500,286],[1500,1875]],rule,2)
await save('Hinge','AB 80   /   BC 90   /   CD 280   /   DE 105   /   EF 112      两端姿态共用杆长。杆面错层与中途避让仍需试装。')
plate(5,'战场  /  飞行与撤收','前后斜俯 40°     ·     静态姿势推演     /     每列使用同一身高与相机')
const states=[
  ['地面','收翼行军',{}],
  ['悬停','上环转平，双足离地',{open:true,step:true,tilt:8}],
  ['对空','下环露空，双炮外移',{open:true,step:true,tilt:11,attack:true}],
  ['撤退','停火转向，等待回收',{open:true,step:true,tilt:17,attack:true,turn:-23}]
]
for(const [i,[title,sub,opt]]of states.entries()){
  const x=444+i*704
  if(i)line([[x-352,266],[x-352,1863]],rule,2)
  label('0'+(i+1),x-304,326,30,mint,'left','Mono')
  label(title,x-221,326,42,text,'left','Han',700)
  label(sub,x-304,391,30,grey)
  for(const [j,angle]of [-35,-145].entries()){
    const y=778+j*580
    g.beginPath();g.ellipse(x,y+(i?238:176),i?113:88,i?30:25,0,0,tau)
    g.fillStyle='#060d18';g.fill()
    draw(x,y,.319,angle,40,{...opt,h:716,team:j?'#ff391e':'#196cff'})
  }
  line([[x-295,1640],[x+295,1640]],rule,1.5)
  for(let j=-1;j<=1;j++){
    draw(x+j*159,1750+Math.abs(j)*40,.079,-35,40,{...opt,h:700})
  }
}
await save('Field','蓝队右前与红队右后   /   下排按站姿 H = 79 px 画三人组。阴影仅示离地，画面未模拟战场光照、遮挡与战斗判定。')
