// Shared deterministic helpers, trajectories, release flashes and hero-orb
// elemental overlays for Warcraft four-faction weapon rendering.
import {hash,point,polar,sat} from './brush.mjs'
import {ORB_TONES,palette} from './plans.mjs'

export const TAU = Math.PI * 2
export const lift = (p,h) => point(p.x,p.y+h,p.z)

export function safeDir(from,to) {
  const d = to.clone().sub(from)
  const len = d.length()
  return len > 1e-4 ? d.multiplyScalar(1 / len) : point(1,0,0)
}

export function perpSide(dir) {
  const len = Math.hypot(dir.x, dir.z)
  return len > 1e-4 ? point(-dir.z / len, 0, dir.x / len) : point(0, 0, 1)
}

export function orthoUp(dir,side=perpSide(dir)) {
  const u = side.clone().cross(dir)
  const len = u.length()
  return len > 1e-4 ? u.multiplyScalar(1 / len) : point(0, 1, 0)
}

export function rawOf(s) {
  if (s.weaponRaw) return s.weaponRaw
  return s.key?.startsWith('wcfx_u') ? s.key.slice(6) : undefined
}

export function parabola(start,to,arch,u) {
  const p = start.clone().lerp(to, u)
  p.y += 4 * arch * u * (1 - u)
  return p
}

export function orbPalette(orb,fallback) {
  const tone = orb ? ORB_TONES[orb] : undefined
  return (tone && palette[tone]) || fallback
}

export function isWhiff(s) {
  // A tracked missile can reach its timer with no damage confirmation.
  // Untracked artillery still lands at the committed ground point.
  return Boolean(s.pkbImpact || (s.missed || s.needsHit) && !s.confirmed)
}

export function trailSteps(s,full,reduced=Math.max(2,Math.ceil(full*.5))) {
  return s.reduced ? reduced : full
}

/** Short directional release flash at muzzle, bow, spire crystal or hand. */
export function drawReleaseFlash(b,start,dir,pal,age,size=11,windowSec=.085) {
  if (age < 0 || age >= windowSec) return
  const fade = (1 - age / windowSec) ** 1.6
  const tip = start.clone().addScaledVector(dir, size * (.6 + .55 * (1 - fade)))
  b.glow(start, size * 1.15, pal[0], .74 * fade)
  b.glow(start, size * .48, pal[1], .95 * fade)
  b.line(start, tip, size * .18 * fade + .15, pal[1], .9 * fade, .12, 0)
}

/** Orbiting elemental motif when a ranged hero shot carries an active orb. */
export function drawOrbFlightAccent(b,p,dir,age,s,bolt) {
  const orb = s.orb
  if (!orb) return
  const pal = orbPalette(orb, s.pal)
  const spin = age * 19 + s.seed
  const side = perpSide(dir)
  const orbit = p.clone()
    .addScaledVector(side, Math.cos(spin) * 6.4)
    .add(point(0, Math.sin(spin) * 5.2, 0))
  if (orb === 'fire') {
    b.glow(orbit, 6.2, pal[0], .88)
    b.sprite('flame', orbit, 13, 15, age * 24, pal[1], .82)
    if (!s.reduced) b.ink.glow(p.clone().addScaledVector(dir, -7), 4.8, 0x3b1b12, .45)
  } else if (orb === 'frost') {
    const tail = orbit.clone().addScaledVector(dir, -5.5)
    b.shard(tail, orbit, 2.6, pal, .9)
    if (!s.reduced) b.sprite('snow', orbit, 11, 11, age * 10, pal[1], .75)
  } else if (orb === 'lightning') {
    if (bolt) bolt(b, p, orbit, pal, s.seed + Math.floor(age * 32), .86, .75)
    else b.line(p, orbit, .85, pal[1], .92)
    b.glow(orbit, 5.5, pal[1], .9)
  } else if (orb === 'venom') {
    b.ink.glow(orbit, 3.6, 0x184414, .72)
    b.glow(orbit, 5.4, pal[0], .9)
    if (!s.reduced) {
      const drop = lift(orbit, -3.5 - (age * 18 % 4))
      b.line(orbit, drop, .7, pal[1], .78, .2, 0)
    }
  } else if (orb === 'corruption') {
    b.ink.glow(orbit, 5.2, 0x1f0d2b, .84)
    b.arc(p, 7.2, spin, spin + 2.5, .62, pal[0], .82)
    b.glow(orbit, 4.8, 0x8ef84a, .65)
  } else if (orb === 'darkness') {
    b.ink.glow(p, 7.4, 0x110720, .82)
    b.ink.glow(orbit, 4.6, 0x160a2a, .86)
    b.arc(p, 7.5, spin, spin + 2.3, .58, pal[0], .78)
  }
}

