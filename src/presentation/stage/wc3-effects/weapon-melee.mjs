// Four-faction melee weapon trajectories and confirmed-contact accents.
// Whiff strikes (s.missed === true) emit only weapon-motion arcs with zero
// impact sparks or dynamic pulse lights. Bone-sampled actors (s.boneRibbon)
// suppress procedural swing ribbons while keeping confirmed hit feedback.
import {hash,polar,sat} from './brush.mjs'
import {TAU,drawOrbContactAccent,isWhiff,lift,rawOf} from './weapon-shared.mjs'

const ANCIENT_MELEE = new Set([
  'etol','etoa','etoe','eaoe','eaom','eaow','eden','etrp','efon',
])
const BEAR_MELEE = new Set(['edcm','edoc','ngz1','ngz2','ngz3'])
const EARTH_CLEAVE = new Set(['Otch','otau','Ucrl','emtg','ngst','nggr','ngrk','npn3'])

function woodChips(b,at,seed,u,fade,reduced,withLeaves=false) {
  const n = reduced ? 2 : 5
  for (let i = 0; i < n; i++) {
    const a = seed + i * TAU / n
    const r = (4 + 14 * u) * (.6 + .5 * hash(seed + i * 9))
    const h = 7 * u * (.5 + hash(i + 3)) - 13 * u * u
    const q = polar(at, r, a, h)
    const tail = polar(at, r * .68, a, h * .6 + 1.4)
    b.ink.link(tail, q, .95 * fade, 0x6b4826, .82 * fade, .35)
    b.line(tail, q, .42 * fade, 0xffe0a6, .74 * fade, .15)
    if (withLeaves && i % 2 === 0) {
      if (!b.sprite('leaves', q, 9, 9, u * 12 + i, 0x7be84a, .85 * fade, a, true)) {
        b.light.tri(q, polar(q, 2.6, a + .7, 1.2), polar(q, 2.4, a - .7, -.8), 0x67e048, .76 * fade)
      }
    }
  }
}

export function drawCleave(b,s,to,age,spark,bolt) {
  const u = sat(age / .21)
  const fade = (1 - u) ** 1.35
  const {start,pal,seed} = s
  const raw = rawOf(s)
  const warClub = raw === 'emtg' && s.weaponSlot === 2
  const holy = raw === 'Hpal'
  const thunder = raw === 'Hmkg'
  const cavalry = raw === 'hkni'
  const earth = !warClub && EARTH_CLEAVE.has(raw)
  const yaw = Math.atan2(to.z - start.z, to.x - start.x)
  const pivot = start.clone().lerp(to, warClub ? .52 : .58)

  if (!s.boneRibbon) {
    const u1 = sat(u * 1.38), u0 = Math.max(0, u1 - (warClub ? .64 : .56))
    const outerR = warClub ? 30 : cavalry ? 26 : earth ? 25 : 23
    const innerR = warClub ? 10.5 : cavalry ? 13 : 11.5
    const steps = s.reduced ? 5 : 8
    const pose = (v,radius) => {
      if (warClub) {
        // Wide diagonal tree-trunk sweep across the front arc.
        const sweep = -1.32 + v * 2.54
        const up = 13 - v * 14 + Math.sin(v * Math.PI) * 4
        return polar(pivot, radius, yaw + sweep * .78, up)
      }
      const pitch = (cavalry ? 1.18 : 1.34) - v * 1.92
      const cant = (v - .5) * (cavalry ? .58 : .32)
      const forward = Math.cos(pitch) * radius
      const up = Math.sin(pitch) * radius + 8
      return polar(polar(pivot, forward, yaw + cant, up), radius * .12, yaw + Math.PI / 2)
    }
    let prevTip, prevRoot
    for (let i = 0; i <= steps; i++) {
      const v = u0 + (u1 - u0) * i / steps
      const seg = (i / steps) * fade
      const tip = pose(v, outerR), root = pose(v, innerR)
      if (prevTip) {
        b.ink.quad(prevRoot, prevTip, tip, root, warClub ? 0x4f351c : pal[2], (warClub ? .72 : .54) * seg)
        b.light.quad(prevRoot, prevTip, tip, root, pal[0], (holy ? .62 : .5) * seg)
        b.line(prevTip, tip, (warClub ? 3.1 : 2.5) * seg + .25, pal[1], .96 * seg)
      }
      prevTip = tip
      prevRoot = root
    }
  }

  if (!isWhiff(s) && u > .12) {
    const hitU = sat((u - .12) / .88)
    const hitFade = (1 - hitU) ** 1.5
    const at = to.clone().lerp(start, .18)
    const low = polar(at, 4, yaw, -6)
    b.line(polar(at, -10, yaw, 12), low, 2.2 * (1 - hitU), pal[1], hitFade)
    if (warClub) {
      woodChips(b, at, seed, hitU, hitFade, s.reduced, true)
      b.arc(at, 8 + 18 * hitU, yaw - 1.2, yaw + 1.2, 1.3, pal[0], .72 * hitFade, 0, true)
    } else if (holy) {
      b.line(lift(at, -9), lift(at, 11), 1.4 * hitFade, 0xfff8d2, .92 * hitFade)
      b.line(polar(at, -8, yaw + Math.PI / 2), polar(at, 8, yaw + Math.PI / 2), 1.4 * hitFade, 0xfff8d2, .92 * hitFade)
    } else if (thunder) {
      b.sprite('sparks', at, 26, 26, seed, pal[1], .85 * hitFade)
    } else if (earth) {
      b.arc(at, 7 + 16 * hitU, 0, TAU, 1.25, pal[0], .68 * hitFade, 0, true)
      if (!s.reduced) b.sprite('dust', lift(at, 4), 22, 16, hitU * 32, 0xa88463, .6 * hitFade, seed, true)
    }
    spark(b, at, pal, hitU, warClub ? 21 : 18, seed, s.reduced ? 3 : 6)
    drawOrbContactAccent(b, at, hitU, s, bolt)
  }
}

