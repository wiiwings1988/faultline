// Four-faction ballistic, firearm, thrown, glaive and siege weapon trajectories.
import {hash,point,polar,sat} from './brush.mjs'
import {
  TAU,drawOrbContactAccent,drawOrbFlightAccent,drawReleaseFlash,
  isWhiff,lift,orthoUp,parabola,perpSide,rawOf,safeDir,trailSteps,
} from './weapon-shared.mjs'

export function glaiveRotor(b,center,spin,radius,pal,alpha,hasSkin,wings=3) {
  const [hue,hot,dark] = pal
  const arcSpan = wings === 2 ? 1.65 : 1.24
  for (let k = 0; k < wings; k++) {
    const a = spin + k * TAU / wings
    b.arc(center, radius, a, a + arcSpan, .92, hot, alpha * .92)
    b.arc(center, radius + 1.5, a - .12, a + arcSpan - .12, .54, hue, alpha * .54)
    if (!hasSkin) {
      const hub = polar(center, radius * .2, a - .32)
      const mid = polar(center, radius * .8, a + .34, 1.1)
      const tip = polar(center, radius * 1.08, a + arcSpan * .88)
      b.ink.tri(hub, mid, tip, dark, alpha * .88)
      b.light.tri(hub, mid, tip, hot, alpha * .44, alpha * .76, alpha * .96)
    }
  }
}

/** Dwarven long rifle (muzzle flame cone, gunpowder smoke puff, grit chips)
 * and Gyrocopter twin AA machine-gun tracer bursts. */
export function drawBullet(b,s,to,age,spark) {
  const {start,pal,seed} = s
  const raw = rawOf(s)
  const dir = safeDir(start, to)
  const side = perpSide(dir)

  if (raw === 'hgyr') {
    const a = sat(1 - age / .15)
    if (a > 0) {
      for (const sign of [-1, 1]) {
        const m = start.clone().addScaledVector(side, sign * 3.4)
        const tgt = to.clone().addScaledVector(side, sign * 1.8)
        const stab = m.clone().addScaledVector(dir, 7 * a + 3)
        b.line(m, stab, 1.45 * a, pal[1], .95 * a, .2, 0)
        b.line(m, tgt, .58, pal[1], a * .9, .36, a * .55)
        b.glow(m, 9, pal[0], a * .82)
      }
      if (!s.reduced) {
        const puff = start.clone().addScaledVector(dir, 6 + 10 * (1 - a))
        if (!b.sprite('dust', puff, 15, 13, age * 40, 0x93867a, .42 * a, seed, true)) {
          b.ink.glow(puff, 5, 0x5c524a, .32 * a)
        }
      }
    }
    if (!isWhiff(s) && age < .2) {
      spark(b, to, pal, age / .2, 11, seed, s.reduced ? 3 : 5)
    }
    return
  }

  // Dwarven Rifleman (hrif) & hidden wc_bullet: directional muzzle flame + expanding smoke + debris.
  const flashA = sat(1 - age / .095)
  if (flashA > 0) {
    const jet = start.clone().addScaledVector(dir, 11 + 5 * (1 - flashA))
    b.line(start, jet, 2.3 * flashA, pal[1], .96 * flashA, .3, 0)
    for (const sign of [-1, 1]) {
      const petal = start.clone().addScaledVector(dir, 5.5).addScaledVector(side, sign * 3.8 * flashA)
      b.line(start, petal, 1.25 * flashA, pal[0], .86 * flashA, .18, 0)
    }
    b.glow(start, 16, pal[0], flashA)
    b.glow(start, 6.5, 0xffffff, flashA * 1.1)
  }
  const smokeU = sat(age / .23), smokeFade = (1 - smokeU) ** 1.45
  if (smokeFade > 0) {
    const count = s.reduced ? 1 : 2
    for (let i = 0; i < count; i++) {
      const drift = start.clone()
        .addScaledVector(dir, 6 + (13 + i * 6) * smokeU)
        .addScaledVector(side, (hash(seed + i * 7) - .5) * 7 * smokeU)
      drift.y += (3 + i * 3.5) * smokeU
      const w = 13 + 15 * smokeU + i * 4
      if (!b.sprite('wispy', drift, w, w * .85, smokeU * 3 + i, 0xb7aba0, .46 * smokeFade, seed + i, true) &&
          !b.sprite('dust', drift, w, w * .85, smokeU * 48 + i, 0xa89b8e, .44 * smokeFade, seed + i, true)) {
        b.ink.glow(drift, w * .42, 0x6c6158, .36 * smokeFade)
      }
    }
  }
  const traceA = sat(1 - age / .15)
  if (traceA > 0) {
    b.line(start, to, 1.15 * traceA, pal[0], .44 * traceA, .75 * traceA, .26 * traceA)
    b.line(start, to, .55, 0xfff8e2, traceA, .35, traceA * .66)
  }
  if (!isWhiff(s) && age < .24) {
    const hitU = sat(age / .24), hitFade = (1 - hitU) ** 1.8
    const chips = s.reduced ? 2 : 5
    for (let i = 0; i < chips; i++) {
      const ang = seed + i * TAU / chips
      const r = (3 + 13 * hitU) * (.6 + .5 * hash(seed + i * 11))
      const h = 8 * hitU * (.5 + hash(i + 3)) - 14 * hitU * hitU
      const q = polar(to, r, ang, h)
      q.y = Math.max(q.y, b.height(q.x, q.z) + 1.2)
      if (!b.sprite('grit', q, 7.5, 7.5, i % 9, 0xc2b09c, .76 * hitFade, ang, true)) {
        b.ink.link(polar(to, r * .65, ang, h * .6 + 1), q, .8 * hitFade, 0x6e5f53, .76 * hitFade, .25)
      }
    }
    spark(b, to, pal, hitU, 13, seed, s.reduced ? 3 : 6)
  }
}

