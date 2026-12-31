// Four-faction magic, breath, spire, hero-orb and secondary lightning-pierce
// weapon trajectories and landings.
import {hash,point,polar,sat} from './brush.mjs'
import {
  TAU,drawOrbContactAccent,drawOrbFlightAccent,drawReleaseFlash,
  isWhiff,lift,orbPalette,parabola,perpSide,rawOf,safeDir,trailSteps,
} from './weapon-shared.mjs'

export function drawAcid(b,s,to,age) {
  const travel = Math.max(.05, s.travel)
  const impact = age - s.travel
  const {pal,seed} = s
  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel), p = parabola(s.start, to, s.arch, u)
    const tail = Math.min(u, .16 / travel)
    const steps = trailSteps(s, 7, 4)
    let last = p
    for (let j = 1; j <= steps; j++) {
      const frac = j / steps
      const q = parabola(s.start, to, s.arch, Math.max(0, u - tail * frac))
      const fade = 1 - j / (steps + 1), w = 8.5 * fade
      b.ink.link(last, q, w * .52, 0x1d4911, .74 * fade)
      b.line(last, q, w * .68, pal[0], .52 * fade, w * .42, .16)
      b.line(last, q, Math.max(.22, w * .2), pal[1], .92 * fade)
      if (!s.reduced || j % 2 === 1) {
        const drop = polar(q, 2.6 + 8.5 * frac, age * 11 + j * 2.3, 1.5 - 14 * frac * frac)
        drop.y = Math.max(drop.y, b.height(drop.x, drop.z) + 1.5)
        b.ink.glow(drop, 3.6 * fade + .8, 0x224f14, .72 * fade)
        b.glow(drop, 4.5 * fade + .9, j % 2 ? pal[0] : pal[1], .9 * fade)
      }
      last = q
    }
    b.ink.glow(p, 8.8, 0x1d4711, .84)
    b.sprite('whisp', p, 36, 38, age * 52, pal[0], .92)
    b.glow(p, 15, pal[0], 1.04)
    b.glow(p, 6.2, pal[1], 1.18)
    if (!s.reduced) b.pulse(p, pal[0], 2.4, 96)
    return
  }
  if (impact < 0 || isWhiff(s)) return
  const u = sat(impact / .35), fade = (1 - u) ** 2
  b.arc(to, 8 + 20 * u, 0, TAU, 1.45, pal[0], fade * .78)
  b.sprite('whisp', to, 42, 44, u * 56, pal[0], fade * .9)
  b.ink.glow(to, 11 * (1 - u * .25), 0x1d4711, fade * .76)
  b.glow(to, 18 * (1 - u * .3), pal[0], fade)
  const drops = s.reduced ? 4 : 9
  for (let i = 0; i < drops; i++) {
    const a = seed + i * TAU / drops
    const r = (5 + 24 * u) * (.55 + .55 * hash(seed + i * 11))
    const h = 10 * u * (.5 + hash(i + 5)) - 22 * u * u
    const q = polar(to, r, a, h)
    q.y = Math.max(q.y, b.height(q.x, q.z) + 1.5)
    const prev = polar(to, r * .66, a, h * .58 + 2.2)
    b.ink.glow(q, 4, 0x1f4d12, fade * .72)
    b.line(prev, q, 1.35, i % 2 ? pal[0] : pal[1], fade * .92, .35)
    b.glow(q, 5.2, pal[0], fade * .86)
  }
  b.pulse(to, pal[0], fade * 3.6, 98)
}

export function drawLocust(b,s,to,age) {
  const travel = Math.max(.04, s.travel)
  const impact = age - s.travel
  const {start,pal,seed} = s
  const yaw = Math.atan2(to.z - start.z, to.x - start.x)
  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const posAt = v => {
      const env = Math.sin(v * Math.PI)
      const base = start.clone().lerp(to, v)
      const side = Math.sin(age * 38 + seed + v * 5) * 5.2 * env
      return polar(base, side, yaw + Math.PI / 2, 4 * env + Math.cos(age * 31 + seed) * 2.6 * env)
    }
    s.emitterPoint = posAt
    const p = posAt(u), rear = posAt(Math.max(0, u - .18))
    const steps = trailSteps(s, 4, 2)
    let last = p
    for (let j = 1; j <= steps; j++) {
      const q = posAt(Math.max(0, u - j * .065))
      const fade = 1 - j / (steps + 1)
      b.line(last, q, 2.2 * fade, pal[0], .58 * fade)
      b.line(last, q, .65 * fade, pal[1], .92 * fade)
      last = q
    }
    const flap = 6.5 * Math.sin(age * 56 + seed)
    for (const side of [-1, 1]) {
      const wing = polar(p, side * 6.8, yaw + Math.PI / 2, flap)
      b.ink.tri(p, wing, rear, 0x223819, .9)
      b.line(p, wing, .55, pal[1], .86, .12)
    }
    b.ink.link(rear, p, 1.8, 0x1e3315, .92, 1.1)
    b.glow(p, 8.5, pal[0], .92)
    return
  }
  if (impact < 0 || isWhiff(s)) return
  const u = sat(impact / .22), fade = (1 - u) ** 2
  b.glow(to, 12 * (1 - u * .3), pal[0], fade)
  const count = s.reduced ? 3 : 5
  for (let i = 0; i < count; i++) {
    const a = seed + i * TAU / count
    const q = polar(to, 4 + 12 * u, a, (hash(seed + i) - .4) * 10 * u)
    b.line(to, q, .95, i % 2 ? pal[0] : pal[1], fade * .9, .15)
  }
}