export function drawClaw(b,s,to,age,spark,bolt) {
  const {start,pal,seed} = s
  const raw = rawOf(s)
  const ancient = ANCIENT_MELEE.has(raw)
  const bear = BEAR_MELEE.has(raw)
  const dread = raw === 'Udre'
  const yaw = Math.atan2(to.z - start.z, to.x - start.x)
  const side = yaw + Math.PI / 2
  const at = to.clone().lerp(start, .2)

  if (!s.boneRibbon) {
    if (ancient) {
      // Sweeping gnarled ancient branch/root strike rather than thin beast claws.
      const u = sat(age / .2), fade = (1 - u) ** 1.4
      const u1 = sat(u * 1.35), u0 = Math.max(0, u1 - .52)
      const steps = s.reduced ? 4 : 7
      let prevTip, prevRoot
      for (let i = 0; i <= steps; i++) {
        const v = u0 + (u1 - u0) * i / steps
        const ang = yaw - 1.15 + v * 2.1
        const h = 15 - v * 21
        const tip = polar(at, 21, ang, h)
        const root = polar(at, 11, ang - .14, h * .65 + 2)
        const seg = (i / steps) * fade
        if (prevTip) {
          b.ink.quad(prevRoot, prevTip, tip, root, 0x4d341c, .76 * seg)
          b.light.quad(prevRoot, prevTip, tip, root, pal[0], .46 * seg)
          b.line(prevTip, tip, 2.1 * seg + .2, pal[1], .9 * seg)
        }
        prevTip = tip
        prevRoot = root
      }
    } else {
      const lanes = dread || (bear && !s.reduced) ? [-1.5, -.5, .5, 1.5] : [-1, 0, 1]
      const spread = bear ? 6.1 : dread ? 4.6 : 5.2
      for (let idx = 0; idx < lanes.length; idx++) {
        const k = lanes[idx]
        const localAge = age - idx * .016
        if (localAge < 0 || localAge >= .16) continue
        const u = sat(localAge / .16), fade = (1 - u) ** 1.5
        const base = polar(at, k * spread, side, Math.abs(k) * -1.1)
        const top = polar(polar(base, -5, yaw, bear ? 14 : 12), -3.4, side)
        const bot = polar(polar(base, 6, yaw, bear ? -12 : -10), 3.8, side)
        const head = top.clone().lerp(bot, sat(u * 1.45))
        const tail = top.clone().lerp(bot, sat(u * 1.45 - .72))
        const mid = tail.clone().lerp(head, .52)
        const w = bear ? 1.85 : 1.55
        b.ink.link(tail, mid, .4, dread ? 0x2b0824 : pal[2], .74 * fade, w)
        b.ink.link(mid, head, w, dread ? 0x2b0824 : pal[2], .74 * fade, .3)
        b.line(tail, mid, .25, pal[0], .86 * fade, w * .88)
        b.line(mid, head, w * .88, pal[0], .86 * fade, .2)
        b.line(tail, head, .56, pal[1], .96 * fade, .18)
      }
    }
  }

  if (!isWhiff(s)) {
    const u = sat(age / .18), fade = (1 - u) ** 1.6
    if (ancient || (raw === 'ugho' && s.weaponSlot === 2)) {
      woodChips(b, at, seed, u, fade, s.reduced, ancient)
    } else if (dread && !s.reduced) {
      b.sprite('whisp', at, 22, 22, u * 36, pal[0], .72 * fade)
    }
    spark(b, at, pal, u, ancient ? 16 : 13, seed, s.reduced ? 2 : 4)
    drawOrbContactAccent(b, at, u, s, bolt)
  }
}