export function drawCannon(b,s,to,age,spark) {
  const {start,pal,seed} = s
  const dir = safeDir(start, to)
  const muzzleFade = sat(1 - age / .22)
  if (muzzleFade > 0) {
    const u = 1 - muzzleFade
    const plume = start.clone().addScaledVector(dir, 11 + 15 * u)
    b.glow(start, 22, pal[0], muzzleFade)
    b.glow(start, 9, pal[1], muzzleFade * 1.25)
    b.line(start, plume, 4.1 * muzzleFade, pal[1], muzzleFade, .9, 0)
    b.arc(start.clone().addScaledVector(dir, 4 + 6 * u), 5 + 10 * u, 0, TAU, .85, pal[0], .62 * muzzleFade)
    if (!b.sprite('dust', plume, 28 + 10 * u, 23 + 8 * u, u * 40, 0x8f7d6e, muzzleFade * .68, seed, true)) {
      b.ink.glow(plume, 9.5 + 3 * u, 0x5c4c42, muzzleFade * .5)
    }
  }
  const trace = sat(1 - age / .11)
  if (trace > 0) {
    b.line(start, to, 2.1 * trace, pal[0], .58 * trace, 1.15 * trace)
    b.line(start, to, .82 * trace, pal[1], .96 * trace, .48 * trace)
  }
  if (!isWhiff(s)) {
    const hitU = sat(age / .28), hitFade = (1 - hitU) ** 1.8
    if (hitU < 1 && !s.reduced) {
      b.sprite('blast', to, 32, 32, hitU * 48, pal[1], .82 * hitFade)
    }
    spark(b, to, pal, hitU, 24, seed, s.reduced ? 5 : 10)
  }
}

function bombAt(start,to,u) {
  const p = start.clone().lerp(to, u)
  p.y = start.y + (to.y - start.y) * (u * u) + 5 * u * (1 - u)
  return p
}

export function drawBomb(b,models,s,to,age,spark) {
  const travel = Math.max(.05, s.travel)
  const impact = age - s.travel
  const {start,pal,seed,key} = s
  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const p = bombAt(start, to, u)
    const prev = bombAt(start, to, Math.max(0, u - .045))
    const dir = safeDir(prev, p)
    const skin = key && models.render(key, p, dir, age, travel, .95)
    const steps = trailSteps(s, 5, 3)
    const span = Math.min(u, .14 / travel)
    let last = p
    for (let j = 1; j <= steps; j++) {
      const q = bombAt(start, to, Math.max(0, u - span * j / steps))
      const fade = 1 - j / (steps + 1)
      b.ink.link(last, q, 2.1 * fade, 0x3a2f29, .46 * fade)
      b.line(last, q, .68 * fade, pal[0], .78 * fade)
      if (!s.reduced || j === 1) {
        b.sprite('dust', q, 15 + j * 2, 15 + j * 2, age * 34 + j, 0x846f5e, .34 * fade, j, true)
      }
      last = q
    }
    if (!skin) {
      b.ink.glow(p, 5.6, 0x26201d, .92)
      b.shard(prev.clone().addScaledVector(dir, -7), p, 4.6, [0x7d6e64, pal[1], 0x241d1a], .95)
      b.glow(prev, 5.2, pal[1], .94)
    }
    b.sprite('flame', prev, 14, 16, age * 24, pal[1], .76)
    b.glow(p, 9.5, pal[0], .68)
    return
  }
  if (impact < 0) return
  const u = sat(impact / .34), fade = (1 - u) ** 2
  const ringR = (10 + Math.max(22, s.radius) * .88) * sat(u * 1.35)
  b.arc(to, ringR, 0, TAU, 1.8, pal[0], fade * .82, .6, true)
  const plumes = s.reduced ? 4 : 8
  for (let i = 0; i < plumes; i++) {
    const a = seed + i * TAU / plumes
    const d = (6 + 25 * u) * (.64 + .46 * hash(seed + i * 7))
    const q = polar(to, d, a, 3 + 12 * u * (.55 + hash(i + 3)))
    q.y = Math.max(q.y, b.height(q.x, q.z) + 2.4)
    if (!b.sprite('dust', q, 24 + 14 * u, 17 + 10 * u, u * 48 + i, 0xb89573, fade * .78, i * .7, true)) {
      b.ink.glow(q, 8 + 4.5 * u, 0x7b6048, fade * .54, .68)
    }
  }
  const core = lift(to, 6)
  b.sprite('blast', core, 38, 38, u * 52, pal[1], fade * .9)
  spark(b, core, pal, u, 24, seed, s.reduced ? 4 : 9)
}

function bouncePoint(s,to,u) {
  const p = s.start.clone().lerp(to, u)
  const dx = to.x - s.start.x, dz = to.z - s.start.z
  const dist = Math.hypot(dx, dz)
  const bend = ((s.hop % 2) ? -1 : 1) * Math.min(22, Math.max(7, dist * .18))
  const env = Math.sin(u * Math.PI)
  if (dist > 1e-3) {
    p.x += (-dz / dist) * bend * env
    p.z += (dx / dist) * bend * env
  }
  p.y += 7 * env
  return p
}