export function drawPierce(b,models,s,to,age,bolt) {
  const u = sat(age / s.life), fade = (1 - u) ** 2
  const lead = sat(age / .085)
  const dir = safeDir(s.start, to)
  const dist = s.start.distanceTo(to)
  const beyond = to.clone().addScaledVector(dir, Math.min(16, Math.max(6, dist * .2)) * lead)
  const head = s.start.clone().lerp(beyond, lead)
  b.line(s.start, head, 2.8 * fade, s.pal[0], .42 * fade, 1.0 * fade)
  b.line(s.start, head, .9 * fade, 0xffffff, .96 * fade, .32 * fade)
  bolt(b, s.start, head, s.pal, s.seed + Math.floor(age * 28), .88 * fade, 1.05, 4)
  if (age < .14) {
    if (s.key) models.render(s.key, head, dir, age, s.life, .86)
    b.glow(head, 15, s.pal[0], .92 * fade)
    b.glow(head, 6.5, 0xffffff, fade)
  }
  if (!isWhiff(s) && age < .16) {
    const flash = (1 - age / .16) ** 2
    b.sprite('sparks', to, 34, 34, s.seed, s.pal[1], flash)
    b.glow(to, 14, s.pal[0], .85 * flash)
    if (!s.reduced) b.pulse(to, s.pal[0], 2.8 * flash, 88)
  }
}

/** Separates Shaman forked lightning, Far Seer charged plasma orb, Gryphon
 * spinning storm-hammer, and Chimaera aerial lightning breath. */
export function drawArcWeapon(b,models,s,to,age,spark,bolt) {
  const travel = Math.max(.01, s.travel), impact = age - s.travel
  const {start,pal,seed,key} = s
  const raw = rawOf(s)
  const shamanFork = raw === 'oshm'
  const farSeerOrb = raw === 'Ofar' || raw === 'npn2' || raw === 'nwzg' || raw === 'ngnw' || raw === 'uobs'
  const gryphonHammer = raw === 'hgry' || key === 'wcfx_uhgry'
  const chimaeraBreath = raw === 'echm' || raw === 'nwe2' || raw === 'nwe3' || (!raw && s.radius > 0)
  const dir0 = safeDir(start, to)

  if (age >= 0 && age < .09) {
    drawReleaseFlash(b, start, dir0, pal, age, chimaeraBreath ? 15 : 11, .09)
    if (shamanFork) b.sprite('sparks', start, 22, 22, seed, pal[1], 1 - age / .09)
  }

  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const arch = shamanFork || chimaeraBreath ? Math.min(10, s.arch * .35) : s.arch
    s.emitterArch = arch
    const p = parabola(start, to, arch, u)
    const prev = parabola(start, to, arch, Math.max(0, u - .03))
    const dir = safeDir(prev, p)
    const side = perpSide(dir)

    if (shamanFork) {
      // Jagged branching electricity without a round solid ball head.
      const anchor = parabola(start, to, arch, Math.max(0, u - Math.min(u, .32)))
      const tickSeed = seed + Math.floor(age * 34) * 17
      bolt(b, anchor, p, pal, tickSeed, .96, 1.18)
      const forks = s.reduced ? 2 : 3
      for (let f = 0; f < forks; f++) {
        const branchBase = anchor.clone().lerp(p, (f + 1) / (forks + 1))
        const branchTip = branchBase.clone()
          .addScaledVector(dir, 9 + 5 * hash(tickSeed + f))
          .addScaledVector(side, (f % 2 ? 1 : -1) * (8 + 8 * hash(tickSeed + f * 7)))
          .add(point(0, (hash(tickSeed + f * 13) - .45) * 13, 0))
        b.line(branchBase, branchTip, 1.05, pal[0], .76, .15, 0)
        b.line(branchBase, branchTip, .45, 0xffffff, .92, .08, 0)
      }
      b.sprite('volts', p, 24, 24, age * 26, pal[1], .92)
      b.glow(p, 11, pal[0], .84)
      return
    }

    if (farSeerOrb) {
      // Cohesive charged plasma sphere with orbiting electric rings.
      const tail = Math.min(u, .11 / travel)
      const steps = trailSteps(s, 6, 3)
      let last = p
      for (let j = 1; j <= steps; j++) {
        const q = parabola(start, to, arch, Math.max(0, u - tail * j / steps))
        const k = 1 - j / (steps + 1)
        b.line(last, q, 3.8 * k, pal[0], .42 * k)
        b.line(last, q, 1.1 * k, 0xffffff, .92 * k)
        last = q
      }
      const spin = age * 20 + seed
      b.arc(p, 9.2, spin, spin + 2.6, .8, pal[1], .9)
      b.arc(p, 9.2, spin + Math.PI, spin + Math.PI + 2.4, .7, pal[0], .82, 1.5)
      b.sprite('sparks', p, 26, 26, age * 24, pal[1], .88)
      b.glow(p, 15.5, pal[0], .96)
      b.glow(p, 6.8, 0xffffff, 1.18)
      drawOrbFlightAccent(b, p, dir, age, s, bolt)
      return
    }

    if (gryphonHammer) {
      const skin = key && models.render(key, p, dir, age, travel, 1.04)
      const back = parabola(start, to, arch, Math.max(0, u - Math.min(u, .14 / travel)))
      bolt(b, back, p, pal, seed + Math.floor(age * 30), .92, 1.05)
      if (!skin) {
        const spin = age * 21 + seed
        const cross = side.clone().multiplyScalar(Math.cos(spin) * 7.5).add(point(0, Math.sin(spin) * 7.5, 0))
        b.ink.link(p.clone().addScaledVector(dir, -11), p, 1.8, 0x70583c, .95)
        b.ink.link(p.clone().sub(cross), p.clone().add(cross), 4.6, 0x607892, .96)
        b.line(p.clone().sub(cross), p.clone().add(cross), 1.15, 0xffffff, .96)
      }
      b.sprite('sparks', p, 28, 28, age * 22, pal[1], .82)
      b.glow(p, 16, pal[0], skin ? .62 : .98)
      return
    }

    // Chimaera / Thunderhawk storm breath & fogged wc_arc fallback.
    const back = parabola(start, to, arch, Math.max(0, u - Math.min(u, .22 / travel)))
    bolt(b, back, p, pal, seed + Math.floor(age * 32), .96, chimaeraBreath ? 1.42 : 1.05)
    if (chimaeraBreath && !s.reduced) {
      bolt(b, back.clone().addScaledVector(side, 3.5), p.clone().addScaledVector(side, -2.5),
        pal, seed + 71 + Math.floor(age * 28), .74, .9)
    }
    b.sprite('sparks', p, 30, 30, age * 24, pal[1], .88)
    b.glow(p, chimaeraBreath ? 18 : 14, pal[0], .94)
    return
  }

  if (impact >= 0 && !isWhiff(s)) {
    const u = sat(impact / .32), fade = (1 - u) ** 2
    b.sprite('sparks', to, 36, 36, seed + Math.floor(u * 8), pal[1], .92 * fade)
    if (shamanFork || chimaeraBreath) {
      const branches = s.reduced ? 2 : 4
      for (let i = 0; i < branches; i++) {
        const a = seed + i * TAU / branches
        const end = polar(to, 10 + 18 * u, a, chimaeraBreath ? 2 : (hash(seed + i) - .3) * 14)
        bolt(b, to, end, pal, seed + i * 13 + Math.floor(u * 12), .8 * fade, .82)
      }
    }
    if (s.radius > 0) {
      b.arc(to, s.radius * sat(u * 1.35), 0, TAU, 1.5, pal[0], .78 * fade, 0, true)
    }
    spark(b, to, pal, u, chimaeraBreath ? 24 : 18, seed, s.reduced ? 4 : 8)
    drawOrbContactAccent(b, to, u, s, bolt)
  }
}

