// Each V19 material, badge and inset is composited once at display resolution.
// Sliding leaves and articulated plates are rigid pieces cut out of this cache.
const sat = x => Math.min(1,Math.max(0,x));
const lerp = (a,b,p) => a + (b-a)*p;
const ease = (x,a=0,b=1) => {const t=sat((x-a)/(b-a)); return t*t*(3-2*t)};
const colors = ['255,158,39','255,82,17','50,223,255'];
const rgba = (c,a) => 'rgba('+c+','+sat(a)+')';

// Sparks, steam and the glow inside the rails share the same falloff. Keep
// the coloured discs small and vary their aspect/opacity at draw time.
const glows = new Map();
function glow(ctx,x,y,rx,ry,color,alpha) {
  if(alpha<.001 || Math.min(rx,ry)<=0)return;
  if(alpha<=1){
    let disc=glows.get(color);
    if(!disc){
      disc=document.createElement('canvas');
      disc.width=disc.height=128;
      radial(disc.getContext('2d'),64,64,64,64,color,1);
      glows.set(color,disc);
    }
    const opacity=ctx.globalAlpha;
    ctx.globalAlpha=opacity*alpha;
    ctx.drawImage(disc,x-rx,y-ry,2*rx,2*ry);
    ctx.globalAlpha=opacity;
    return;
  }
  // Keep the original saturated core on an overbright highlight.
  radial(ctx,x,y,rx,ry,color,alpha);
}
function radial(ctx,x,y,rx,ry,color,alpha) {
  ctx.save();
  ctx.translate(x,y);ctx.scale(rx,ry);
  const g=ctx.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,rgba(color,alpha));
  g.addColorStop(.3,rgba(color,alpha*.53));
  g.addColorStop(1,rgba(color,0));
  ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);
  ctx.restore();
}

