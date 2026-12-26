/**
 * Cross-engine, cross-CPU bit-exact deterministic math for 20 Hz lockstep simulation.
 *
 * ECMAScript guarantees IEEE-754 correctly rounded bit-identical results across
 * V8, JavaScriptCore, and SpiderMonkey (x86_64 & ARM64) for `+`, `-`, `*`, `/`,
 * `Math.sqrt`, `Math.floor`, `Math.ceil`, `Math.round`, `Math.trunc`, `Math.abs`,
 * `Math.min`, `Math.max`, and `Math.imul`.
 *
 * Conversely, `Math.sin`, `Math.cos`, `Math.atan2`, `Math.hypot`, `Math.pow`,
 * `Math.exp`, and `Math.log` are implementation-defined and can diverge by >=1 ULP
 * across browsers/CPUs, causing lockstep desyncs. Every domain/units module must
 * use the pure-IEEE-754 algebraic implementations below instead.
 */

export const DET_PI = 3.141592653589793
export const DET_TWO_PI = 6.283185307179586
export const DET_HALF_PI = 1.5707963267948966
export const DET_QUARTER_PI = 0.7853981633974483
export const DET_SQRT2 = 1.4142135623730951

// Cody-Waite split constants for π/2 so range reduction remains accurate to ~1e-15.
const INV_HALF_PI = 0.6366197723675814
const HALF_PI_HI = 1.5707963267341256
const HALF_PI_LO = 6.077100506506192e-11

// tan(π/8) = sqrt(2) - 1, exact IEEE-754 double.
const TAN_PI_OVER_8 = 0.41421356237309503

// Pure polynomial core on r in [-π/4, π/4] (error < 2e-15).
function sinCore(r: number): number {
  const r2 = r * r
  return r * (
    1 + r2 * (
      -1.6666666666666632e-1 + r2 * (
        8.3333333333224895e-3 + r2 * (
          -1.9841269829857949e-4 + r2 * (
            2.7557313707070068e-6 + r2 * (
              -2.5050760253406863e-8 + r2 * 1.5896909952115501e-10
            )
          )
        )
      )
    )
  )
}

function cosCore(r: number): number {
  const r2 = r * r
  return 1 + r2 * (
    -0.5 + r2 * (
      4.1666666666666602e-2 + r2 * (
        -1.3888888888874110e-3 + r2 * (
          2.4801587289476729e-5 + r2 * (
            -2.7557314351390663e-7 + r2 * (
              2.0875723212981748e-9 - r2 * 1.1359647557788195e-11
            )
          )
        )
      )
    )
  )
}

/** Bit-exact deterministic sine (uses only IEEE-754 + - * and Math.round). */
export function detSin(x: number): number {
  if (!Number.isFinite(x)) return 0
  if (x === 0) return 0
  const k = Math.round(x * INV_HALF_PI)
  const r = (x - k * HALF_PI_HI) - k * HALF_PI_LO
  const q = ((k % 4) + 4) % 4
  if (q === 0) return sinCore(r)
  if (q === 1) return cosCore(r)
  if (q === 2) return -sinCore(r)
  return -cosCore(r)
}

/** Bit-exact deterministic cosine (uses only IEEE-754 + - * and Math.round). */
export function detCos(x: number): number {
  if (!Number.isFinite(x)) return 1
  if (x === 0) return 1
  const k = Math.round(x * INV_HALF_PI)
  const r = (x - k * HALF_PI_HI) - k * HALF_PI_LO
  const q = ((k % 4) + 4) % 4
  if (q === 0) return cosCore(r)
  if (q === 1) return -sinCore(r)
  if (q === 2) return -cosCore(r)
  return sinCore(r)
}

// Exact IEEE-754 Horner Taylor series for atan(t) on |t| <= tan(π/8) ≈ 0.4142 (error < 1e-15).
function atanSmall(t: number): number {
  const t2 = t * t
  return t * (
    1 + t2 * (
      -1 / 3 + t2 * (
        1 / 5 + t2 * (
          -1 / 7 + t2 * (
            1 / 9 + t2 * (
              -1 / 11 + t2 * (
                1 / 13 + t2 * (
                  -1 / 15 + t2 * (
                    1 / 17 + t2 * (
                      -1 / 19 + t2 * (
                        1 / 21 + t2 * (
                          -1 / 23 + t2 * (
                            1 / 25 + t2 * (
                              -1 / 27 + t2 * (
                                1 / 29 + t2 * (
                                  -1 / 31 + t2 * (
                                    1 / 33 - t2 / 35
                                  )
                                )
                              )
                            )
                          )
                        )
                      )
                    )
                  )
                )
              )
            )
          )
        )
      )
    )
  )
}

function atanUnit(z: number): number {
  if (z <= TAN_PI_OVER_8) return atanSmall(z)
  return DET_QUARTER_PI + atanSmall((z - 1) / (z + 1))
}

/** Bit-exact deterministic atan2(y, x) (uses only IEEE-754 + - * /). */
export function detAtan2(y: number, x: number): number {
  if (!Number.isFinite(y) || !Number.isFinite(x)) return 0
  if (x === 0) {
    if (y > 0) return DET_HALF_PI
    if (y < 0) return -DET_HALF_PI
    return 0
  }
  const ax = x < 0 ? -x : x
  const ay = y < 0 ? -y : y
  const ang = ay <= ax
    ? atanUnit(ay / ax)
    : DET_HALF_PI - atanUnit(ax / ay)
  if (x > 0) return y < 0 ? -ang : ang
  return y < 0 ? -(DET_PI - ang) : (DET_PI - ang)
}

/** Bit-exact deterministic Euclidean length sqrt(dx^2 + dy^2) (overflow-safe IEEE-754). */
export function detHypot(dx: number, dy: number): number {
  const ax = dx < 0 ? -dx : dx
  const ay = dy < 0 ? -dy : dy
  if (ax === 0) return ay
  if (ay === 0) return ax
  if (ax >= ay) {
    const r = ay / ax
    return ax * Math.sqrt(1 + r * r)
  }
  const r = ax / ay
  return ay * Math.sqrt(1 + r * r)
}

/** Canonicalize network-submitted coordinates to 1/64-unit binary grid (exact in IEEE-754). */
export function quantizeNetNumber(v: number): number {
  if (!Number.isFinite(v)) return 0
  return Math.round(v * 64) / 64
}

/** Fast 32-bit FNV/Murmur hash mixer for deterministic simulation state checksums. */
export function hashMix(h: number, v: number): number {
  let x = (h ^ (v | 0)) >>> 0
  x = Math.imul(x, 0x01000193) >>> 0
  x ^= x >>> 13
  return x >>> 0
}

/** Deterministic 32-bit hash of a short string (e.g. unit kind / order action). */
export function hashStr(h: number, s: string): number {
  let out = h >>> 0
  for (let i = 0; i < s.length; i++) {
    out = hashMix(out, s.charCodeAt(i))
  }
  return out
}
