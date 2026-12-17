// V19 side walls. Stamps, hoses, grilles and patina are baked once per HUD.
export function makeWallMaps(plate) {
  // A central forging, flanked by two smaller castings. Coordinates in die units.
  const scale = 3, PI = Math.PI, tau = PI*2;
  let c, seed = 61729;
  const random = () => (seed=seed*16807%2147483647)/2147483647;
  const rect = (x,y,w,h,fill) => { c.fillStyle=fill;c.fillRect(x,y,w,h) };
  function line(x,y,X,Y,colour,width=.6){
    c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.lineWidth=width;c.strokeStyle=colour;c.stroke()
  }
  function path(points){
    c.beginPath();c.moveTo(...points[0]);for(let i=1;i<points.length;i++)c.lineTo(...points[i]);c.closePath()
  }
  function poly(points,fill){path(points);c.fillStyle=fill;c.fill()}
  const cut=(x,y,w,h,k=2)=>[[x+k,y],[x+w-k,y],[x+w,y+k],[x+w,y+h-k],[x+w-k,y+h],[x+k,y+h],[x,y+h-k],[x,y+k]];
  function ramp(x1,y1,x2,y2,stops){
    const g=c.createLinearGradient(x1,y1,x2,y2);
    for(const [p,col] of stops)g.addColorStop(p,col);
    return g
  }
  const gy=(y,h,a)=>ramp(0,y,0,y+h,a);
  const gx=(x,w,a)=>ramp(x,0,x+w,0,a);
  function stamp(sx,sy,sw,sh,x,y,w,h,opacity=1){
    if(!plate || !plate.width || !plate.height)return;
    c.save();c.globalAlpha=opacity;
    c.drawImage(plate,sx*plate.width/1536,sy*plate.height/1024,sw*plate.width/1536,sh*plate.height/1024,x,y,w,h);
    c.restore()
  }
  function paintGrain(x,y,w,h,alpha=1){
    c.save();c.beginPath();c.rect(x,y,w,h);c.clip()
    for(let i=0;i<w;i+=116){
      stamp(1073,566,399,377,x+i,y-random()*48,116,107,alpha)
    }
    c.restore()
  }
  function metal(x,y,w,h,pts,depth=1){
    const p=pts||cut(x,y,w,h,2);
    poly(p.map(([u,v])=>[u+.6,v+1.3]),'#040506');
    poly(p,'#474443');c.save();path(p);c.clip();
    paintGrain(x,y,w,h,.8);
    rect(x,y,w,h,gy(y,h,[[0,'#02020388'],[.12,'#d0c8a932'],[.22,'#3a3a3300'],[.67,'#0406093b'],[1,'#07080ac9']]));
    c.restore();
    for(let j=0;j<p.length;j++){
      const [x1,y1]=p[j],[x2,y2]=p[(j+1)%p.length],a=Math.atan2(y2-y1,x2-x1);
      const light=Math.cos(a+.56);
      const edge=light>0?'rgba(208,194,171,'+(.3+.45*light)+')':'rgba(4,3,3,'+(.55-.39*light)+')';
      line(x1,y1,x2,y2,edge,depth);
      line(x1-Math.sin(a)*depth,y1+Math.cos(a)*depth,x2-Math.sin(a)*depth,y2+Math.cos(a)*depth,'#1916149e',depth*.55)
    }
  }
  function screw(x,y,r=3,kind=0){
    const [sx,sy,s] = kind===0 ? [175,12,52] : kind===1 ? [1037,520,60] : [654,525,39];
    c.save();
    c.beginPath();c.arc(x,y,r*1.18,0,tau);c.fillStyle='#0b0b0a';c.fill();c.clip()
    stamp(sx,sy,s,s,x-r*1.22,y-r*1.22,r*2.44,r*2.44,.95)
    c.restore()
  }
  function cavity(x,y,w,h,bevel=2){
    poly(cut(x-.25,y+.25,w+.6,h+.45,bevel),'#9d9581');
    poly(cut(x-.9,y-.8,w+1.1,h+1.1,bevel),'#0a0908');
    poly(cut(x,y,w,h,bevel),gy(y,h,[[0,'#000000'],[.7,'#211e1c'],[1,'#050606']]));
  }
  function grille(x,y,w,h,n=5){
    cavity(x,y,w,h);
    c.save();path(cut(x,y,w,h));c.clip();
    rect(x,y,w,h,'#020202');
    let step=h/n;
    for(let i=0;i<n;i++){
      let Y=y+step*(i+.4);
      rect(x,Y,w,step*.7,gy(Y,step*.7,[[0,'#0a0a0a'],[.06,'#b5b2a2'],[.25,'#776e62'],[.5,'#453f38'],[.87,'#161516'],[1,'#040404']]));
      stamp(945,532+(i%3)*13,54,6,x,Y,w,step*.48,.42);
      if(w>50)line(x+w*.45,Y+.1,x+w*.86,Y+.1,'#a39377',.36)
    }
    rect(x,y,w,h,gx(x,w,[[0,'#010101f3'],[.1,'#03050622'],[.7,'#11111100'],[.96,'#05050571'],[1,'#030304df']]));
    rect(x,y,w,h,gy(y,h,[[0,'#050302b8'],[.45,'#14121200'],[1,'#0505059a']]));
    c.restore()
  }
  function stripes(x,y,w,h){
    c.save();path(cut(x,y,w,h,.8));c.clip()
    rect(x,y,w,h,'#171818')
    for(let a=-h;a<w;a+=h*1.55)poly([[x+a,y+h],[x+a+h*.84,y],[x+a+h*1.55,y],[x+a+h*.71,y+h]],'#ae8541');
    for(let i=0;i<w*.54;i++){
      const a=x+random()*w,b=y+random()*h;
      line(a,b,a+random()*3,b-.4,'#242222b8',.25+random()*.64)
    }
    stamp(1072,560,396,55,x,y,w,h,.23)
    c.restore()
  }
  function hose(x,y,w,h,kind=0){
    c.save();c.translate(x,y+h);c.rotate(-PI/2);
    if(kind===0)stamp(943,98,71,302,0,0,h,w,1)
    else stamp(518,625,87,239,0,0,h,w,.96);
    c.restore()
  }
  function harness(x,y,w,h){
    cavity(x,y,w,h,3);
    c.save();path(cut(x,y,w,h,3));c.clip();
    rect(x,y,w,h,'#050605')
    function cable(n,col,r) {
      c.beginPath();c.moveTo(x-2,y+h*(.34-.15*n));c.bezierCurveTo(x+w*.33,y+h*(.3-.12*n), x+w*.41,y+h*(.94-.15*n),x+w+1,y+h*(.83-.15*n));
      c.strokeStyle='#010101';c.lineWidth=r+.95;c.stroke();
      c.strokeStyle=col;c.lineWidth=r;c.stroke();
      c.save();c.translate(-.05,-r*.31);c.strokeStyle=n===1?'#b17952':'#72716a';c.lineWidth=.45;c.stroke();c.restore()
    }
    cable(-.8,'#3f3830',3.6);cable(0,'#322f28',3.25);cable(1,'#6d3a21',3.7);
    hose(x+w*.14,y+h*.05,w*.89,h*.37)
    for(let i of [.12,.78]){
      let xx=x+w*i;
      rect(xx-1.3,y,9,h,'#030303a9')
      rect(xx,y,6.5,h,gx(xx,6.5,[[0,'#28211f'],[.18,'#98968a'],[.32,'#645f5a'],[.7,'#494540'],[.9,'#28231d'],[1,'#181514']]))
      paintGrain(xx+.2,y+.7,5,h*.91,.34)
      screw(xx+3.2,y+3.2,1.5,2)
    }
    rect(x,y,w,h,gy(y,h,[[0,'#090703af'],[.29,'#17110a0a'],[.73,'#120f0e00'],[1,'#010202a9']]))
    c.restore()
  }
  function blank(w,h){
    const canvas=document.createElement('canvas');canvas.width=w*scale;canvas.height=h*scale;
    c=canvas.getContext('2d');c.scale(scale,scale);c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high'
    rect(0,0,w,h,'#151618');paintGrain(0,0,w,h,.55);
    rect(0,0,w,h,gy(0,h,[[0,'#070707f6'],[.2,'#120f0d19'],[.68,'#0f0f1177'],[1,'#090808e9']]));
    return canvas
  }
  function patina(w,h,k){
    for(let i=0;i<w*h*.45;i++){
       const l=random(),x=random()*w,y=random()*h
       let d=random();
       rect(x,y,.25+.34*d,.22+.27*d,l<.57?'#0a080656':'#f1e5bb27')
    }
    for(let i=0;i<w*.23;i++){
       const x=random()*w,y=random()*h,a=random()-.5,l=random()**2*6+.6;
       line(x,y,x+l,y+a*l,'#08080899',.4)
       line(x,y-.33,x+l,y+a*l-.33,'#d5c8ad43',.28)
    }
    const rim=[[0,'#040506'],[.13,'#171919'],[.21,'#a29a81'],[.35,'#69645e'],[.50,'#34312c'],[.73,'#181712'],[1,'#080707']];
    rect(0,h-k,w,k,gy(h-k,k,rim))
    rect(0,0,w,k*.8,gy(0,k*.8,rim))
    rect(0,0,w,h,gy(0,h,[[0,'#00000252'],[.07,'#0000037f'],[.28,'#10121309'],[.75,'#0c0a0a09'],[1,'#00010187']]))
    rect(0,0,w,h,gx(0,w,[[0,'#030303aa'],[.045,'#10111200'],[.95,'#0f0d0900'],[1,'#000101bf']]))
  }
  const long=blank(480,54)
  // Outer fenders, heavy heat exchanger and protected cable bay.
  for(let i=0;i<2;i++){
    c.save();if(i){c.translate(480,0);c.scale(-1,1)}
    metal(1,4,28,46,[[1,4],[22,4],[29,11],[29,43],[22,50],[1,50]]);
    stamp(1031,519,65,72,2,5,19,19,.96);
    screw(12,38,4.4,1)
    cavity(32,5,21,44);hose(34,9,17,36);stamp(944,88,76,325,32,5.3,20,44,.99);
    metal(56,5,73,44,[[56,5],[121,5],[129,13],[129,42],[121,49],[56,49]]);
    grille(63,12,56,28,6)
    for(let u of [60,122]){screw(u,8.8,1.55,2);screw(u,44.5,1.55,2)}
    c.restore()
  }
  metal(131,4,127,45,[[132,4],[248,4],[258,14],[258,43],[252,49],[132,49],[132,35],[136,31],[136,16],[132,12]]);
  harness(140,11.5,109,30);
  metal(261,4,87,45,[[256,4],[340,4],[348,12],[348,41],[340,49],[261,49],[261,10]]);
  screw(269,12,2.9);screw(338,12,2.9);screw(269,40,2.9);screw(338,40,2.9)
  cavity(276,10,55,32,1)
  stamp(537,520,398,52,277,10,53,8,.75);
  stripes(277,19,53,11);
  stamp(637,942,240,53,277,31,53,10,.78);
  patina(480,54,4)
  const side=blank(195,58)
  metal(1,4,193,50,cut(1,4,193,50,4),1.2);
  stamp(1030,516,75,78,2,4,21,22,.96);
  stamp(1458,518,70,77,172,4,21,22,.96)
  metal(26,6,87,43,null,1.1)
  grille(33,11,72,32,7)
  for(let x of [30,109])for(let y of [9,45])screw(x,y,1.64,2)
  cavity(116,7,50,42,4)
  metal(117,8,48,40,cut(117,8,48,40,3),.6);
  for(let x of [120,162])screw(x,25,1.76,2)
  c.font='bold 22px "Courier New",monospace';c.textAlign='center';c.textBaseline='middle'
  c.fillStyle='#171616';c.fillText('07',141,26);c.fillStyle='#b2a682';c.fillText('07',140.6,25.3)
  stripes(124,37,34,6)
  for(let x of [11,183]){
    screw(x,42,4.2,1);
    line(x-6,29,x+7,29,'#121111',1.7)
  }
  patina(195,58,4)
  const riser=blank(150,18)
  for(let i=0;i<2;i++){
    c.save();if(i){c.translate(150,0);c.scale(-1,1)}
    metal(1,2,41,14,cut(1,2,41,14,2),.67)
    screw(7,8.5,3,1);grille(13,4,25,9,3)
    c.restore()
  }
  cavity(44,2,62,13,2)
  hose(44.2,2.3,61,12.5)
  patina(150,18,1.8)
  return {long,side,riser}
}