export function drawGlaive(b,models,s,to,age,spark,bolt) {
  const {pal,seed,key,plan:{shape}} = s
  const raw = rawOf(s)
  if (shape === 'bounce') {
    const sweep = Math.max(.06, s.travel)
    const fade = sat((s.life - age) / .17)
    const u1 = sat(age / sweep), u0 = sat((age - .15) / sweep)
    const steps = trailSteps(s, 8, 4)
    let prev = bouncePoint(s, to, u0)
    for (let i = 1; i <= steps; i++) {
      const v = u0 + (u1 - u0) * i / steps
      const cur = bouncePoint(s, to, v)
      const k = i / steps
      b.line(prev, cur, (1.1 + 3.4 * k) * fade, pal[0], .38 * fade * k)
      b.line(prev, cur, (.35 + 1.15 * k) * fade, 0xffffff, .94 * fade * k)
      prev = cur
    }
    if (age < sweep + .05) {
      const head = bouncePoint(s, to, u1)
      const behind = bouncePoint(s, to, Math.max(0, u1 - .04))
      const dir = safeDir(behind, head)
      const skin = key && models.render(key, head, dir, age, s.life, .92)
      glaiveRotor(b, head, age * 22 + seed, 13.5, pal, fade, skin, 3)
      b.glow(head, 13, pal[0], .72 * fade)
    }
    if (!isWhiff(s) && age < .15) {
      const flash = (1 - age / .15) ** 2
      b.glow(to, 12, pal[1], .82 * flash)
      b.arc(to, 9 + 7 * (age / .15), seed, seed + 2.4, .85, 0xffffff, .85 * flash)
    }
    return
  }

  const siegeBlade = raw === 'ebal' || key === 'wcfx_uebal'
  const twinGlaive = raw === 'hspt' || raw === 'Oshd'
  const darkVengeance = raw === 'even' || raw === 'espv'
  const vorpal = siegeBlade && s.weaponSlot === 2
  const travel = Math.max(.01, s.travel), impact = age - s.travel

  if (age < s.travel && s.travel > 0) {
    const dir0 = safeDir(s.start, to)
    if (siegeBlade && age < .09) {
      // Ballista rail launch snap along the thrower arm.
      const f = (1 - age / .09) ** 1.5
      const railEnd = s.start.clone().addScaledVector(dir0, 18)
      b.line(s.start, railEnd, 2.6 * f, pal[1], .92 * f, .4, 0)
      b.glow(s.start, 16, pal[0], .8 * f)
    } else {
      drawReleaseFlash(b, s.start, dir0, pal, age, 10)
    }

    const u = sat(age / travel)
    const arch = siegeBlade ? Math.min(18, s.arch * .65) : s.arch
    s.emitterArch = arch
    const posAt = v => {
      const q = parabola(s.start, to, arch, v)
      if (!siegeBlade && !twinGlaive) {
        // Subtle lateral crescent curve on Huntress moon-glaive flight.
        const side = perpSide(dir0)
        q.addScaledVector(side, Math.sin(v * Math.PI) * 5.5 * (seed % 2 ? 1 : -1))
      }
      return q
    }
    s.emitterPoint = posAt
    const p = posAt(u), prev = posAt(Math.max(0, u - .025))
    const dir = safeDir(prev, p)
    const skin = key && models.render(key, p, dir, age, travel, siegeBlade ? 1.35 : 1)
    const tail = Math.min(u, (siegeBlade ? .16 : .125) / travel)
    const steps = trailSteps(s, 7, 4)
    const side = perpSide(dir)
    let last = p
    for (let j = 1; j <= steps; j++) {
      const q = posAt(Math.max(0, u - tail * j / steps))
      const k = 1 - j / (steps + 1)
      if (darkVengeance) b.ink.link(last, q, 4.8 * k, 0x170b2b, .72 * k)
      b.line(last, q, (siegeBlade ? 7.2 : 4.4) * k, pal[0], .38 * k)
      b.line(last, q, (siegeBlade ? 2.1 : 1.25) * k, twinGlaive ? pal[1] : 0xffffff, .94 * k)
      if (siegeBlade && !s.reduced) {
        // Twin outer blade-tip vortex ribbons emphasize the giant thrower disc.
        for (const sign of [-1, 1]) {
          b.line(last.clone().addScaledVector(side, sign * 15 * k),
            q.clone().addScaledVector(side, sign * 15 * k), .75 * k, 0xffffff, .68 * k)
        }
      }
      last = q
    }
    if (darkVengeance) b.ink.glow(p, 11, 0x140826, .84)
    const rotorR = siegeBlade ? 22.5 : twinGlaive ? 14.5 : 15.5
    glaiveRotor(b, p, age * (vorpal ? 26 : 18) + seed, rotorR, pal, 1, skin, twinGlaive ? 2 : 3)
    if (raw === 'Oshd' && !s.reduced) {
      b.sprite('whisp', prev, 22, 22, age * 42, 0xb66cff, .56)
    }
    drawOrbFlightAccent(b, p, dir, age, s, bolt)
    b.glow(p, siegeBlade ? 21 : 15, pal[0], skin ? .58 : .95)
    return
  }

  if (impact >= 0) {
    const u = sat(impact / .32), fade = (1 - u) ** 2
    const dir = safeDir(s.start, to)
    if (siegeBlade) {
      // Heavy slicing ground scar + Vorpal through-cut streak.
      const cutBack = to.clone().addScaledVector(dir, -12)
      const cutFwd = to.clone().addScaledVector(dir, vorpal ? 26 * sat(u * 1.6) : 14)
      b.line(cutBack, cutFwd, 2.8 * fade, 0xffffff, .95 * fade, .6, 0)
      b.arc(to, (10 + Math.max(18, s.radius) * .75) * sat(u * 1.4), 0, TAU, 1.4, pal[0], .74 * fade, 0, true)
    }
    spark(b, to, pal, u, siegeBlade ? 26 : 19, seed, s.reduced ? 4 : (siegeBlade ? 10 : 7))
    drawOrbContactAccent(b, to, u, s, bolt)
  }
}

/** Ashenvale bowstring snap-to-arrow release, Elune starlight arrows, and
 * Human/Orc tower heavy ballista bolts. */