/** Elemental contact burst added when an orb-imbued melee or ranged attack hits. */
export function drawOrbContactAccent(b,to,u,s,bolt) {
  const orb = s.orb
  if (!orb || isWhiff(s) || u < 0 || u >= 1) return
  const pal = orbPalette(orb, s.pal)
  const fade = (1 - u) ** 1.85
  const count = s.reduced ? 3 : 6
  if (orb === 'fire') {
    b.sprite('flame', lift(to, 5 + 8 * u), 22, 26, u * 12, pal[1], .85 * fade)
    b.arc(to, 6 + 15 * u, 0, TAU, .9, pal[0], .72 * fade)
    for (let i = 0; i < count; i++) {
      const a = s.seed + i * TAU / count
      const q = polar(to, (4 + 16 * u) * (.6 + .5 * hash(s.seed + i)), a, 4 + 11 * u - 14 * u * u)
      b.glow(q, 3.6, i % 2 ? pal[0] : pal[1], .86 * fade)
    }
  } else if (orb === 'frost') {
    b.sprite('cold', to, 24, 28, u * 16, pal[1], .84 * fade)
    b.arc(to, 5 + 14 * u, 0, TAU, .85, pal[1], .76 * fade)
    for (let i = 0; i < count; i++) {
      const a = s.seed + i * TAU / count
      const tip = polar(to, 6 + 14 * u, a, 3 + 8 * Math.sin(u * Math.PI))
      b.shard(polar(to, 2 + 5 * u, a, 1), tip, 2.2, pal, .84 * fade)
    }
  } else if (orb === 'lightning') {
    b.sprite('sparks', to, 28, 28, s.seed + Math.floor(u * 12), pal[1], .9 * fade)
    for (let i = 0; i < (s.reduced ? 2 : 4); i++) {
      const a = s.seed + i * TAU / 4 + u * 1.4
      const end = polar(to, 8 + 16 * u, a, (hash(s.seed + i * 5) - .35) * 16)
      if (bolt) bolt(b, to, end, pal, s.seed + i * 19 + Math.floor(u * 16), .84 * fade, .78)
      else b.line(to, end, .9, pal[1], .88 * fade, .15, 0)
    }
  } else if (orb === 'venom') {
    b.ink.glow(to, 7.5 * (1 - u * .3), 0x163d12, .68 * fade)
    b.sprite('whisp', to, 26, 26, u * 40, pal[0], .78 * fade)
    for (let i = 0; i < count; i++) {
      const a = s.seed + i * TAU / count
      const r = (4 + 15 * u) * (.65 + .45 * hash(s.seed + i * 7))
      const h = 7 * u - 16 * u * u
      const q = polar(to, r, a, h)
      b.line(polar(to, r * .6, a, h * .5 + 2), q, 1.05, pal[0], .86 * fade, .25)
      b.glow(q, 3.8, pal[1], .8 * fade)
    }
  } else if (orb === 'corruption') {
    b.ink.glow(to, 10 * (1 - u * .25), 0x1d0b29, .82 * fade)
    b.arc(to, 6 + 17 * u, u * 5, u * 5 + 4.4, 1.15, pal[0], .84 * fade)
    b.arc(to, 4 + 12 * u, -u * 6, -u * 6 + 3.6, .75, 0x84f53e, .72 * fade)
    b.sprite('whisp', to, 28, 28, u * 46, pal[0], .8 * fade)
  } else if (orb === 'darkness') {
    b.ink.glow(to, 11.5 * (1 - u * .2), 0x10061e, .88 * fade)
    b.arc(to, 5 + 16 * u, 0, TAU, 1.0, pal[0], .78 * fade)
    for (let i = 0; i < count; i++) {
      const a = s.seed + i * TAU / count - u * 1.2
      const q = polar(to, 5 + 15 * u, a, (hash(i + s.seed) - .5) * 12 * u)
      b.ink.link(to, q, 1.6 * fade, 0x18092c, .76 * fade, .3)
      b.line(to, q, .65 * fade, pal[1], .82 * fade, .12)
    }
  }
}
