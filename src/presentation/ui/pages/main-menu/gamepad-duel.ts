// The two 1536 × 1024 cutouts share a stage clock. The arms turn behind
// the near shoulder, each thumb pivots at its knuckle above a moving stick.
type Joint = [number, number]
type Grip = {
  shoulder: Path2D
  arms: Path2D
  elbow: Joint
  left: Path2D
  right: Path2D
  leftJoint: Joint
  rightJoint: Joint
  stick: Joint
  button: Joint
  led: Joint
  color: string
}

const orc: Grip = {
  shoulder: new Path2D('M0 0H834V780L814 864Q806 897 778 928L806 980Q859 975 928 1024H0Z'),
  arms: new Path2D('M732 1024L730 850L810 680H1360V1024Z'),
  elbow:[1040,1060], leftJoint:[889,829], rightJoint:[1190,885],
  left:new Path2D('M885 803Q904 775 942 750L985 744Q1000 744 1000 762Q995 784 962 798Q938 819 929 842L894 857Z'),
  right:new Path2D('M1180 900L1148 876L1100 837Q1087 816 1103 804Q1127 793 1155 813L1207 868L1212 888Z'),
  stick:[1097,826], button:[1160,810], led:[1074,765], color:'#ff9e39',
}
const marine: Grip = {
  shoulder:new Path2D('M1536 0H723V710L668 826Q648 870 638 931Q548 966 516 1024H1536Z'),
  arms:new Path2D('M90 1024V636H650L729 1024Z'),
  elbow:[399,1050], leftJoint:[250,862], rightJoint:[577,825],
  left:new Path2D('M231 851Q274 804 326 783L354 774Q375 774 377 795L369 811Q324 824 303 860L267 883Z'),
  right:new Path2D('M597 838L559 826L491 803Q464 793 470 773Q475 758 511 764L551 777L599 809Z'),
  stick:[479,789], button:[487,753], led:[387,731], color:'#4bf5ff',
}

function rotate(ctx:CanvasRenderingContext2D,[x,y]:Joint,angle:number){
  ctx.translate(x,y)
  ctx.rotate(angle)
  ctx.translate(-x,-y)
}

function part(ctx:CanvasRenderingContext2D,img:HTMLImageElement,mask:Path2D,pivot?:Joint,angle=0) {
  ctx.save()
  if(pivot)rotate(ctx,pivot,angle)
  ctx.clip(mask)
  ctx.drawImage(img,0,0)
  ctx.restore()
}

function oval(ctx:CanvasRenderingContext2D,[x,y]:Joint,r:number,fill:string){
  ctx.fillStyle=fill
  ctx.beginPath()
  ctx.ellipse(x,y,r,r*.82,0,0,2*Math.PI)
  ctx.fill()
}

const clamp=(n:number)=>Math.min(1,Math.max(0,n))
const burst=(t:number,start:number,end:number)=>clamp((t-start)*7)*clamp((end-t)*5)

function player(el:HTMLElement,grip:Grip){
  const img=el.querySelector('img')!
  const canvas=el.querySelector('canvas')!
  const ctx=canvas.getContext('2d')
  const green=grip===orc
  const sign=green?1:-1
  let resized=true
  function draw(t:number,mash:number,answer:number){
    if(!ctx||!img.complete||!img.naturalWidth)return
    if(resized){
      const w=Math.min(1536,Math.ceil(el.clientWidth*Math.min(2,devicePixelRatio)*1.2/3)*3)
      if(!w)return
      canvas.width=w
      canvas.height=w*2/3
      ctx.setTransform(w/1536,0,0,w/1536,0,0)
      resized=false
    }
    const beat=t*(green?6.45:7.3)+.14*Math.sin(t*11)+(green?0:.43)
    const tap=mash*Math.pow(.5-.5*Math.cos(beat*Math.PI*2),2)
    const steer=Math.sin(t*(green?13:18))*(.025+answer*.13+mash*.064)
    const snap=(green?-.048:.034)*tap+.012*Math.sin(beat*Math.PI)
    ctx.clearRect(0,0,1536,1024)
    ctx.save()
    // Duck into the exchange, then absorb the opponent's reply.
    ctx.translate(sign*(mash*17-answer*8),-7-mash*9+answer*4)
    rotate(ctx,[green?110:1430,1024],sign*(.028*mash-.010*answer))
    ctx.save()
    ctx.translate(sign*answer*8,7-36*mash+6*answer+17*tap)
    rotate(ctx,grip.elbow,snap-sign*answer*.041)
    part(ctx,img,grip.arms)
    // The right stick springs back into view when the thumb reaches the
    // face buttons. The button lights at contact, then the thumb lifts.
    oval(ctx,grip.stick,42,'#17151f')
    oval(ctx,grip.stick,38,grip.color)
    oval(ctx,grip.stick,34,'#413844')
    oval(ctx,grip.stick,29,'#2b2531')
    ctx.save()
    ctx.shadowBlur=7
    ctx.shadowColor=grip.color
    ctx.globalAlpha=tap
    oval(ctx,grip.button,14,'#bcff64')
    oval(ctx,grip.led,10,grip.color)
    ctx.restore()
    part(ctx,img,grip.left,grip.leftJoint,steer)
    const reach=mash*(green ? .40 : .31)+tap*(green ? .14 : .085)
    part(ctx,img,grip.right,grip.rightJoint,reach+.018*Math.sin(t*9))
    ctx.restore()
    part(ctx,img,grip.shoulder)
    ctx.restore()
    if(canvas.hidden)canvas.hidden=false
  }
  return {draw,resize(){resized=true}}
}

export function gamepadDuel(root:HTMLElement){
  const a=player(root.querySelector<HTMLElement>('.craft-orc')!,orc)
  const b=player(root.querySelector<HTMLElement>('.craft-marine')!,marine)
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  let start=0,previous=-100
  return {
    resize(){a.resize();b.resize()},
    tick(now:number){
      if(motion.matches||now-previous<1000/45)return
      previous=now
      if(!start)start=now
      const t=(now-start)/1000,s=t%7.4
      const attack=Math.max(burst(s,.23,1.28),burst(s,2.82,3.38),burst(s,4.16,6.35))
      const counter=Math.max(burst(s,1.22,2.62),burst(s,3.29,4.26),burst(s,4.65,6.62))
      a.draw(t,attack,counter)
      b.draw(t,counter,attack)
    },
  }
}