export function drawArrow(b,models,s,to,age,spark,bolt) {
  const travel = Math.max(.01, s.travel), impact = age - s.travel
  const {start,pal,seed,key} = s
  const raw = rawOf(s)
  const towerBolt = raw === 'hgtw' || raw === 'owtw' || key === 'wcfx_uhgtw' || key === 'wcfx_uowtw'
  const starArrow = raw === 'Emoo'
  const darkArrow = raw === 'Nbrn'
  const seaArrow = raw === 'Nngs' || key === 'wcfx_uNngs'
  const dir0 = safeDir(start, to)
  const side0 = perpSide(dir0)

  // Bowstring snap-to-arrow handoff during initial 0.078s (bow units only).
  if (!towerBolt && age >= 0 && age < .078) {
    const u = age / .078, fade = (1 - u) ** 1.35
    const limbSpan = 10.5
    const limbBack = start.clone().addScaledVector(dir0, -2.2)
    const topLimb = limbBack.clone().addScaledVector(side0, limbSpan * .62).add(point(0, limbSpan * .78, 0))
    const botLimb = limbBack.clone().addScaledVector(side0, -limbSpan * .62).add(point(0, -limbSpan * .78, 0))
    const snapFwd = -5.5 * (1 - sat(u * 1.65)) + Math.sin(u * Math.PI * 5) * 1.4 * (1 - u)
    const nock = start.clone().addScaledVector(dir0, snapFwd)
    b.line(topLimb, nock, .52 * fade + .12, pal[1], .88 * fade)
    b.line(botLimb, nock, .52 * fade + .12, pal[1], .88 * fade)
    b.glow(nock, starArrow ? 12 : 7.5, pal[1], .82 * fade)
  } else if (towerBolt && age >= 0 && age < .09) {
    // Tower embrasure firing flash & timber dust puff.
    drawReleaseFlash(b, start, dir0, pal, age, 13, .09)
    if (!s.reduced) {
      const puff = start.clone().addScaledVector(dir0, 7)
      b.sprite('dust', puff, 16, 14, age * 36, 0xa89279, .45 * (1 - age / .09), seed, true)
    }
  }

  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const arch = towerBolt ? Math.min(12, s.arch * .5) : Math.min(20, s.arch * .8)
    s.emitterArch = arch
    const p = parabola(start, to, arch, u)
    const prev = parabola(start, to, arch, Math.max(0, u - .02))
    const dir = safeDir(prev, p)
    const side = perpSide(dir)
    const skin = key && models.render(key, p, dir, age, travel, towerBolt ? 1.08 : 1)
    const tail = Math.min(u, (towerBolt ? .11 : .095) / travel)
    const steps = trailSteps(s, 6, 3)
    let last = p
    for (let j = 1; j <= steps; j++) {
      const q = parabola(start, to, arch, Math.max(0, u - tail * j / steps))
      const k = 1 - j / (steps + 1)
      if (darkArrow) b.ink.link(last, q, 2.6 * k, 0x180a2c, .68 * k)
      b.line(last, q, (towerBolt ? 3.2 : 2.3) * k, pal[0], .38 * k)
      b.line(last, q, (towerBolt ? .95 : .68) * k, pal[1], .94 * k)
      if (starArrow && !s.reduced && j % 2 === 0) {
        b.glow(q, 4.2 * k, 0xffffff, .75 * k)
      }
      last = q
    }

    const shaftLen = Math.min(towerBolt ? 28 : 22, Math.max(9, start.distanceTo(p) + 6))
    const back = p.clone().addScaledVector(dir, -shaftLen)
    if (!skin) {
      const woodHex = raw === 'owtw' ? 0x4f311b : towerBolt ? 0x6b492a : darkArrow ? 0x261538 : 0x69573f
      b.ink.link(back, p, towerBolt ? 1.35 : .88, woodHex, .96)
      b.line(back, p, towerBolt ? .56 : .38, pal[1], .95)
      b.shard(p.clone().addScaledVector(dir, towerBolt ? -8 : -6), p, towerBolt ? 2.9 : 2.1, pal, 1)
    }
    // Clear tail fletching vanes so arrows & tower bolts read crisply at 40° camera.
    const vaneRoot = p.clone().addScaledVector(dir, -shaftLen + 5.5)
    for (const sign of [-1, 1]) {
      const vaneTip = back.clone().addScaledVector(side, sign * (towerBolt ? 3.8 : 2.9)).add(point(0, 1.1, 0))
      b.light.tri(vaneRoot, back, vaneTip, pal[1], .85, .7, .92)
    }
    if (seaArrow && bolt && !s.reduced) {
      bolt(b, back, p, pal, seed + Math.floor(age * 30), .78, .7)
    }
    drawOrbFlightAccent(b, p, dir, age, s, bolt)
    b.glow(p, towerBolt ? 11 : starArrow ? 13 : 8.5, pal[0], skin ? .58 : .96)
    if (starArrow) {
      b.line(lift(p, -6), lift(p, 6), .8, 0xffffff, .92)
      b.line(p.clone().addScaledVector(side, -6), p.clone().addScaledVector(side, 6), .8, 0xffffff, .92)
    }
    return
  }

  if (impact >= 0) {
    const u = sat(impact / .28), fade = (1 - u) ** 2
    if (starArrow) {
      b.sprite('flash', to, 34, 34, 0, 0xffffff, .88 * fade)
      b.line(lift(to, -11 * (1 - u * .3)), lift(to, 11 * (1 - u * .3)), 1.1 * fade, 0xffffff, .92 * fade)
    }
    spark(b, to, pal, u, towerBolt ? 18 : 14, seed, s.reduced ? 3 : 6)
    drawOrbContactAccent(b, to, u, s, bolt)
  }
}

/** Headhunter / Berserker / Orc Burrow spears (hardwood shaft + splayed tail
 * feathers), Wind Rider & Dryad poisoned javelins, and Quillboar spines. */