function buildFacade(art,i,s,h,dpr) {
  const atlas=art['plate'+i],crest=art['crest'+i],unit=art['unit'+i];
  const surface=document.createElement('canvas');
  surface.width=Math.round(s*dpr);surface.height=Math.round(h*dpr);
  const f=surface.getContext('2d');
  f.scale(surface.width/s,surface.height/h);
  f.imageSmoothingQuality='high';
  const cx=s*.5,cy=h*.34,sections=plates(i,s,h);
  const shade=['10,17,23','32,6,12','5,15,36'][i];
  f.fillStyle=rgba(shade,1);f.fillRect(0,0,s,h);
  // Use the actual joints as clipping paths. The end panels keep the corner
  // hardware, the middle plates sample different rotations of the worn face.
  sections.forEach(({shape,top,bottom},k)=>{
    const plate=new Path2D(shape);
    plate.addPath(shape,{a:-1,b:0,c:0,d:1,e:s,f:0});
    const first=k===0,last=k===sections.length-1,depth=bottom-top;
    f.save();f.clip(plate);
    if(first||last){
      const side=Math.max(s,depth+s*.21);
      f.drawImage(atlas,1027,515,506,506,cx-side/2,first?0:h-side,side,side);
    }else{
      const side=Math.max(s,depth+s*.40);
      f.save();
      f.translate(cx,(top+bottom)/2);
      f.rotate((k-1)*Math.PI*.5);
      const size=(i===2?318:360)-11*(k%3);
      f.drawImage(atlas,1280-size/2,768-size/2,size,size,-side/2,-side/2,side,side);
      f.restore();
    }
    // Recessed portrait, cropped to shoulders at the sill. Fade before the
    // joint so the title always sits over uninterrupted dark metal.
    if(last && unit){
      const ratio=unit.height/unit.width,eye=[.286,.436,.315][i];
      const w=Math.min(Math.max(s*.85,depth*1.18),depth*1.74),hh=w*ratio;
      const layer=document.createElement('canvas');
      layer.width=surface.width;layer.height=Math.ceil(depth*dpr);
      const a=layer.getContext('2d');
      a.scale(layer.width/s,layer.height/depth);
      a.drawImage(unit,cx-w/2,depth*.48-hh*eye,w,hh);
      a.globalCompositeOperation='destination-in';
      const fade=a.createLinearGradient(0,0,0,depth);
      [[0,0],[.24,.72],[.54,1],[.89,.55],[1,0]].forEach(([t,v])=>fade.addColorStop(t,rgba('0,0,0',v)));
      a.fillStyle=fade;a.fillRect(0,0,s,depth);
      f.globalAlpha=.48;f.drawImage(layer,0,top,s,depth);f.globalAlpha=1;
    }
    const face=f.createLinearGradient(0,top,0,bottom);
    [[0,.05],[.18,.20],[.68,.16],[1,.50]].forEach(([u,v])=>face.addColorStop(u,rgba(shade,v)));
    f.fillStyle=face;f.fillRect(0,0,s,h);
    f.restore();
  });

  // Shadow, bevel and hairline are cut on the same curves as the moving leaves.
  const line=Math.max(.64,s*.005);
  for(let k=1;k<sections.length;k++){
    const y=sections[k].top;
    const seam=new Path2D();
    seam.moveTo(0,y);joint(seam,i,y,cx,h,k,false);
    seam.addPath(new Path2D(seam),{a:-1,b:0,c:0,d:1,e:s,f:0});
    f.save();
    if(y>h*.53 && y<h*.71)f.globalAlpha=.08;
    for(const [dy,size,color] of [[-1,7,'#0004'],[1.8,2,'#ffefd580'],[0,2.4,'#060408']]){
      f.save();f.translate(0,dy*line);f.lineWidth=size*line;
      f.strokeStyle=color;f.stroke(seam);f.restore();
    }
    f.restore();
  }
  const jointShadow=f.createLinearGradient(cx-s*.045,0,cx+s*.045,0);
  [[0,0],[.39,.3],[.46,.92],[.54,.92],[.63,.25],[1,0]].forEach(
    ([u,v])=>jointShadow.addColorStop(u,rgba('0,0,0',v)));
  f.fillStyle=jointShadow;f.fillRect(cx-s*.045,0,s*.09,h);

  // Actual spring, sinew or crystal from V19 plate 1, in a recessed channel.
  const [x,y,w,l]=[[518,93,77,303],[518,94,78,299],[516,126,78,258]][i];
  const mountY=h*[.094,.108,.104][i],len=Math.min(.56*s,h*.46),thick=len*w/l;
  f.save();f.translate(cx,mountY);f.rotate(-Math.PI/2);
  f.shadowBlur=s*.037*dpr;f.shadowColor='#000';
  f.fillStyle='#0c0a0a';f.fillRect(-thick*.57,-len*.51,thick*1.14,len*1.02);
  f.drawImage(atlas,x,y,w,l,-thick/2,-len/2,thick,len);
  f.restore();

  const mask=f.createLinearGradient(0,0,0,h);
  [[0,.16],[.18,.06],[.34,.4],[.46,.22],[.535,.65],[.62,.83],[.71,.72],[.81,.12],[.93,.12],[1,.55]].forEach(
    ([u,v])=>mask.addColorStop(u,rgba(shade,v)));
  f.fillStyle=mask;f.fillRect(0,0,s,h);
  // Fit the opaque bounds, accounting for the wider transparent margins on
  // the third crest. Both the relief and its moving lights use badge pixels.
  const scale=Math.min(s*.65/[238,232,137][i],h*.29/240);
  const size=256*scale;
  glow(f,cx,cy,s*.53,s*.61,'0,0,0',.76);
  f.save();
  f.shadowOffsetY=s*.028*dpr;f.shadowBlur=s*.036*dpr;f.shadowColor='#000';
  f.drawImage(crest,cx-size/2,cy-size/2,size,size);
  f.restore();
  f.globalCompositeOperation='lighter';
  f.globalAlpha=[.21,.53,.39][i];
  f.drawImage(crest,cx-size/2,cy-size/2,size,size);
  return {surface,cy,scale,crest,mountY,pieces:sections};
}