/** Separates Lich condensed frost crystal orb, Frost Wyrm billowing freezing
 * breath-mist (ground-aligned frost ring on slot 1 vs 3D mid-air rime cloud on
 * slot 2), and Nerubian/Citadel frost spire crystal lances. */
export function drawFrostWeapon(b,s,to,age,spark,bolt) {
  const travel = Math.max(.02, s.travel), impact = age - s.travel
  const {start,pal,seed} = s
  const raw = rawOf(s)
  const wyrmBreath = raw === 'ufro' || (!raw && s.radius > 0)
  const spireLance = raw === 'uzg2' || raw === 'unp1' || raw === 'unp2'
  const airSlot = s.weaponSlot === 2 || (!s.weaponSlot && to.y - b.height(to.x, to.z) > 34)
  const dir0 = safeDir(start, to)

  if (age >= 0 && age < .1) {
    drawReleaseFlash(b, start, dir0, pal, age, wyrmBreath ? 16 : 11, .1)
    if (wyrmBreath && !s.reduced) b.sprite('cold', start, 24, 24, seed, pal[1], .75 * (1 - age / .1))
  }

  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const arch = wyrmBreath || spireLance ? Math.min(8, s.arch * .3) : s.arch
    s.emitterArch = arch
    const p = parabola(start, to, arch, u)
    const prev = parabola(start, to, arch, Math.max(0, u - .03))
    const dir = safeDir(prev, p)

    if (wyrmBreath) {
      // Expanding cone of freezing mist & snow rings rather than a hard sphere.
      const tail = Math.min(u, .24 / travel)
      const steps = trailSteps(s, 7, 4)
      for (let j = 0; j <= steps; j++) {
        const frac = j / Math.max(1, steps)
        const q = parabola(start, to, arch, Math.max(0, u - tail * frac))
        const coneR = (6 + 11 * u) * (1 - frac * .55)
        const k = 1 - frac * .82
        b.glow(q, coneR * 1.45, pal[0], .46 * k)
        if (j % 2 === 0) b.arc(q, coneR, age * 9 + j, age * 9 + j + 4.2, .75, pal[1], .64 * k)
        if (!s.reduced || j < 2) {
          const puff = polar(q, coneR * .45, age * 8 + j * 2.1, Math.sin(age * 10 + j) * 3)
          if (!b.sprite(j % 2 ? 'whisp' : 'snow', puff, coneR * 2.5, coneR * 2.3, age * 36 + j * 3, pal[1], .68 * k)) {
            b.shard(puff.clone().addScaledVector(dir, -6), puff, 3.2 * k, pal, .65 * k)
          }
        }
      }
      b.sprite('cold', p, 30, 32, age * 18, pal[1], .88)
      b.glow(p, 14, 0xffffff, .92)
      return
    }

    if (spireLance) {
      // High-velocity frost crystal lance from Nerubian Tower / Halls / Citadel.
      const rear = p.clone().addScaledVector(dir, -25)
      b.line(rear, p, 3.2, pal[0], .48, .8, .12)
      b.line(rear, p, 1.05, 0xffffff, .96, .25, .2)
      b.shard(p.clone().addScaledVector(dir, -14), p, 4.4, pal, .98)
      b.glow(p, 11.5, pal[0], .88)
      return
    }

    // Lich condensed dark-core frost crystal orb.
    const tail = Math.min(u, .12 / travel)
    const steps = trailSteps(s, 6, 3)
    let last = p
    for (let j = 1; j <= steps; j++) {
      const q = parabola(start, to, arch, Math.max(0, u - tail * j / steps))
      const k = 1 - j / (steps + 1)
      b.ink.link(last, q, 3.2 * k, 0x13274a, .64 * k)
      b.line(last, q, 3.6 * k, pal[0], .42 * k)
      b.line(last, q, .95 * k, pal[1], .92 * k)
      if (!s.reduced && j % 2 === 0) {
        const splinter = polar(q, 4.2, age * 14 + j * 2, (j - 3) * 1.2)
        b.shard(splinter.clone().addScaledVector(dir, -4), splinter, 1.9 * k, pal, .8 * k)
      }
      last = q
    }
    b.ink.glow(p, 7.6, 0x122648, .88)
    b.shard(p.clone().addScaledVector(dir, -12), p.clone().addScaledVector(dir, 5), 5.6, pal, .98)
    b.arc(p, 9.5, age * 12, age * 12 + 4.4, .75, pal[1], .86)
    b.glow(p, 15, pal[0], .94)
    drawOrbFlightAccent(b, p, dir, age, s, bolt)
    return
  }

  if (impact >= 0 && !isWhiff(s)) {
    const u = sat(impact / .36), fade = (1 - u) ** 1.85
    if (wyrmBreath) {
      const splashR = Math.max(24, s.radius || 34) * sat(u * 1.35)
      if (airSlot) {
        // Slot 2 vs Air: 3D suspended mid-air rime cloud & ice crystals at target altitude.
        b.arc(to, splashR * .78, u * 4, u * 4 + TAU, 1.3, pal[1], .8 * fade)
        b.arc(to, splashR * .62, -u * 5, -u * 5 + 4.5, 1.0, pal[0], .72 * fade, 6)
        b.sprite('whisp', to, 46 + 18 * u, 46 + 18 * u, u * 48, pal[1], .82 * fade)
        const shards = s.reduced ? 4 : 8
        for (let i = 0; i < shards; i++) {
          const a = seed + i * TAU / shards
          const pitch = (hash(seed + i * 7) - .5) * 22 * sat(u * 1.5)
          const tip = polar(to, 8 + splashR * .7 * u, a, pitch)
          b.shard(polar(to, 3 + 6 * u, a, pitch * .4), tip, 3.1, pal, .88 * fade)
        }
      } else {
        // Slot 1 vs Ground: terrain-locked freezing sheet & ground frost shockwave.
        const ground = b.floor(to.clone(), 1.5)
        b.sprite('ice', lift(ground, 2), splashR * 1.65, splashR * 1.1, 0, pal[1], .8 * fade)
        b.arc(ground, splashR, 0, TAU, 1.75, pal[0], .84 * fade, 0, true)
        b.arc(ground, splashR * .62, 0, TAU, .85, 0xffffff, .76 * fade, 0, true)
        const plumes = s.reduced ? 4 : 8
        for (let i = 0; i < plumes; i++) {
          const a = seed + i * TAU / plumes
          const q = b.floor(polar(ground, splashR * (.35 + .55 * hash(seed + i * 5)) * sat(u * 1.4), a), 2.5)
          if (!b.sprite('cold', lift(q, 7), 16, 22, i, pal[1], .82 * fade, 0, true)) {
            b.shard(q, lift(q, 11 * (1 - u * .3)), 3.2, pal, .85 * fade)
          }
        }
      }
      b.glow(to, 22, pal[0], .88 * fade)
      if (!s.reduced) b.pulse(to, pal[0], 3.4 * fade, 96)
      return
    }

    // Lich frost crystal shatter & frost spire impact.
    const spikes = s.reduced ? 4 : (spireLance ? 5 : 8)
    for (let i = 0; i < spikes; i++) {
      const a = seed + i * TAU / spikes
      const tip = polar(to, (6 + 17 * u) * (.7 + .4 * hash(seed + i * 3)), a, 4 + 10 * Math.sin(u * Math.PI))
      b.shard(polar(to, 2 + 4 * u, a, 1), tip, spireLance ? 2.4 : 3.1, pal, .88 * fade)
    }
    b.sprite('cold', to, 28, 32, u * 16, pal[1], .86 * fade)
    spark(b, to, pal, u, spireLance ? 16 : 21, seed, s.reduced ? 3 : 6)
    drawOrbContactAccent(b, to, u, s, bolt)
  }
}

