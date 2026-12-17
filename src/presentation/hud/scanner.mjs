// V19 phosphor inspection return for the mechanical squad.
export function wire(ctx,x,y,w,h,hp=1,time=0){
  const c=ctx, k=Math.min(w/104,h/110), v=Math.min(1,Math.max(0,hp)), t=time||0;
  if(!(k>0))return;
  c.save();c.translate(x,y);c.beginPath();c.rect(0,0,w,h);c.clip();
  c.fillStyle='#010504';c.fillRect(0,0,w,h);
  c.translate(w*.5,h*.5);c.scale(k,k);c.translate(-52,-55);
  const halo=c.createRadialGradient(50,52,3,50,52,64);
  halo.addColorStop(0,'#0b321b');halo.addColorStop(.78,'#03140b');halo.addColorStop(1,'#010504');
  c.fillStyle=halo;c.fillRect(-20,-18,144,146);
  c.lineJoin='round';c.lineCap='round';
  const pale='#c4d3af', edge='#a2ca92', soft='#6e9b68', dim='#4e724b', dark='#09150e',face='#223723';
  let bright=edge, detail=soft, back=dark, cap=face;
  function part(level){
    const fail=v<level;
    bright=fail?(v<.25?'#ff5943':'#ffce48'):edge;
    detail=fail?(v<.25?'#c2412c':'#ca881f'):soft;
    back=fail?'#211004':dark;cap=fail?'#392411':face;
  }
  function path(p,col,width=1,fill){
    c.beginPath();c.moveTo(p[0],p[1]);for(let a=2;a<p.length;a+=2)c.lineTo(p[a],p[a+1]);
    if(fill){c.closePath();c.fillStyle=fill;c.fill()}
    c.strokeStyle=col;c.lineWidth=width;c.stroke()
  }
  const line=(p,col=detail,n=.85)=>path(p,col,n), shell=(p,f=back,col=bright,n=1.21)=>path(p,col,n,f);
  function lug(a,b,r=3,col=bright){
    c.beginPath();c.ellipse(a,b,r*.82,r,.14,0,Math.PI*2);c.fillStyle=back;c.fill();
    c.lineWidth=1.15;c.strokeStyle=col;c.stroke();c.fillStyle=col;c.fillRect(a-.55,b-.8,1.1,1.6)
  }
  for(let i=0;i<=100;i+=12){
    line([i+4,7,i+4,103],'#0b2715',.55);line([0,i+7,104,i+7],'#0b2715',.55)
  }
  for(let i=0;i<2;i++)for(let j=0;j<2;j++){
    const a=6+i*92,b=6+j*98;
    line([a+(1-2*i)*5,b,a,b,a,b+(1-2*j)*5],dim,.9)
  }
  for(let u=0;u<7;u++){
    line([3,42+u*4,u===3?7:4,42+u*4],dim,.8);
    line([101,42+u*4,u===3?97:100,42+u*4],dim,.8)
  }
  // Far foot, piston and knee.
  part(.26);
  shell([54,82,66,78,82,82,92,89,92,94,81,97,57,92,53,89]);
  line([53,86,80,92,92,89,81,93,81,97],bright,1);line([68,82,78,84,85,91]);
  line([72,90,72,95,63,93,63,88]);
  shell([53,67,62,60,76,65,67,85,58,87,53,82,56,72]);
  line([62,69,57,81,59,86,63,83,68,72],bright,.95);
  shell([50,50,64,47,77,57,77,65,69,70,61,68,49,58]);
  line([58,54,67,60,77,57,72,65,68,65,67,60]);lug(62,64,4);
  // Swing bearing.
  part(.12);
  shell([34,43,58,41,69,47,66,55,50,61,34,57]);
  line([34,49,50,54,68,49],bright);line([35,53,50,58,65,53]);
  // Near leg and heavy, split-toe magnetic boot.
  part(.5);
  shell([20,90,32,86,49,90,58,97,58,101,47,105,16,98,16,94],cap);
  line([16,94,46,101,58,97,46,101,46,105],bright,1.2);
  line([31,96,31,101,40,103,40,99,45,96,52,99]);
  shell([27,68,37,65,45,70,38,81,34,94,25,96,19,92,20,82]);
  line([27,74,22,86,22,91,27,93,32,80,38,73],bright,1);
  line([27,93,34,90,38,79,33,80,26,77]);line([21,86,27,88,35,85]);
  shell([29,52,43,49,51,57,47,69,39,75,26,70,22,59]);
  line([28,54,36,59,47,56,43,65,36,68,36,59]);
  shell([38,62,48,60,51,66,48,71,40,74,36,70],cap);
  line([38,63,40,68,50,65,40,68,41,73]);lug(29,63,5.4);
  // Far lift arm and articulated open jaws.
  part(.65);
  shell([60,19,76,15,86,20,90,31,80,37,69,34,63,30]);
  line([67,23,78,26,86,20,78,26,81,36]);
  line([82,27,87,24,83,31,88,28]);
  shell([77,34,86,31,88,41,85,49,78,48,75,43]);
  line([79,34,81,44,86,42]);
  shell([82,44,89,44,96,52,93,59,88,61,84,56,79,50]);
  line([84,47,90,53,95,52,90,53,88,60]);lug(82,46,3);
  line([88,60,83,67,87,71,87,67,91,63],bright,1.2);
  line([92,59,96,64,95,69,92,66,92,62],bright,1.2);
  // Power pack. The green face is segmented mesh, not a filled silhouette.
  part(.10);
  line([33,22,31,6],bright,1);line([37,21,37,12]);
  shell([25,20,36,15,54,15,62,28,47,40,24,33]);
  shell([32,23,50,17,69,23,74,31,70,44,59,50,39,45,31,37]);
  line([39,36,59,42,71,37,59,42,59,49],bright,1);
  for(let i=0;i<4;i++)line([44+3*i,39+i,44+3*i,45+i]);
  // Cab with a canted laminated viewport, and a roof bar.
  shell([37,21,42,11,53,8,65,11,72,18,73,28,63,35,45,32,37,27],cap);
  line([42,11,57,14,65,11,57,14,63,21,72,18],bright,1);
  shell([47,19,61,21,70,19,70,26,62,31,48,28],dark,bright,1.1);
  line([61,21,62,31],pale,1.1);line([54,20,55,29]);line([48,24,62,26,70,23],dim);
  line([50,13,47,18,43,25,44,30]);line([59,37,71,32],bright,1);
  // Near counterweight with exposed cooling vanes.
  part(.37);
  shell([13,27,19,19,32,17,43,22,46,35,38,43,20,40,12,35]);
  line([19,19,34,24,43,22,34,24,38,42],bright,1.1);
  line([13,27,26,31,35,30,44,27]);line([26,31,29,40]);
  for(let i=0;i<3;i++)line([18+i*4,23+i,17+i*4,27+i],detail,1.3);
  line([39,32,44,30,40,36,45,33]);lug(20,34,4);
  // Near shovel grab and tri-link coupler.
  part(.82);
  shell([14,39,25,41,24,50,18,55,11,51]);
  line([18,41,16,49,23,50]);lug(15,51,3.5);
  shell([11,51,18,52,23,59,20,66,14,69,8,64,8,56],cap);
  line([9,54,14,58,21,56,14,58,14,68]);line([16,61,21,59,16,65,20,63]);
  line([10,66,7,72,11,79,11,73,14,69],bright,1.2);
  line([17,68,20,73,17,78,16,73,14,69],bright,1.2);
  // Phosphor persistence and one faint moving raster band.
  const beam=(t*17)%120-5;
  c.fillStyle='#93ffa519';c.fillRect(3,beam,98,2);
  
  c.restore();
}