export function drawSpear(b,models,s,to,age,spark,bolt) {
  const travel = Math.max(.01, s.travel), impact = age - s.travel
  const {start,pal,seed,key} = s
  const raw = rawOf(s)
  const poisoned = raw === 'owyv' || raw === 'edry' || s.plan.tone === 'grove'
  const berserk = raw === 'otbk'
  const burrow = raw === 'otrb' || key === 'wcfx_uotrb'
  const quill = raw?.startsWith('nqb') || key?.startsWith('wcfx_unqb')
  const dir0 = safeDir(start, to)

  if (age >= 0 && age < .095) {
    // Orc Burrow fires out of fortified timber arrow-slits; emit loophole flash & dust.
    const slotOrigin = burrow ? start.clone().addScaledVector(dir0, 6) : start
    drawReleaseFlash(b, slotOrigin, dir0, burrow ? [0xff9d3b, 0xffe8b8, 0x6b3214] : pal, age, burrow ? 13 : 9.5, .095)
    if (burrow && !s.reduced) {
      const puff = slotOrigin.clone().addScaledVector(dir0, 5)
      if (!b.sprite('dust', puff, 17, 15, age * 36, 0xa38364, .52 * (1 - age / .095), seed, true)) {
        b.ink.glow(puff, 6, 0x5c432d, .4 * (1 - age / .095))
      }
    }
  }

  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const arch = Math.min(24, Math.max(8, s.arch * .95))
    s.emitterArch = arch
    const p = parabola(start, to, arch, u)
    const prev = parabola(start, to, arch, Math.max(0, u - .025))
    const dir = safeDir(prev, p)
    const side = perpSide(dir)
    const skin = key && models.render(key, p, dir, age, travel, 1.06)

    // Always draw crisp spear shaft & splayed tail feathers so long spears read cleanly in battle.
    const fullLen = quill ? 19 : raw === 'edry' ? 27 : 31
    const len = Math.min(fullLen, Math.max(11, start.distanceTo(p) + 8))
    const butt = p.clone().addScaledVector(dir, -len)
    const neck = p.clone().addScaledVector(dir, -7.5)
    const shaftHex = raw === 'edry' ? 0x4c5e28 : quill ? 0x3b2d22 : 0x5c381c
    b.ink.link(butt, neck, skin ? .95 : 1.45, shaftHex, skin ? .78 : .96)
    b.line(butt, neck, .42, berserk ? 0xffb37a : pal[1], .76)
    if (!skin) {
      b.shard(neck, p, quill ? 2.2 : 2.9, poisoned ? pal : [0xc8d2dc, 0xffffff, 0x46505a], .98)
    }

    // Distinct splayed tail feathers (尾羽) near the rear of the spear shaft.
    if (!quill) {
      const fRoot = butt.clone().addScaledVector(dir, 7.5)
      const fMid = butt.clone().addScaledVector(dir, 2.5)
      const featherHue = poisoned ? 0x57e84b : berserk ? 0xf2293a : 0xe85a24
      const featherHot = poisoned ? 0xe7ff9c : 0xffe2a8
      for (const sign of [-1, 1]) {
        const wing = fMid.clone().addScaledVector(side, sign * 4.6).add(point(0, 1.8, 0))
        const rearWing = butt.clone().addScaledVector(side, sign * 3.1).add(point(0, -.9, 0))
        b.ink.tri(fRoot, wing, butt, 0x3b1b10, .86)
        b.light.tri(fRoot, wing, rearWing, featherHue, .78, .95, .7)
        b.line(fRoot, wing, .48, featherHot, .9)
      }
    }

    const tail = Math.min(u, .115 / travel)
    const steps = trailSteps(s, 6, 3)
    let last = butt
    for (let j = 1; j <= steps; j++) {
      const frac = j / steps
      const q = parabola(start, to, arch, Math.max(0, u - tail * frac)).addScaledVector(dir, -len * (1 - frac * .4))
      const k = 1 - j / (steps + 1)
      b.line(last, q, 2.4 * k, pal[0], .36 * k)
      b.line(last, q, .65 * k, pal[1], .86 * k)
      if (poisoned && !s.reduced && j % 2 === 1) {
        const drop = polar(q, 2.4 * frac, age * 14 + j, -3.5 * frac)
        if (raw === 'edry') b.sprite('leaves', drop, 9, 9, age * 10 + j, pal[0], .72 * k, j, true)
        b.glow(drop, 3.8 * k, pal[0], .76 * k)
      }
      last = q
    }
    drawOrbFlightAccent(b, p, dir, age, s, bolt)
    b.glow(p, poisoned ? 11.5 : 8.5, pal[0], .86)
    return
  }

  if (impact >= 0) {
    const u = sat(impact / .28), fade = (1 - u) ** 1.9
    const dir = safeDir(start, to)
    // Brief impaled-shaft flash along arrival vector.
    const stuckBack = to.clone().addScaledVector(dir, -16 * (1 - u * .35))
    b.ink.link(stuckBack, to, 1.15 * fade, 0x4f3219, .78 * fade, .4)
    b.line(stuckBack, to, .55 * fade, pal[1], .88 * fade, .2)
    if (s.radius > 0) {
      b.arc(to, s.radius * sat(u * 1.4), 0, TAU, 1.2, pal[0], .72 * fade, 0, true)
    }
    spark(b, to, pal, u, poisoned ? 17 : 15, seed, s.reduced ? 3 : 6)
    drawOrbContactAccent(b, to, u, s, bolt)
  }
}

/** Kodo Rider & Forest Troll throwing tomahawk revolving around an offset
 * center of mass near the heavy iron axe-head. */