/** Separates Siege Engine AA Barrage Rocket (keeps plan.shape === 'flame' for P0
 * compatibility), Blood Mage verdant-emerald phoenix sphere, Phoenix solar
 * plume, and Archmage / Firelord blazing fireballs. */
export function drawFlameWeapon(b,models,s,to,age,spark,bolt) {
  const travel = Math.max(.02, s.travel), impact = age - s.travel
  const {start,pal,seed,key} = s
  const raw = rawOf(s)
  const rocket = raw === 'hrtt' || raw === 'hmtt' || key === 'wcfx_uhrtt' || s.plan.tone === 'iron'
  const bloodMage = raw === 'Hblm' || (!rocket && s.plan.tone === 'sun')
  const phoenix = raw === 'hphx'
  const dir0 = safeDir(start, to)

  if (age >= 0 && age < .11) {
    if (rocket) {
      // Roof rocket-pod backblast puff + launch flash.
      const back = start.clone().addScaledVector(dir0, -6)
      const f = 1 - age / .11
      b.glow(start, 13, 0xffaa44, .88 * f)
      if (!b.sprite('dust', back, 18, 16, age * 36, 0x9b8e82, .56 * f, seed, true)) {
        b.ink.glow(back, 6.5, 0x5f554c, .44 * f)
      }
    } else {
      drawReleaseFlash(b, start, dir0, bloodMage && !s.orb ? [0x52f26b, 0xfff3b0, 0x1b6126] : pal, age, phoenix ? 16 : 11, .11)
    }
  }

  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const arch = rocket ? Math.min(14, s.arch * .55) : phoenix ? Math.min(12, s.arch * .45) : s.arch
    s.emitterArch = arch
    const p = parabola(start, to, arch, u)
    const prev = parabola(start, to, arch, Math.max(0, u - .025))
    const dir = safeDir(prev, p)
    const side = perpSide(dir)

    if (rocket) {
      const skin = key && models.render(key, p, dir, age, travel, 1.05)
      const tailPos = p.clone().addScaledVector(dir, -13)
      if (!skin) {
        b.ink.link(tailPos, p, 2.1, 0x5a626b, .96)
        b.line(tailPos, p, .65, 0xe8eef5, .88)
        b.shard(p.clone().addScaledVector(dir, -5.5), p.clone().addScaledVector(dir, 2.5), 2.5,
          [0xd93b26, 0xffe4b5, 0x6e180d], .98)
        for (const sign of [-1, 1]) {
          const fin = tailPos.clone().addScaledVector(side, sign * 3.8)
          b.ink.tri(tailPos.clone().addScaledVector(dir, 4.5), tailPos, fin, 0x434a52, .92)
        }
      }
      // High-thrust white-hot exhaust flame + curling gray smoke wake.
      const jetEnd = tailPos.clone().addScaledVector(dir, -10 - 3 * Math.sin(age * 60))
      b.line(tailPos, jetEnd, 2.4, 0xff6a1a, .9, .3, 0)
      b.line(tailPos, tailPos.clone().addScaledVector(dir, -6.5), 1.1, 0xffffff, .98, .2, 0)
      b.glow(tailPos, 11, 0xff7b24, .94)
      const steps = trailSteps(s, 6, 3)
      const span = Math.min(u, .17 / travel)
      let last = tailPos
      for (let j = 1; j <= steps; j++) {
        const q = parabola(start, to, arch, Math.max(0, u - span * j / steps)).addScaledVector(dir, -13)
        const k = 1 - j / (steps + 1)
        b.ink.link(last, q, 2.8 * k, 0x59524c, .46 * k)
        b.line(last, q, .9 * k, 0xff8c38, .55 * k)
        if (!s.reduced || j === 1) {
          b.sprite('dust', q, 14 + j * 2.5, 14 + j * 2.5, age * 40 + j, 0x9c9188, .42 * k, j, true)
        }
        last = q
      }
      return
    }

    const tail = Math.min(u, (phoenix ? .16 : .12) / travel)
    const steps = trailSteps(s, 6, 3)
    let last = p
    for (let j = 1; j <= steps; j++) {
      const frac = j / steps
      const q = parabola(start, to, arch, Math.max(0, u - tail * frac))
      const k = 1 - j / (steps + 1)
      if (bloodMage) {
        // Spiraling emerald-jade & solar-gold ribbons (tinted by active orb when equipped).
        const jade = s.orb ? pal[0] : 0x3be85b
        const swirl = polar(q, 3.6 * Math.sin(age * 18 + j), age * 15 + j * 1.8, 1.8 * Math.cos(age * 14 + j))
        b.line(last, swirl, 3.2 * k, jade, .48 * k)
        b.line(last, q, 2.6 * k, pal[0], .44 * k)
        b.line(last, q, .9 * k, pal[1], .92 * k)
      } else {
        if (!phoenix) b.ink.link(last, q, 3.2 * k, 0x3b1a12, .5 * k)
        b.line(last, q, (phoenix ? 6.2 : 4.6) * k, pal[0], .48 * k)
        b.line(last, q, (phoenix ? 1.8 : 1.15) * k, pal[1], .94 * k)
      }
      last = q
    }

    if (bloodMage) {
      b.glow(p, 14, s.orb ? pal[0] : 0x45f268, .92)
      b.glow(p, 8.5, pal[0], .88)
      b.glow(p, 4.8, s.orb ? pal[1] : 0xeaffc4, 1.12)
      b.arc(p, 8.5, age * 16, age * 16 + 3.8, .75, pal[1], .86)
    } else if (phoenix) {
      // Swept fiery solar wings on Phoenix bolt.
      for (const sign of [-1, 1]) {
        const wing = p.clone().addScaledVector(dir, -12).addScaledVector(side, sign * 9.5).add(point(0, 2.5, 0))
        b.light.tri(p, p.clone().addScaledVector(dir, -8), wing, pal[0], .92, .75, .15)
      }
      b.sprite('flame', p, 30, 32, age * 30, pal[1], .94)
      b.glow(p, 18, pal[0], 1.02)
      b.glow(p, 7, 0xffffff, 1.15)
    } else {
      b.sprite('flame', p, 24, 26, age * 28, pal[1], .92)
      b.glow(p, 14.5, pal[0], .98)
      b.glow(p, 6.2, pal[1], 1.12)
    }
    drawOrbFlightAccent(b, p, dir, age, s, bolt)
    return
  }

  if (impact >= 0 && !isWhiff(s)) {
    const u = sat(impact / .32), fade = (1 - u) ** 1.9
    if (rocket) {
      // Anti-air flak burst cloud + hot shrapnel sparks.
      b.sprite('blast', to, 30, 30, u * 50, 0xffd28a, .88 * fade)
      if (!b.sprite('dust', to, 28 + 12 * u, 26 + 10 * u, u * 44, 0x80756c, .58 * fade, seed, true)) {
        b.ink.glow(to, 9.5, 0x4f4740, .46 * fade)
      }
      spark(b, to, [0xff7724, 0xfff2c6, 0x99300e], u, 19, seed, s.reduced ? 4 : 9)
      return
    }
    if (bloodMage) b.glow(to, 16 * (1 - u * .3), s.orb ? pal[0] : 0x45f268, .84 * fade)
    else b.sprite('flame', lift(to, 4), 26, 30, u * 12, pal[1], .86 * fade)
    if (s.radius > 0) b.arc(to, s.radius * sat(u * 1.35), 0, TAU, 1.5, pal[0], .78 * fade)
    spark(b, to, pal, u, phoenix ? 25 : 19, seed, s.reduced ? 4 : 8)
    drawOrbContactAccent(b, to, u, s, bolt)
  }
}