function shine(ctx,i,s,h,cy,scale,time,heat,press,facade){
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  const color=colors[i], wave=.5+.5*Math.sin(time*[2.3,3.4,1.65][i]);
  const power=.09+.16*wave+heat*.50+press*.48;
  const cx=s*.5,size=256*scale;
  glow(ctx,cx,cy,s*.52,s*.53,color,power*.44);
  glow(ctx,cx,facade.mountY,s*.31,s*.093,color,power*(i===2 ? .92 : .44));
  ctx.save();
  ctx.globalAlpha=.04+.13*wave+.23*heat+.38*press;
  ctx.drawImage(facade.crest,cx-size/2,cy-size/2,size,size);
  ctx.restore();
  function pin(x,y,r,a,tint=color){
    glow(ctx,cx+(x-128)*scale,cy+(y-128)*scale,r*scale,r*scale,tint,a);
  }
  if(i===0){
    pin(118,74,11,.35+power,'255,220,104');
    pin(128,165,37,power);
    for(let j=0;j<3;j++)pin([129,116,142][j],j?43:20,12,power*.77);
  }else if(i===1){
    const beat=wave**4;
    [[185,167],[157,182],[126,174],[109,151],[119,122],[142,120]].forEach(([x,y],j)=>{
      pin(x,y,24,.08+.16*Math.sin(time*3.4-j*.63)**2+power*.35);
    });
    pin(144,122,11,.33*beat+.31*heat,'255,154,58');
  }else{
    pin(125,139,24,.14+power);
    pin(125,139,6,.23+power,'232,254,255');
    pin(88,139,13,power*.82);
    for(const side of [-1,1])glow(ctx,cx+side*s*.076,facade.mountY,s*.062,s*.062,color,power*.71);
  }
  if(heat>.01){
    const edge=ctx.createLinearGradient(0,0,s,0);
    for(const [p,a] of [[0,.4],[.09,.04],[.48,0],[.52,0],[.91,.04],[1,.4]])
      edge.addColorStop(p,rgba(color,a*heat));
    ctx.fillStyle=edge;ctx.fillRect(0,0,s,h);
    // Reflect a passing highlight strictly inside the transparent crest.
    const y=cy+size*(.69-1.38*heat);
    ctx.save();ctx.translate(cx,y);ctx.rotate(-.23);
    const streak=new Path2D();streak.rect(-size,-size*.06,2*size,size*.12);
    ctx.clip(streak);ctx.rotate(.23);ctx.translate(-cx,-y);
    ctx.globalAlpha=.49*Math.sin(Math.PI*heat);
    ctx.drawImage(facade.crest,cx-size/2,cy-size/2,size,size);
    ctx.restore();
  }
  if(press>.001){
    glow(ctx,cx,cy,s*.018,h*.76,'255,245,216',press*.97);
    glow(ctx,cx,cy,s*.14,h*.54,color,press*.65);
  }
  ctx.restore();
}

// Cross sections meet exactly when shut. The three kinds of joints have
// different cuts, hinge positions and travel times along the same timeline.
function joint(p,i,y,half,h,n,reverse){
  const rise=n===0 || y>=h ? 0 : half*(n%2?1:-1);
  const x0=reverse?half:0, x1=half-x0;
  p.lineTo(x0,y);
  if(i===1) p.bezierCurveTo(lerp(x0,x1,.34),y+rise*.03,lerp(x0,x1,.69),y+rise*.51,x1,y);
  else if(i===2) p.lineTo(half*.48,y+rise*.24);
  else {
    p.lineTo(lerp(x0,x1,.24),y);p.lineTo(lerp(x0,x1,.39),y+rise*.13);
    p.lineTo(lerp(x0,x1,.61),y+rise*.13);p.lineTo(lerp(x0,x1,.76),y);
  }
  p.lineTo(x1,y);
}
function plates(i,s,h) {
  const cuts=[[0,.16,.51,.8,1],[0,.11,.23,.37,.52,.665,.83,1],[0,.19,.46,.725,1]][i];
  return cuts.slice(1).map((ratio,k)=>{
    const top=cuts[k]*h,bottom=ratio*h,half=s*.5,shape=new Path2D();
    shape.moveTo(0,top);
    joint(shape,i,top,half,h,k,false);
    joint(shape,i,bottom,half,h,k+1,true);
    shape.closePath();
    const lag=[[.1,0,.055,.13],[.13,.065,0,.04,.1,.165,.21],[.11,0,.07,.16]][i][k];
    return {shape,top,bottom,lag,tile:null};
  });
}