export function drawTwin(b,s,to,age,spark,bolt) {
  const {start,pal,seed} = s
  const yaw = Math.atan2(start.z - to.z, start.x - to.x)
  const at = to.clone().lerp(start, .22)
  if (!s.boneRibbon) {
    const steps = s.reduced ? 4 : 6
    for (let hand = 0; hand < 2; hand++) {
      const local = age - hand * .036
      if (local < 0 || local >= .145) continue
      const u = sat(local / .145)
      const fade = Math.sin(sat(u * 1.15) * Math.PI) * (1 - u * .55)
      const dir = hand ? -1 : 1
      const tilt = hand ? -.34 : .38
      const u1 = sat(u * 1.32), u0 = Math.max(0, u1 - .44)
      let prevTip, prevRoot
      for (let i = 0; i <= steps; i++) {
        const v = u0 + (u1 - u0) * i / steps
        const ang = yaw + dir * (-1.18 + v * 2.15)
        const liftY = (v - .5) * 14 * tilt * 2 + (hand ? -2 : 3)
        const tip = polar(at, 19.5, ang, liftY)
        const root = polar(at, 13.8, ang, liftY * .72)
        const seg = (i / steps) * fade
        if (prevTip) {
          b.light.quad(prevRoot, prevTip, tip, root, pal[0], .42 * seg)
          b.line(prevTip, tip, 1.35 * seg + .18, 0xffffff, .94 * seg)
        }
        prevTip = tip
        prevRoot = root
      }
    }
  }
  if (!isWhiff(s)) {
    const u = sat(age / .19), fade = (1 - u) ** 2
    const cross = yaw + Math.PI / 2
    for (const slope of [-1, 1]) {
      const p0 = polar(at, -9.5, cross, -6.5 * slope)
      const p1 = polar(at, 9.5, cross, 6.5 * slope)
      b.line(p0, p1, 1.25 * fade, 0xffffff, .92 * fade)
    }
    spark(b, at, pal, u, 14, seed, s.reduced ? 3 : 5)
    drawOrbContactAccent(b, at, u, s, bolt)
  }
}