/** Water Elemental pressurized tidal sphere & splash crown. */
export function drawWater(b,s,to,age,spark) {
  const travel = Math.max(.02, s.travel), impact = age - s.travel
  const {start,pal,seed} = s
  const raw = rawOf(s)
  const scale = raw === 'hwt3' ? 1.22 : raw === 'hwt2' ? 1.1 : 1
  const dir0 = safeDir(start, to)
  if (age >= 0 && age < .09) {
    const f = 1 - age / .09
    b.arc(start, (6 + 7 * (age / .09)) * scale, 0, TAU, .75, pal[1], .78 * f)
    drawReleaseFlash(b, start, dir0, pal, age, 10 * scale, .09)
  }
  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const p = parabola(start, to, s.arch, u)
    const prev = parabola(start, to, s.arch, Math.max(0, u - .03))
    const dir = safeDir(prev, p)
    const tail = Math.min(u, .14 / travel)
    const steps = trailSteps(s, 6, 3)
    let last = p
    for (let j = 1; j <= steps; j++) {
      const frac = j / steps
      const q = parabola(start, to, s.arch, Math.max(0, u - tail * frac))
      const k = 1 - j / (steps + 1)
      b.ink.link(last, q, 3.4 * scale * k, pal[2], .52 * k)
      b.line(last, q, 4.4 * scale * k, pal[0], .5 * k)
      b.line(last, q, 1.3 * scale * k, pal[1], .92 * k)
      if (!s.reduced && j % 2 === 1) {
        const drop = polar(q, 3.5 * scale, age * 14 + j * 2.1, 2 - 6 * frac)
        b.glow(drop, 3.6 * scale * k, pal[1], .82 * k)
      }
      last = q
    }
    b.ink.glow(p, 6.2 * scale, pal[2], .64)
    b.shard(p.clone().addScaledVector(dir, -10 * scale), p, 4.5 * scale, pal, .88)
    b.arc(p, 6.8 * scale, age * 14, age * 14 + 3.6, .75, 0xffffff, .86)
    b.glow(p, 13 * scale, pal[0], .94)
    return
  }
  if (impact >= 0 && !isWhiff(s)) {
    const u = sat(impact / .3), fade = (1 - u) ** 1.85
    b.arc(to, (6 + 17 * u) * scale, 0, TAU, 1.15, pal[1], .82 * fade)
    const drops = s.reduced ? 4 : 7
    for (let i = 0; i < drops; i++) {
      const a = seed + i * TAU / drops
      const r = (4 + 16 * u) * scale
      const h = (9 * u - 16 * u * u) * scale
      const q = polar(to, r, a, h)
      b.line(polar(to, r * .65, a, h * .6 + 2), q, 1.1 * fade, i % 2 ? 0xffffff : pal[0], .88 * fade, .25)
    }
    spark(b, to, pal, u, 15 * scale, seed, s.reduced ? 3 : 6)
  }
}