export function drawAxe(b,models,s,to,age,spark,bolt) {
  const travel = Math.max(.01, s.travel), impact = age - s.travel
  const {start,pal,seed,key} = s
  const dir0 = safeDir(start, to)
  drawReleaseFlash(b, start, dir0, pal, age, 10)

  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const arch = Math.max(s.arch, Math.min(42, start.distanceTo(to) * .16))
    s.emitterArch = arch
    const com = parabola(start, to, arch, u)
    const prev = parabola(start, to, arch, Math.max(0, u - .025))
    const dir = safeDir(prev, com)
    const side = perpSide(dir)

    // The supplied axe has a 333 ms Stand clip rotating around local X.
    // Sample the same Y/Z blade edge for the glint and fallback geometry.
    const up = orthoUp(dir, side)
    const spin = age * TAU / .333
    const c = Math.cos(spin), sn = Math.sin(spin)
    const radial = up.clone().multiplyScalar(c).addScaledVector(dir, sn)
    const tangent = dir.clone().multiplyScalar(c).addScaledVector(up, -sn)
    const headPos = com.clone().addScaledVector(radial, 7.6)
    const haftEnd = com.clone().addScaledVector(radial, -8.6).addScaledVector(tangent,-8.2)
    const skin = key && models.render(key, com, dir, age, travel, 1.08, up)
    if (!skin) {
      b.ink.link(haftEnd, headPos.clone().addScaledVector(radial, 1.6), 1.35, 0x5d391c, .94)
      b.line(haftEnd, headPos, .42, 0xffdfb0, .72)
      const bladeTop = headPos.clone().addScaledVector(tangent, 6.2).addScaledVector(radial, 2.6)
      const bladeBot = headPos.clone().addScaledVector(tangent, 5.6).addScaledVector(radial, -2.8)
      const poll = headPos.clone().addScaledVector(tangent, -2.4)
      b.ink.tri(poll, bladeTop, bladeBot, 0x4c5661, .95)
      b.light.tri(headPos, bladeTop, bladeBot, 0xffffff, .55, .96, .92)
      b.line(bladeTop, bladeBot, .85, 0xffffff, .96)
    }

    // Eccentric cycloidal blade-glint ribbon & haft motion arc.
    const steps = trailSteps(s, 7, 4)
    const dt = Math.min(age, .095)
    let prevBlade = headPos.clone().addScaledVector(tangent, 5.8)
    for (let j = 1; j <= steps; j++) {
      const pastAge = age - dt * j / steps
      const pastU = sat(pastAge / travel)
      const pastCom = parabola(start, to, arch, pastU)
      const ps = pastAge * TAU / .333
      const pd = safeDir(parabola(start,to,arch,Math.max(0,pastU-.025)),pastCom)
      const pu = orthoUp(pd)
      const pastBlade = pastCom.addScaledVector(pu,7.6*Math.cos(ps)-5.8*Math.sin(ps))
        .addScaledVector(pd,7.6*Math.sin(ps)+5.8*Math.cos(ps))
      const k = 1 - j / (steps + 1)
      b.line(prevBlade, pastBlade, 2.6 * k, pal[0], .42 * k)
      b.line(prevBlade, pastBlade, .85 * k, 0xffffff, .92 * k)
      prevBlade = pastBlade
    }
    // Tight COM pivot glint + wide haft sweep hint.
    b.glow(com, 5.5, pal[1], .72)
    if (!s.reduced) b.line(haftEnd, haftEnd.clone().addScaledVector(side, 1.5), .5, 0xc89b68, .55)
    drawOrbFlightAccent(b, com, dir, age, s, bolt)
    return
  }

  if (impact >= 0) {
    const u = sat(impact / .28), fade = (1 - u) ** 1.9
    b.line(lift(to, 10 * (1 - u * .4)), lift(to, -5), 2.0 * fade, 0xffffff, .92 * fade)
    spark(b, to, pal, u, 17, seed, s.reduced ? 4 : 7)
    drawOrbContactAccent(b, to, u, s, bolt)
  }
}

/** Crypt Fiend spinneret silk bolus & trailing woven spiderweb filaments. */
export function drawWeb(b,models,s,to,age,spark) {
  const travel = Math.max(.01, s.travel), impact = age - s.travel
  const {start,pal,seed,key} = s
  const dir0 = safeDir(start, to)

  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const p = parabola(start, to, s.arch, u)
    const prev = parabola(start, to, s.arch, Math.max(0, u - .03))
    const dir = safeDir(prev, p)
    const side = perpSide(dir)
    const skin = key && models.render(key, p, dir, age, travel, 1)

    // Spinneret anchor filament stretching from launch early in flight.
    if (u < .48) {
      const anchorFade = (1 - u / .48) * .65
      b.line(start, p, .45, pal[1], anchorFade, .22, anchorFade * .4)
    }

    const tail = Math.min(u, .18 / travel)
    const steps = trailSteps(s, 7, 4)
    let prevL = p, prevR = p
    for (let j = 1; j <= steps; j++) {
      const frac = j / steps
      const q = parabola(start, to, s.arch, Math.max(0, u - tail * frac))
      const wobble = Math.sin(age * 24 + j * 1.7) * 2.2
      const spread = (2.2 + 5.8 * frac) * (1 - frac * .25)
      const left = q.clone().addScaledVector(side, spread).add(point(0, wobble * .45, 0))
      const right = q.clone().addScaledVector(side, -spread).add(point(0, -wobble * .45, 0))
      const k = 1 - j / (steps + 1)
      b.ink.link(prevL, left, .95 * k, pal[2], .64 * k)
      b.ink.link(prevR, right, .95 * k, pal[2], .64 * k)
      b.line(prevL, left, .52 * k, pal[1], .92 * k)
      b.line(prevR, right, .52 * k, pal[1], .92 * k)
      if (!s.reduced || j % 2 === 0) {
        // Cross-silk web rungs between the twin trailing filaments.
        b.line(left, right, .38 * k, pal[0], .74 * k)
      }
      prevL = left
      prevR = right
    }
    if (!skin) {
      b.ink.glow(p, 6.2, pal[2], .78)
      for (let i = 0; i < 3; i++) {
        const a = age * 10 + i * Math.PI / 1.5
        b.line(polar(p, -5.2, a, -2), polar(p, 5.2, a, 2), .75, pal[1], .92)
      }
    }
    b.glow(p, 9.5, pal[0], .78)
    b.glow(p, 4.4, pal[1], .96)
    return
  }

  if (impact >= 0) {
    const u = sat(impact / .34), fade = (1 - u) ** 1.8
    const spokes = s.reduced ? 4 : 7
    let prevRim
    for (let i = 0; i <= spokes; i++) {
      const a = seed + (i % spokes) * TAU / spokes
      const r = (5 + 15 * sat(u * 1.6)) * (.78 + .28 * hash(seed + (i % spokes) * 5))
      const rim = polar(to, r, a, (hash(i % spokes + 3) - .45) * 10 * sat(u * 1.5))
      if (i < spokes) {
        b.ink.link(to, rim, .85 * fade, pal[2], .7 * fade, .3)
        b.line(to, rim, .5 * fade, pal[1], .92 * fade, .22)
      }
      if (prevRim) b.line(prevRim, rim, .42 * fade, pal[0], .8 * fade)
      prevRim = rim
    }
    spark(b, to, pal, u, 13, seed, s.reduced ? 2 : 4)
  }
}