// Cut the two different halves and their common luminous rim once at the
// facade's actual pixel density. The margins include the largest possible
// joint excursion plus a transparent gutter for the rotating edges.
function cutPiece(surface,piece,i,s,h){
  const sx=surface.width/s,sy=surface.height/h;
  const half=.5*s,reach=half*[.13,.51,.24][i];
  const pad=Math.ceil(sx)+1,span=Math.ceil(surface.width*.5)+2*pad;
  const {shape,top,bottom}=piece;
  const y0=Math.floor((top-reach)*sy)-pad;
  const sheet=document.createElement('canvas');
  sheet.width=3*span;
  sheet.height=Math.ceil((bottom+reach)*sy)+pad-y0;
  const g=sheet.getContext('2d');
  for(let side=0;side<=1;side++){
    g.save();
    g.setTransform(sx,0,0,sy,side*span+pad,-y0);
    g.clip(shape);
    if(side){g.translate(s,0);g.scale(-1,1)}
    g.drawImage(surface,0,0,s,h);
    g.restore();
  }
  g.setTransform(sx,0,0,sy,2*span+pad,-y0);
  g.lineWidth=1.4;
  g.strokeStyle=rgba(colors[i],.85);g.stroke(shape);
  g.fillStyle=rgba('255,248,223',.75);
  g.fillRect(half-1,top,2,bottom-top);
  return {sheet,span,x:-pad/sx,y:y0/sy,w:span/sx,h:sheet.height/sy};
}

function prepareLeaf(facades,s,h){
  for(let i=0;i<facades.length;i++){
    const {surface,pieces}=facades[i];
    const piece=pieces.find(p=>!p.tile);
    if(!piece)continue;
    piece.tile=cutPiece(surface,piece,i,s,h);
    return true;
  }
  return false;
}

function drawLeaf(ctx,facade,i,s,h,width,right,opening){
  const half=s*.5;
  ctx.save();
  if(right){ctx.translate(width,0);ctx.scale(-1,1)}
  for(const piece of facade.pieces){
    const {top,bottom,lag}=piece;
    const t=ease(opening,.04+lag,.76+lag);
    if(t>=1)continue;
    const tile=piece.tile??=cutPiece(facade.surface,piece,i,s,h);
    const {sheet,span}=tile;
    const lit=Math.sin(Math.PI*t);
    const bend=i===1 ? (top<h*.35?-1:1)*lit : 0;
    const lift=i===2 ? (top<h*.4?-1:1)*lit : 0;
    const y=(top+bottom)*.5;
    ctx.save();
    ctx.translate(-half*(1.07*t+.14*lit),y+lift*s*.14);
    ctx.rotate(.29*bend+.07*lift);
    ctx.translate(0,-y);
    ctx.drawImage(sheet,right?span:0,0,span,sheet.height,tile.x,tile.y,tile.w,tile.h);
    if(lit>0){
      ctx.globalAlpha=lit;
      ctx.drawImage(sheet,span*2,0,span,sheet.height,tile.x,tile.y,tile.w,tile.h);
    }
    ctx.restore();
  }
  ctx.restore();
}