/** Banshee sonic wailing wave rings. */
export function drawShriek(b,s,to,age,spark) {
  const travel = Math.max(.02, s.travel), impact = age - s.travel
  const {start,pal,seed} = s
  const dir0 = safeDir(start, to)
  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    s.emitterArch = s.arch * .45
    const p = parabola(start, to, s.emitterArch, u)
    const rings = s.reduced ? 2 : 4
    const span = Math.min(u, .16 / travel)
    for (let j = 0; j < rings; j++) {
      const frac = j / rings
      const q = parabola(start, to, s.arch * .45, Math.max(0, u - span * frac))
      const r = 5.5 + 5.5 * (1 - frac) + 1.5 * Math.sin(age * 26 + j)
      const k = 1 - frac * .72
      b.arc(q, r, age * 10 + j, age * 10 + j + TAU, .82 * k, j % 2 ? 0xd9b8ff : pal[1], .85 * k)
      b.glow(q, r * 1.15, j % 2 ? 0x9b5cff : pal[0], .48 * k)
    }
    b.line(p.clone().addScaledVector(dir0, -14), p, 1.2, pal[1], .82, .2, 0)
    b.sprite('whisp', p, 26, 26, age * 46, 0xb87dff, .72)
    return
  }
  if (impact >= 0 && !isWhiff(s)) {
    const u = sat(impact / .3), fade = (1 - u) ** 1.9
    b.arc(to, 6 + 18 * u, 0, TAU, 1.1, pal[1], .84 * fade)
    b.arc(to, 4 + 13 * u, 0, TAU, .8, 0xc57aff, .74 * fade, 4)
    spark(b, to, pal, u, 15, seed, s.reduced ? 3 : 5)
  }
}

/** Demon Hunter Metamorphosis & Doom Guard dark-void chaos splash comet. */
export function drawChaos(b,s,to,age,spark,bolt) {
  const travel = Math.max(.02, s.travel), impact = age - s.travel
  const {start,pal,seed} = s
  const dir0 = safeDir(start, to)
  if (age >= 0 && age < .11) {
    const f = 1 - age / .11
    b.ink.glow(start, 12, 0x13061d, .84 * f)
    drawReleaseFlash(b, start, dir0, pal, age, 14, .11)
  }
  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    s.emitterArch = s.arch * .7
    const p = parabola(start, to, s.emitterArch, u)
    const prev = parabola(start, to, s.arch * .7, Math.max(0, u - .025))
    const dir = safeDir(prev, p)
    const tail = Math.min(u, .16 / travel)
    const steps = trailSteps(s, 7, 4)
    let last = p
    for (let j = 1; j <= steps; j++) {
      const frac = j / steps
      const q = parabola(start, to, s.arch * .7, Math.max(0, u - tail * frac))
      const k = 1 - j / (steps + 1)
      b.ink.link(last, q, 5.4 * k, 0x150620, .82 * k)
      b.line(last, q, 4.6 * k, pal[0], .52 * k)
      b.line(last, q, 1.2 * k, j % 2 ? 0x74ff52 : pal[1], .92 * k)
      if (!s.reduced && j % 2 === 1) {
        b.sprite('dust', q, 18 + j * 2, 18 + j * 2, age * 40 + j, 0x2c1138, .48 * k, j, true)
      }
      last = q
    }
    b.ink.glow(p, 9.8, 0x12051c, .94)
    b.sprite('flame', p, 28, 30, age * 30, pal[0], .9)
    b.arc(p, 10.5, age * 18, age * 18 + 4.2, .9, 0x72ff54, .82)
    b.glow(p, 17, pal[0], .96)
    b.glow(p, 5.5, pal[1], 1.1)
    drawOrbFlightAccent(b, p, dir, age, s, bolt)
    return
  }
  if (impact >= 0 && !isWhiff(s)) {
    const u = sat(impact / .35), fade = (1 - u) ** 1.9
    const r = Math.max(22, s.radius || 28) * sat(u * 1.35)
    b.ink.glow(to, 15 * (1 - u * .2), 0x14061f, .86 * fade)
    b.arc(to, r, 0, TAU, 1.7, pal[0], .84 * fade)
    b.arc(to, r * .68, u * 5, u * 5 + 4.5, 1.0, 0x72ff54, .76 * fade)
    b.sprite('blast', to, 40, 40, u * 52, pal[0], .88 * fade)
    spark(b, to, pal, u, 24, seed, s.reduced ? 4 : 9)
    drawOrbContactAccent(b, to, u, s, bolt)
  }
}