/** Batrider liquid-fire flask & Alchemist thrown potion bottle. */
export function drawFlask(b,models,s,to,age,spark,bolt) {
  const travel = Math.max(.04, s.travel), impact = age - s.travel
  const {start,pal,seed,key} = s
  const raw = rawOf(s)
  const potion = raw === 'Nalc' || s.plan.tone === 'plague'
  const dir0 = safeDir(start, to)
  drawReleaseFlash(b, start, dir0, pal, age, 9)

  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const arch = Math.max(s.arch, Math.min(46, start.distanceTo(to) * .18))
    s.emitterArch = arch
    const p = parabola(start, to, arch, u)
    const prev = parabola(start, to, arch, Math.max(0, u - .03))
    const dir = safeDir(prev, p)
    const skin = key && models.render(key, p, dir, age, travel, 1.05)

    const tail = Math.min(u, .16 / travel)
    const steps = trailSteps(s, 6, 3)
    let last = p
    for (let j = 1; j <= steps; j++) {
      const frac = j / steps
      const q = parabola(start, to, arch, Math.max(0, u - tail * frac))
      const fade = 1 - j / (steps + 1)
      b.ink.link(last, q, 2.3 * fade, potion ? 0x1d4016 : 0x3b2218, .56 * fade)
      b.line(last, q, 1.1 * fade, pal[0], .78 * fade)
      b.line(last, q, .42 * fade, pal[1], .92 * fade)
      if (!s.reduced || j === 1) {
        const drip = polar(q, 2 + 5 * frac, age * 12 + j * 2, -9 * frac * frac)
        drip.y = Math.max(drip.y, b.height(drip.x, drip.z) + 1.4)
        b.glow(drip, 4.2 * fade, pal[0], .82 * fade)
        if (!potion) b.sprite('dust', q, 15 + j * 2, 15 + j * 2, age * 36 + j, 0x61493d, .38 * fade, j, true)
      }
      last = q
    }

    if (!skin) {
      const spin = age * 18 + seed
      const neck = polar(p, 4.2, spin, 3.6 * Math.sin(spin))
      b.ink.glow(p, 5.4, potion ? 0x224a2c : 0x3c2419, .9)
      b.glow(p, 4.2, pal[1], .98)
      b.line(p, neck, 1.3, 0xd8c3a5, .9, .8)
      b.glow(neck, 4.6, 0xfff3a8, .96)
    }
    b.sprite(potion ? 'whisp' : 'flame', p, 18, 20, age * 28, pal[1], .86)
    b.glow(p, 12, pal[0], .84)
    drawOrbFlightAccent(b, p, dir, age, s, bolt)
    return
  }

  if (impact >= 0) {
    const u = sat(impact / .35), fade = (1 - u) ** 1.85
    b.arc(to, 7 + 19 * u, 0, TAU, 1.4, pal[0], .82 * fade, 0, !s.target)
    b.sprite(potion ? 'whisp' : 'blast', lift(to, 4), 34, 34, u * 48, pal[1], .88 * fade)
    const drops = s.reduced ? 3 : 7
    for (let i = 0; i < drops; i++) {
      const a = seed + i * TAU / drops
      const q = polar(to, (5 + 18 * u) * (.6 + .5 * hash(seed + i * 5)), a, 3 + 7 * u - 11 * u * u)
      q.y = Math.max(q.y, b.height(q.x, q.z) + 1.6)
      if (!potion) b.sprite('flame', q, 13, 17, u * 12 + i, pal[0], .8 * fade)
      b.glow(q, 5, pal[0], .82 * fade)
    }
    spark(b, to, pal, u, 20, seed, s.reduced ? 4 : 8)
    drawOrbContactAccent(b, to, u, s, bolt)
  }
}

/** Artillery & guided siege payloads:
 * - Meat Wagon (umtw): heavy bone-and-gore cluster + miasma wisps
 * - Rooted Ancient Protector / Golems (etrp/ngst/nggr): mossy boulder + vine/leaves
 * - Demolisher (ocat): burning naphtha boulder + black smoke & firebrands
 * - Cannon Tower (hctw): black-powder iron cannonball
 * - Mortar Team (hmtm): upward tube smoke ring + iron mortar shell & crater blast */
