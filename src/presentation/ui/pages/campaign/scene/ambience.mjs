// Background passes precede the 3D actors. Foreground passes share their timebase.
// Coordinates are in the original 1402 × 1122 plate space.
const campaignAirArt = (() => {
  function sheet(size, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    draw(canvas.getContext('2d'));
    return canvas;
  }
  function radial(c, x, y, r, rgb, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
    g.addColorStop(.35, 'rgba(' + rgb + ',' + .38*a + ')');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g;
    c.fillRect(x-r, y-r, r*2, r*2);
  }
  const glow = rgb => sheet(80, c => radial(c,40,40,40,rgb,1));
  const motes = Array.from({length: 100}, (_,j) => ({
    x: (.75487766*j+.23) % 1, y: (.56984029*j+.42) % 1,
    s: (.41421356*j+.81) % 1, p: 2.399963*j
  }));
  const smoke = sheet(128, c => {
    for (const {x,y,s,p} of motes.slice(0,40))
      radial(c,64+35*x*Math.cos(p),64+34*x*Math.sin(p),14+13*s,
        y < .4 ? '89,80,79' : '25,39,49', .19+.16*y);
  });
  // Prepaint one wing cycle so the distant swarm costs one draw per insect.
  const insect = Array.from({length: 20}, (_,j) => sheet(96, c => {
    c.translate(48,48);
    const q = Math.PI*.1*j, lift = Math.sin(q)*31, tip = Math.cos(q)*8;
    for (const side of [-1,1]) {
      c.save();
      c.scale(side,1);
      c.beginPath();
      c.moveTo(1,0);
      c.quadraticCurveTo(19,-lift*.87,40+tip*.6,-lift-5);
      c.quadraticCurveTo(32,-lift*.55+tip,1,3);
      c.fillStyle = '#8b2722';
      c.fill();
      c.strokeStyle = '#ff9f57';
      c.lineWidth = 1.2;
      c.stroke();
      c.restore();
    }
    c.fillStyle = '#320d20';
    c.fill(new Path2D('M-20 -12L-7 -4Q6 -8 13 4L21 6L10 8L9 18L5 8L-6 5L-16 14L-10 1Z'));
  }));
  return {motes, smoke, insect, fire:glow('255,76,9'), amber:glow('255,190,83'),
    ice:glow('75,193,255'), gleam:glow('238,255,255'),
    left:new Path2D('M0 -1L-.39 .14L0 1Z'), right:new Path2D('M0 -1L.32 -.09L0 1Z')};
})();