/** Caster, spire & monster magic bolts differentiated by faction & unit. */
export function drawMagicBolt(b,models,s,to,age,spark,bolt) {
  const travel = Math.max(.02, s.travel), impact = age - s.travel
  const {start,pal,seed,key} = s
  const raw = rawOf(s)
  const keeper = raw === 'Ekee' || key === 'wcfx_uEkee'
  const arcaneTower = raw === 'hatw'
  const spiritTower = raw === 'uzg1'
  const destroyer = raw === 'ubsp'
  const serpent = raw?.startsWith('osp') && raw !== 'ospw'
  const talon = raw === 'edot' || raw === 'edtm'
  const faerie = raw === 'efdr'
  const priest = raw === 'hmpr'
  const gargoyleSpike = raw === 'ugar'
  const blight = s.plan.shape === 'blight' || raw === 'unec'
  const dir0 = safeDir(start, to)

  if (age >= 0 && age < .095) {
    if (arcaneTower || spiritTower) {
      const f = 1 - age / .095
      b.arc(start, 7 + 6 * (age / .095), age * 14, age * 14 + TAU, .85, pal[1], .85 * f)
    }
    drawReleaseFlash(b, start, dir0, pal, age, arcaneTower || destroyer ? 13 : 9.5, .095)
  }

  if (age < s.travel && s.travel > 0) {
    const u = sat(age / travel)
    const arch = arcaneTower || spiritTower || gargoyleSpike ? Math.min(10, s.arch * .4) : s.arch
    s.emitterArch = arch
    const posAt = v => {
      const q = parabola(start, to, arch, v)
      if (serpent) {
        const side = perpSide(dir0)
        q.addScaledVector(side, Math.sin(v * 14 + age * 18 + seed) * 4.2 * Math.sin(v * Math.PI))
      }
      return q
    }
    s.emitterPoint = posAt
    const p = posAt(u), prev = posAt(Math.max(0, u - .025))
    const dir = safeDir(prev, p)
    const side = perpSide(dir)
    const skin = key && models.render(key, p, dir, age, travel, 1.04)
    const tail = Math.min(u, .13 / travel)
    const steps = trailSteps(s, 6, 3)
    let last = p

    for (let j = 1; j <= steps; j++) {
      const frac = j / steps
      const q = posAt(Math.max(0, u - tail * frac))
      const k = 1 - j / (steps + 1)
      if (destroyer || blight || spiritTower) {
        b.ink.link(last, q, (destroyer ? 5.2 : 3.4) * k, destroyer ? 0x160824 : 0x1d0e1a, .74 * k)
      }
      if (arcaneTower) {
        // Twin spiraling mana helices from Arcane Tower crystal.
        const h1 = q.clone().addScaledVector(side, Math.cos(age * 22 + j) * 3.8 * k)
        const h2 = q.clone().addScaledVector(side, -Math.cos(age * 22 + j) * 3.8 * k)
        b.line(last, h1, 1.6 * k, pal[0], .68 * k)
        b.line(last, h2, .85 * k, pal[1], .92 * k)
      } else {
        b.line(last, q, (destroyer ? 4.8 : 3.4) * k, pal[0], .45 * k)
        b.line(last, q, .95 * k, pal[1], .94 * k)
      }
      if (keeper && (!s.reduced || j === 1)) {
        const vine = polar(q, 4.2 * k, age * 16 + j * 1.9, Math.sin(age * 14 + j) * 3)
        b.ink.link(q, vine, .95 * k, 0x3f5e1d, .78 * k)
        b.sprite('leaves', vine, 10, 10, age * 12 + j, pal[0], .8 * k, j, true)
      } else if (talon && !s.reduced && j % 2 === 0) {
        b.arc(q, 5.5 * k, age * 16 + j, age * 16 + j + 2.8, .55, pal[1], .72 * k)
      }
      last = q
    }

    if (destroyer) {
      b.ink.glow(p, 9.6, 0x12051f, .94)
      b.arc(p, 10.2, age * 15, age * 15 + 4.4, .95, pal[0], .88)
      b.glow(p, 16, pal[0], .92)
    } else if (gargoyleSpike) {
      b.shard(p.clone().addScaledVector(dir, -15), p, 4.2, [0x7e838c, 0xd9dde6, 0x2f3238], .96)
      b.glow(p, 8, pal[0], .56)
    } else if (priest) {
      b.line(lift(p, -5.5), lift(p, 5.5), .9, 0xffffff, .96)
      b.line(p.clone().addScaledVector(side, -5.5), p.clone().addScaledVector(side, 5.5), .9, 0xffffff, .96)
      b.glow(p, 12, pal[0], .94)
    } else if (faerie) {
      b.glow(p, 10, 0xff6be8, .82)
      b.glow(p, 6.5, pal[1], 1.1)
    } else {
      if (!skin && (arcaneTower || spiritTower)) {
        b.shard(p.clone().addScaledVector(dir, -13), p, 3.8, pal, .95)
      }
      if (blight) b.sprite('whisp', p, 26, 26, age * 46, pal[0], .86)
      b.glow(p, 13, pal[0], skin ? .62 : .98)
      if (!skin) b.glow(p, 5.6, pal[1], 1.05)
    }
    drawOrbFlightAccent(b, p, dir, age, s, bolt)
    return
  }

  if (impact >= 0 && !isWhiff(s)) {
    const u = sat(impact / .32), fade = (1 - u) ** 1.9
    if (destroyer) {
      const r = Math.max(20, s.radius || 26) * sat(u * 1.35)
      b.ink.glow(to, 13 * (1 - u * .2), 0x130622, .86 * fade)
      b.arc(to, r, 0, TAU, 1.5, pal[0], .84 * fade)
    } else if (keeper && !s.reduced) {
      for (let i = 0; i < 4; i++) {
        const a = seed + i * TAU / 4
        const q = polar(to, 5 + 13 * u, a, 3 + 5 * u)
        b.sprite('leaves', q, 11, 11, u * 10 + i, pal[0], .82 * fade, a, true)
      }
    } else if (s.radius > 0) {
      b.arc(to, s.radius * sat(u * 1.35), 0, TAU, 1.3, pal[0], .76 * fade)
    }
    spark(b, to, pal, u, destroyer ? 23 : 16, seed, s.reduced ? 3 : 6)
    drawOrbContactAccent(b, to, u, s, bolt)
  }
}