export function drawStone(b,models,s,to,age,spark) {
  const travel = Math.max(.03, s.travel), impact = age - s.travel
  const {start,pal,seed,key} = s
  const raw = rawOf(s)
  const plagueWagon = raw === 'umtw' || key === 'wcfx_uumtw' || s.plan.tone === 'plague'
  const groveStone = raw === 'etrp' || key === 'wcfx_uetrp' || s.plan.tone === 'grove'
  const golemStone = raw === 'ngst' || raw === 'nggr' || s.plan.tone === 'earth'
  const demolisher = raw === 'ocat' || key === 'wcfx_uocat'
  const cannonTower = raw === 'hctw' || key === 'wcfx_uhctw'
  const dir0 = safeDir(start, to)

  // Distinct siege launch signatures at release.
  if (age >= 0 && age < .14) {
    const f = (1 - age / .14) ** 1.5, u = age / .14
    if (groveStone) {
      if (!s.reduced) b.sprite('leaves', start, 22, 22, u * 8, pal[0], .78 * f, seed, true)
      b.glow(start, 14, pal[0], .72 * f)
    } else if (plagueWagon) {
      b.ink.glow(start, 11, 0x3b1218, .66 * f)
      b.glow(start, 14, pal[0], .68 * f)
    } else if (cannonTower || !demolisher) {
      // Mortar tube & Cannon Tower black-powder muzzle blast and smoke ring.
      const plume = start.clone().addScaledVector(dir0, 8 + 10 * u).add(point(0, cannonTower ? 2 : 7 * u, 0))
      b.glow(start, 18, pal[0], .88 * f)
      b.arc(plume, 4 + 8 * u, 0, TAU, .75, 0xcab9a6, .52 * f)
      if (!b.sprite('dust', plume, 24 + 10 * u, 20 + 8 * u, u * 36, 0x8d7b6c, .62 * f, seed, true)) {
        b.ink.glow(plume, 8.5, 0x594b41, .46 * f)
      }
    } else {
      // Demolisher flaming catapult arm burst.
      b.sprite('flame', start, 24, 26, u * 8, pal[1], .85 * f)
      b.glow(start, 19, pal[0], .88 * f)
    }
  }

  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const p = parabola(start, to, s.arch, u)
    const prev = parabola(start, to, s.arch, Math.max(0, u - .025))
    const dir = safeDir(prev, p)
    const skin = key && models.render(key, p, dir, age, travel, 1.05)
    const tail = Math.min(u, .14 / travel)
    const steps = trailSteps(s, 6, 3)
    let last = p

    for (let j = 1; j <= steps; j++) {
      const frac = j / steps
      const q = parabola(start, to, s.arch, Math.max(0, u - tail * frac))
      const k = 1 - j / (steps + 1)
      if (plagueWagon) {
        b.ink.link(last, q, 4.6 * k, 0x45131b, .68 * k)
        b.line(last, q, 2.2 * k, pal[0], .42 * k)
        if (!s.reduced || j === 1) {
          const bone = polar(q, 3.5 * frac, age * 13 + j * 2.2, -5 * frac)
          b.ink.link(bone, lift(bone, 2.4), .9 * k, 0xd8d0be, .82 * k)
          b.sprite('whisp', q, 20 * k + 6, 20 * k + 6, age * 40 + j, pal[0], .48 * k)
        }
      } else if (groveStone || golemStone) {
        b.ink.link(last, q, 4.2 * k, 0x4d3a26, .58 * k)
        b.line(last, q, 1.8 * k, pal[0], .48 * k)
        if (groveStone && (!s.reduced || j === 1)) {
          const leaf = polar(q, 4 * frac, age * 10 + j * 2.4, 2 - 4 * frac)
          if (!b.sprite('leaves', leaf, 11, 11, age * 12 + j, pal[0], .8 * k, j, true)) {
            b.glow(leaf, 3.5 * k, pal[1], .72 * k)
          }
        }
      } else {
        b.ink.link(last, q, (demolisher ? 5.2 : 3.4) * k, 0x3b2d26, .56 * k)
        b.line(last, q, (demolisher ? 4.2 : 2.2) * k, pal[0], .52 * k)
        b.line(last, q, .9 * k, pal[1], .92 * k)
        if (!s.reduced || j === 1) {
          b.sprite('dust', q, 18 + j * 2.5, 18 + j * 2.5, age * 38 + j, 0x705d50, .42 * k, j, true)
        }
      }
      last = q
    }

    if (!skin) {
      if (plagueWagon) {
        b.ink.glow(p, 8.2, 0x4a141c, .92)
        b.shard(prev.clone().addScaledVector(dir, -13), p, 6.2, [0xdcd4c0, 0xf7f2e4, 0x4f171f], .94)
      } else if (cannonTower || (!demolisher && !groveStone && !golemStone)) {
        b.ink.glow(p, 6.8, 0x252220, .95)
        b.shard(prev.clone().addScaledVector(dir, -11), p, 5.4, [0x756c66, pal[1], 0x211d1b], .95)
      } else {
        b.shard(prev.clone().addScaledVector(dir, -15), p, 6.6, pal, .98)
      }
    }
    if (demolisher) b.sprite('flame', p, 26, 28, age * 28, pal[1], .9)
    else if (plagueWagon) b.sprite('whisp', p, 28, 28, age * 46, pal[0], .72)
    b.glow(p, demolisher ? 19 : 14, pal[0], skin ? .58 : .96)
    if (!s.reduced) b.pulse(p, pal[0], 2.3)
    return
  }

  if (impact >= 0) {
    const u = sat(impact / .35), fade = (1 - u) ** 1.9
    const groundLocked = s.target == null
    const ringR = Math.max(20, s.radius || 28) * sat(u * 1.35)
    b.arc(to, ringR, 0, TAU, 1.85, pal[0], .82 * fade, 0, groundLocked)

    if (plagueWagon) {
      // Heavy wet bone-and-ichor smash; persistent Disease Cloud stays on its Apts residue event.
      b.ink.glow(to, 13 * (1 - u * .2), 0x3f1219, .8 * fade)
      b.sprite('whisp', lift(to, 4), 38, 38, u * 50, pal[0], .82 * fade)
      const bones = s.reduced ? 4 : 8
      for (let i = 0; i < bones; i++) {
        const a = seed + i * TAU / bones
        const r = (5 + 23 * u) * (.6 + .5 * hash(seed + i * 9))
        const h = 11 * u * (.5 + hash(i + 2)) - 20 * u * u
        const q = polar(to, r, a, h)
        q.y = Math.max(q.y, b.height(q.x, q.z) + 1.5)
        b.ink.link(polar(to, r * .72, a, h * .7 + 2), q, 1.2 * fade, i % 2 ? 0xe3dcc8 : 0x5c1820, .88 * fade, .5)
      }
      spark(b, to, pal, u, 28, seed, s.reduced ? 5 : 10)
    } else if (groveStone || golemStone) {
      const chips = s.reduced ? 4 : 8
      for (let i = 0; i < chips; i++) {
        const a = seed + i * TAU / chips
        const q = polar(to, (6 + 22 * u) * (.6 + .5 * hash(seed + i * 7)), a, 9 * u - 16 * u * u)
        q.y = Math.max(q.y, b.height(q.x, q.z) + 1.6)
        if (groveStone && i % 2 === 0) b.sprite('leaves', q, 12, 12, u * 12 + i, pal[0], .84 * fade, a, true)
        else b.sprite('grit', q, 10, 10, i % 9, 0xa59279, .8 * fade, a, true)
      }
      spark(b, to, pal, u, 30, seed, s.reduced ? 5 : 11)
    } else {
      b.sprite('blast', lift(to, 6), 44, 44, u * 54, pal[1], .92 * fade)
      const puffs = s.reduced ? 3 : 6
      for (let i = 0; i < puffs; i++) {
        const a = seed + i * TAU / puffs
        const q = polar(to, (7 + 24 * u) * (.65 + .45 * hash(seed + i * 11)), a, 4 + 10 * u)
        q.y = Math.max(q.y, b.height(q.x, q.z) + 2)
        if (!b.sprite('dust', q, 26 + 12 * u, 20 + 8 * u, u * 48 + i, 0x9e826b, .72 * fade, a, true)) {
          b.ink.glow(q, 8.5, 0x695343, .48 * fade)
        }
      }
      spark(b, to, pal, u, 36, seed, s.reduced ? 6 : 14)
    }
  }
}