function discharge(ctx,i,t,s,h,w,cy) {
  const power=Math.sin(t*Math.PI);
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  const reach=s*(.65+1.2*t);
  for(const dir of [-1,1]){
    const pivot=w*.5+dir*(w*.5-s*.5*(1-t));
    glow(ctx,pivot,cy,s*.16,h*.69,colors[i],.46*power);
    if(i===0){
      // Two gas outlets in each mechanical jamb.
      for(const port of [.16,.8]){
        for(let k=0;k<15;k++){
          const u=sat((t-.014*k)*1.42);
          const r=s*(.07+u*.19);
          const x=pivot-dir*u*reach*(.42+.14*Math.cos(k*4.1));
          const y=h*port+s*u*(.18*Math.sin(k*5.4)-.23*u);
          glow(ctx,x,y,r*1.5,r,'199,225,235',Math.sin(Math.PI*u)*.077);
        }
      }
    }else if(i===1){
      // Short-lived strands connecting adjacent shells as the crown separates.
      if(w<2.15*s){
        for(let k=0;k<8;k++){
          const y=h*(.1+.109*k);
          ctx.beginPath();ctx.moveTo(pivot,y);
          ctx.quadraticCurveTo(w*.5,y+s*.1, w-pivot,y+Math.sin(k*42)*s*.063);
          ctx.strokeStyle=rgba('255,115,69',.65*(1-ease(w/s,1.14,1.99)));
          ctx.lineWidth=.6+1.5*(1-t);ctx.stroke();
        }
      }
    }else{
      for(let j=0;j<3;j++){
        const a=t*3.1+j*2.094, r=s*(.28+t*t*2.1+j*.11);
        ctx.beginPath();ctx.arc(w*.5,cy,r,dir*Math.PI*.5+a,dir*Math.PI*.5+a+1.32);
        ctx.strokeStyle=rgba(j===1?'255,206,115':colors[i],.85*power);
        ctx.lineWidth=j===1?1.3:2;ctx.stroke();
        glow(ctx,w*.5+Math.cos(dir*Math.PI*.5+a)*r,cy+Math.sin(dir*Math.PI*.5+a)*r,
          s*.1,s*.1,colors[i],power);
      }
    }
    for(let k=0;k<24;k++){
      const u=sat(1.52*t-(k%7)*.062);
      const x=pivot-dir*u*s*(.23+.79*Math.sin(k*7.9)**2);
      const y=cy+.98*s*Math.sin(k*6.015)+u*s*Math.sin(k*3.8)+(i===0?.36:-.58)*s*u*u;
      const size=s*(.008+.006*(k%3));
      glow(ctx,x,y,size*(i===0?2.4:1),size,colors[i],.8*Math.sin(Math.PI*u));
    }
  }
  ctx.restore();
}

function paintGate(ctx,facade,i,s,h,w,p,time,heat,ignition){
  if(p>=1)return;
  const {cy,surface,scale}=facade;
  if(p<.00001){
    ctx.drawImage(surface,0,0,w,h);
    ctx.fillStyle='rgba(1,3,7,'+(.22*(1-heat)*(1-ignition))+')';
    ctx.fillRect(0,0,w,h);
    shine(ctx,i,w,h,cy,scale,time,heat,ignition,facade);
  }else{
    drawLeaf(ctx,facade,i,s,h,w,false,p);
    drawLeaf(ctx,facade,i,s,h,w,true,p);
    discharge(ctx,i,p,s,h,w,cy);
  }
  // The middle of the old full-width shadow was completely transparent.
  const edge=Math.min(s*.045,w*.07)*1.75;
  const left=ctx.createLinearGradient(0,0,edge,0);
  const right=ctx.createLinearGradient(w,0,w-edge,0);
  left.addColorStop(0,'#000000e3');left.addColorStop(1/1.75,'#00000029');left.addColorStop(1,'#0000');
  right.addColorStop(0,'#000000e6');right.addColorStop(1/1.75,'#00000038');right.addColorStop(1,'#0000');
  ctx.fillStyle=left;ctx.fillRect(0,0,edge,h);
  ctx.fillStyle=right;ctx.fillRect(w-edge,0,edge,h);
}


export {buildFacade, prepareLeaf, paintGate, sat, lerp, ease}