export function drawSlash(b,s,to,age,spark,bolt) {
  const {start,pal,seed} = s
  const raw = rawOf(s)
  const katana = raw === 'Obla'
  const runeblade = raw === 'Udea'
  const chakram = raw === 'Ewar'
  const harvestChop = (raw === 'hpea' || raw === 'opeo' || raw === 'ngir') && s.weaponSlot === 2
  const a = Math.atan2(start.z - to.z, start.x - to.x)
  const dur = katana ? .17 : .23
  const u = sat(age / dur)
  const fade = (1 - u) ** (katana ? 1.55 : 1.1)
  const at = to.clone().lerp(start, katana ? .18 : .14)

  if (!s.boneRibbon) {
    const steps = s.reduced ? 6 : 9
    if (katana) {
      // Single razor-thin high-speed diagonal Iai cut, distinct from 360° Bladestorm.
      const u1 = sat(u * 1.42), u0 = Math.max(0, u1 - .54)
      let prevTip, prevRoot
      for (let i = 0; i <= steps; i++) {
        const v = u0 + (u1 - u0) * i / steps
        const ang = a - 1.38 + v * 2.48
        const h = 13 - v * 22
        const tip = polar(at, 20.5, ang, h)
        const root = polar(at, 15.2, ang, h * .78)
        const seg = (i / steps) * fade
        if (prevTip) {
          b.light.quad(prevRoot, prevTip, tip, root, pal[0], .46 * seg)
          b.line(prevTip, tip, 1.45 * seg + .22, 0xffffff, .98 * seg)
        }
        prevTip = tip
        prevRoot = root
      }
      if (u < .65) {
        const chordA = polar(at, 19, a - 1.25, 11), chordB = polar(at, 19, a + .95, -8)
        b.line(chordA, chordB, .65 * fade, 0xffffff, .82 * fade)
      }
    } else if (chakram) {
      // Warden curved umbra chakram sweep with dark violet inner shadow.
      const r = 18.5
      let prevTip, prevRoot
      for (let i = 0; i <= steps; i++) {
        const v = i / steps
        const ang = a - 1.75 + u * .9 + v * 2.35
        const h = (v - .5) * -9
        const tip = polar(at, r, ang, h)
        const root = polar(at, r - 4.8, ang, h * .7)
        const seg = Math.sin(v * Math.PI) * fade
        if (prevTip) {
          b.ink.quad(prevRoot, prevTip, tip, root, 0x190d2e, .68 * seg)
          b.light.quad(prevRoot, prevTip, tip, root, pal[0], .48 * seg)
          b.line(prevTip, tip, 1.5 * seg + .16, pal[1], .94 * seg)
        }
        prevTip = tip
        prevRoot = root
      }
    } else {
      const r = runeblade ? 18.5 : harvestChop ? 14.5 : 17
      let prev, prevInner
      for (let i = 0; i <= steps; i++) {
        const frac = i / steps
        const ang = a - 1.6 + u + frac * 2.07
        const h = 11 - frac * 18
        const p = polar(at, r, ang, h)
        const inner = runeblade ? polar(at, r - 5, ang, h * .75) : undefined
        const bell = Math.sin(frac * Math.PI)
        if (prev) {
          if (runeblade && prevInner) {
            b.ink.quad(prevInner, prev, p, inner, 0x0c2c28, .6 * bell * fade)
            b.light.quad(prevInner, prev, p, inner, pal[0], .44 * bell * fade)
          }
          b.line(prev, p, bell * 2.8, pal[1], fade)
        }
        prev = p
        prevInner = inner
      }
    }
  }

  if (!isWhiff(s)) {
    if (harvestChop) woodChips(b, at, seed, u, fade, s.reduced, false)
    if (katana) {
      const slashA = polar(at, -11, a + Math.PI / 2, 7), slashB = polar(at, 11, a + Math.PI / 2, -7)
      b.line(slashA, slashB, 1.3 * fade, 0xffffff, .92 * fade)
    } else if (runeblade && !s.reduced) {
      b.sprite('whisp', at, 20, 22, u * 34, pal[0], .68 * fade)
    }
    spark(b, at, pal, u, harvestChop ? 12 : 16, seed, s.reduced ? 3 : 5)
    drawOrbContactAccent(b, at, u, s, bolt)
  }
}