export function paintAir(ctx, i, t, foreground) {
  const {sin,cos,PI,min,max,exp} = Math;
  const {motes,smoke,insect,fire,amber,ice,gleam,left,right} = campaignAirArt;
  const opacity = ctx.globalAlpha;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  function sprite(image,x,y,r,a,h=r) {
    ctx.globalAlpha = opacity*a;
    ctx.drawImage(image,x-r,y-h,2*r,2*h);
  }
  if (foreground) {
    // Keep the near field low on the actors' side, independent of camera motion.
    const count = 32-4*i, speed = [.18,.074,.049][i];
    for (let n=0; n<count; n++) {
      const {x,y,s,p} = motes[n], near = n%6 === 0;
      const u = (y + t*speed*(.7+.67*s)) % 1;
      const px = x*1280 + (i===0 ? 312*u-127 : 31*sin(t*1.4+p)) + 14*sin(t*3+p);
      const limit = min(1,max(0,(x-.28)*4));
      const py = 1150-u*(805-limit*419) + 8*cos(t*3+p);
      const a = sin(PI*u)*(.7+.3*sin(4*t+p))*(near ? .45 : .89);
      const r = (1.6+2.5*s)*(near ? 2.1 : 1);
      sprite(i===2 ? ice : fire,px,py,r*4.2,.38*a);
      if (i===0) {
        ctx.save();
        ctx.translate(px,py);
        ctx.rotate(-1.1+limit*.23+.22*cos(t*4+p));
        sprite(amber,0,0,r*2.3,a,r*.69);
        ctx.restore();
      } else {
        sprite(i===2 ? gleam : amber,px,py,r,a);
        if (i===2 && n%4===0) sprite(ice,px,py,r*.6,a,r*4);
      }
    }
  } else if (i===1) {
    sprite(fire,172,252,73,.13 + .08*sin(2*t));
    sprite(fire,514,529,53,.22 + .18*sin(2.1*t),37);
    // Fly out from the eclipse in three depth bands. Heading, migration speed,
    // wingbeat and body bob vary separately so the formation can stretch.
    ctx.globalCompositeOperation = 'source-over';
    for (let n=0; n<motes.length; n++) {
      const {x,y,s,p} = motes[n], depth = n<64 ? .16 : n<91 ? .48 : 1;
      const u = (x + t*(.052 + .115*depth + .013*s)) % 1;
      const px = 141 + 661*u - 46*sin(PI*u);
      const py = 168 + 236*u + 40*sin(PI*u*1.74) + (y-.5)*(45+78*depth+38*u)
        + (4+3*depth)*sin(4*t+p) + 21*depth*sin(7*u+t*.85);
      const size = 2 +(6+14*s)*depth*(.57+1.3*u);
      const frame = Math.floor((t*(5.4+2.1*s-depth) + y)*20)%20;
      sprite(insect[frame],px,py,size,min(1,8*u,6*(1-u))*(.63+.37*depth));
    }
  } else if (i===2) {
    // Two foreshortened orbits pass behind the moon on their far arcs.
    for (let k=0; k<2; k++) {
      ctx.save();
      ctx.translate(270,180);
      ctx.rotate(k ? .27 : -.31);
      const q = k ? -t*.41+2.35 : t*.58+.27, speed = k ? -1 : 1;
      const rx = k ? 212 : 263, ry = k ? 48 : 65;
      for (let j=0; j<40; j++) {
        const angle = q - j*.028*speed;
        const x = rx*cos(angle), y = ry*sin(angle);
        const fade = y<0 ? min(1,max(0,(x*x+y*y-8300)/3700)) : 1;
        const a = fade*(1-j/40)*(k ? .63 : .91);
        if (!a) continue;
        if (!j) {
          sprite(ice,x,y,21,a);
          sprite(gleam,x,y,5,a);
        }
        const path = new Path2D();
        path.ellipse(0,0,rx,ry,0,angle,angle-speed*.028,speed>0);
        ctx.strokeStyle = '#94deff';
        ctx.lineWidth = .65 + a;
        ctx.globalAlpha = opacity*a;
        ctx.stroke(path);
      }
      ctx.restore();
    }
    for (let n=0; n<9; n++) {
      const {x,y,s,p} = motes[n], q = t*(.53+.57*s)+p;
      const px = 39 + 656*x + 18*sin(q*.84), py = 75 + y*518 + 19*cos(q*.68);
      const r = 6 + 10*s, a = .46+.46*cos(q)**4;
      sprite(ice,px,py,2*r,.47*a);
      ctx.save();
      ctx.translate(px,py);
      ctx.rotate(.49*sin(q*.71));
      ctx.scale(r*(.15+.85*Math.abs(sin(q))),r);
      ctx.globalAlpha = opacity*a;
      ctx.fillStyle = '#c9f6ff';
      ctx.fill(left);
      ctx.globalAlpha = opacity*(1-a);
      ctx.fillStyle = '#74aaff';
      ctx.fill(right);
      ctx.restore();
    }
    for (let n=0; n<32; n++) {
      const {x,y,s,p} = motes[n];
      sprite(gleam,26+712*x,26+507*y,2+4*s,.76*(.5+.5*sin(2*t+p))**4);
    }
  } else {
    // Rising smoke follows the existing wind along the ridgeline.
    for (const [x,y,s,offset,period] of [[294,430,1,.46,4.6],[408,445,.79,3.4,5.3],[559,469,.53,1.9,5.7]]) {
      ctx.globalCompositeOperation = 'source-over';
      for (let j=0; j<9; j++) {
        const u = (t*.117+j/9+offset)%1;
        const px = x - (133*u+50*u*u)*s + 9*sin(11*u+offset+t*.64);
        const py = y - (13+148*u)*s + 4*cos(11*u+t);
        sprite(smoke,px,py,(27+67*u)*s,.61*sin(PI*u)*(1-.61*u));
      }
      ctx.globalCompositeOperation = 'lighter';
      const age = (t+offset)%period-.62;
      if (age < 0) {
        const u = 1+age/.62;
        ctx.save();
        ctx.translate(x+278*(1-u),y-111+19*u+92*u*u);
        ctx.rotate(-Math.atan((19+184*u)/278));
        sprite(fire,8,0,23,min(1,u*8)*.82,5);
        sprite(amber,0,0,11,min(1,u*8),2.4);
        ctx.restore();
      }
      const flash = age < 0 ? 0 : exp(-5.3*age);
      sprite(fire,x,y-8*s,(57+42*flash)*s,.26+.13*sin(9*t+x)+.07*sin(17*t-y)+.51*flash,50*s);
      sprite(amber,x,y-5*s,43*s,.96*flash,31*s);
      if (flash>.015) {
        for (let j=0; j<8; j++) {
          const p = motes[j];
          const px = x + (p.x-.5)*91*age*s;
          const py = y + (56*age*age-(48+66*p.y)*age)*s;
          sprite(amber,px,py,4*s,Math.sqrt(flash));
        }
      }
    }
  }
  ctx.restore();
}