/** Hero Orb attacks:
 * - 'orb_ray' (or travel === 0): zero-flight conditional anti-air slots on the
 *   7 zero-missileSpeed melee heroes — immediate release + elemental discharge
 *   bridge + target orb contact on the exact damage tick, never faking delay.
 * - 'orb' (travel > 0): flying elemental orb projectile for moving orb slots. */
export function drawHeroOrb(b,s,to,age,spark,bolt) {
  const orb = s.orb
  const pal = orbPalette(orb, s.pal)
  const {start,seed} = s
  const dir0 = safeDir(start, to)
  const instant = s.plan.shape === 'orb_ray' || !(s.travel > 0)

  if (instant) {
    const dur = Math.max(.22, Math.min(.36, s.life || .3))
    const u = sat(age / dur), fade = (1 - u) ** 1.75
    const flash = sat(1 - age / .11)
    if (flash > 0) {
      drawReleaseFlash(b, start, dir0, pal, age, 13, .11)
      if (orb === 'corruption' || orb === 'darkness') b.ink.glow(start, 8.5, 0x160724, .8 * flash)
      if (orb === 'lightning' && bolt) {
        bolt(b, start, to, pal, seed + Math.floor(age * 35), .96 * flash, 1.25)
      } else {
        if (orb === 'corruption' || orb === 'darkness') {
          b.ink.link(start, to, 2.8 * flash, 0x190829, .72 * flash, 1.6 * flash)
        }
        b.line(start, to, 2.6 * flash, pal[0], .58 * flash, 1.4 * flash, .72 * flash)
        b.line(start, to, .85 * flash, pal[1], .96 * flash, .55 * flash, .96 * flash)
        if (!s.reduced) {
          for (let i = 1; i <= 3; i++) {
            const m = start.clone().lerp(to, i / 4)
            if (orb === 'frost') b.shard(m.clone().addScaledVector(dir0, -5), m, 2.3 * flash, pal, .85 * flash)
            else b.glow(m, 5.5 * flash, orb === 'corruption' ? 0x8ef84a : pal[0], .75 * flash)
          }
        }
      }
    }
    if (!isWhiff(s)) {
      spark(b, to, pal, u, 18, seed, s.reduced ? 3 : 7)
      drawOrbContactAccent(b, to, u, s, bolt)
      if (!s.reduced) b.pulse(to, pal[0], 2.8 * fade, 88)
    }
    return
  }

  const travel = Math.max(.02, s.travel), impact = age - s.travel
  if (age >= 0 && age < .095) drawReleaseFlash(b, start, dir0, pal, age, 11, .095)

  if (age < s.travel) {
    const u = sat(age / travel)
    const p = parabola(start, to, s.arch, u)
    const prev = parabola(start, to, s.arch, Math.max(0, u - .025))
    const dir = safeDir(prev, p)
    const tail = Math.min(u, .13 / travel)
    const steps = trailSteps(s, 6, 3)
    let last = p
    for (let j = 1; j <= steps; j++) {
      const q = parabola(start, to, s.arch, Math.max(0, u - tail * j / steps))
      const k = 1 - j / (steps + 1)
      if (orb === 'corruption' || orb === 'darkness') b.ink.link(last, q, 3.8 * k, 0x160726, .74 * k)
      b.line(last, q, 3.8 * k, pal[0], .48 * k)
      b.line(last, q, 1.05 * k, pal[1], .94 * k)
      last = q
    }
    if (orb === 'corruption' || orb === 'darkness') b.ink.glow(p, 8.2, 0x130620, .9)
    else if (orb === 'frost') b.shard(p.clone().addScaledVector(dir, -10), p, 4.8, pal, .95)
    b.glow(p, 14, pal[0], .96)
    b.glow(p, 5.8, pal[1], 1.12)
    drawOrbFlightAccent(b, p, dir, age, s, bolt)
    return
  }

  if (impact >= 0 && !isWhiff(s)) {
    const u = sat(impact / .32)
    spark(b, to, pal, u, 19, seed, s.reduced ? 4 : 7)
    drawOrbContactAccent(b, to, u, s, bolt)
  }
}
