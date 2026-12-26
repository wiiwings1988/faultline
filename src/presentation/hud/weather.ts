import {HZ, type BattleWeather, type Frame, type WeatherKind} from '../../domain/shared.ts'
import {elevation} from '../stage/camera.mjs'

const conditions: Record<WeatherKind, {name: string, icon: string, forecast: string, arrival: string}> = {
  clear: {
    name: '晴天', icon: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    forecast: '即将放晴，地面部队可正常行军', arrival: '天气晴朗，地面移速正常，空军留意风向',
  },
  rain: {
    name: '降雨', icon: 'M6 14a4 4 0 0 1-1-8 6 6 0 0 1 11.5 1A3.5 3.5 0 1 1 18 14H6Zm2 3-2 4m7-4-2 4m7-4-2 4',
    forecast: '即将降雨，雨势变大后地面部队会减速', arrival: '大雨会拖慢地面部队，工人和矿骡不受影响',
  },
  snow: {
    name: '降雪', icon: 'M12 2v20M4 7l16 10M4 17 20 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4m10 14-1-4 4-1M4 14l4 1-1 4M17 5l-1 4 4 1',
    forecast: '即将降雪，积雪越厚，地面部队越慢', arrival: '开始降雪，沿菌毯行军可免受积雪减速',
  },
  sand: {
    name: '沙尘', icon: 'M2 8h13a3 3 0 1 0-3-3M5 12h17M2 16h9a3 3 0 1 1-3 3M16 17h2m2 3h1M5 4h1',
    forecast: '沙尘将至，地面部队会减速', arrival: '沙尘来袭，攻城坦克和飓风飞弹车的减速幅度减半',
  },
  wind: {
    name: '阵风', icon: 'M2 8h8a3 3 0 1 0-3-3M5 12h14a3 3 0 1 0-3-3M2 16h11a3 3 0 1 1-3 3',
    forecast: '阵风将至，空军顺风加速，逆风减速', arrival: '阵风吹来，空军沿箭头方向飞行更快',
  },
}

const forecastTicks = 10 * HZ
export function weatherCountdown(seconds: number): string {
  if (seconds < 60) return seconds + '秒后'
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + '后'
}
function weatherName(kind: WeatherKind, intensity: number): string {
  if (kind === 'rain') return intensity >= .85 ? '暴雨' : intensity > .60 ? '大雨' : '小雨'
  if (kind === 'snow') return intensity >= .85 ? '暴雪' : intensity >= .60 ? '大雪' : '小雪'
  if (kind === 'sand' && intensity >= .80) return '沙暴'
  return conditions[kind].name
}

export function weatherBulletin(w: BattleWeather, tick: number, revealTick = 0): string {
  if (w.endTick - tick <= forecastTicks) {
    if (w.kind === w.next) return '风向即将改变，留意空军航向'
    if (w.kind === 'snow' && w.next === 'clear') return '降雪即将停止，地面移速会随融雪逐渐恢复'
    if (w.next === 'clear' && w.snowCover > 0) return '即将放晴，残雪融尽后地面移速恢复'
    if (w.next === 'rain' && w.nextPeak <= .60) return '小雨将至，降雨不会额外拖慢地面部队'
    return conditions[w.next].forecast
  }
  const noticeStart = w.startTick === 0 ? revealTick : w.startTick
  if (tick - noticeStart >= 6 * HZ) return ''
  if (w.startTick === 0) {
    const opening = '开局' + weatherName(w.kind, w.peak)
    switch (w.kind) {
      case 'clear': return opening + '，地面移速正常，空军顺风更快'
      case 'wind': return opening + '，空军沿箭头飞行加速，逆风减速'
      case 'rain': return opening + (w.groundSlow > 0 ? '，地面部队减速，工人和矿骡除外' : '，地面移速正常')
      case 'snow': return opening + '，积雪越厚行军越慢，菌毯上不受影响'
      case 'sand': return opening + '，地面部队减速，坦克和飓风飞弹车减速减半'
    }
  }
  if (w.snowCover > 0) {
    if (w.kind === 'clear') return '雪已停，地面移速随积雪消融逐渐恢复'
    if (w.kind === 'wind') return '阵风吹来，空军顺风加速，地面仍有积雪'
    if (w.kind === 'sand') return '沙尘和残雪都会减速，菌毯只免除积雪影响'
    if (w.kind === 'rain') return w.peak > .60 ? '雨势将增强，地面仍受残雪影响' : '小雨不额外减速，地面仍有残雪'
  }
  if (w.kind === 'rain' && w.peak <= .60) return '小雨不影响地面移速，空军留意风向'
  return conditions[w.kind].arrival
}

const percent = (fraction: number) => Math.round(fraction * 10000) / 100 + '%'
const amount = (fraction: number) => Math.round(fraction * 100) + '%'
const bearingName = (angle: number) => ['东', '东南', '南', '西南', '西', '西北', '北', '东北'][Math.round((angle + 360) / 45) % 8]
const icon = (path: string, cls = '') =>
  `<svg class="stamp ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
const boot = icon('M4 3h8v6l3 4 5 1.5q2 .5 2 3.5H3v-5l1-3Zm-1 18h5m3 0h3m3 0h4M9 7h3m-3 3h4')
const aircraft = icon('M12 2q2 0 2 4v3l8 5v2l-8-2v4l3 2v2l-5-1-5 1v-2l3-2v-4l-8 2v-2l8-5V6q0-4 2-4Z')
const arrow = icon('M3 12h18m-7-7 7 7-7 7', 'weather-arrow')

function surfaceReport(w: BattleWeather): string {
  const precipitation = w.kind === 'rain' ? '雨量 ' + amount(w.intensity) + (w.thunder ? ' · 雷暴' : '') :
    w.kind === 'sand' ? '沙量 ' + amount(w.intensity) : w.kind === 'snow' ? '雪量 ' + amount(w.intensity) : ''
  const snow = w.snowCover > 0 || w.kind === 'snow' ? '积雪 ' + amount(w.snowCover) : ''
  return [precipitation, snow].filter(Boolean).join(' · ')
}

function groundEffect(w: BattleWeather): string {
  const direct = w.kind === 'rain' ? '雨量超过 60% 时，移速最多降低 1%。' :
    w.kind === 'sand' ? '沙尘越浓，移速越低，最多降低 1%。' : ''
  const snow = w.kind === 'snow' || w.snowCover > 0
  if (!direct && !snow) return '当前天气不影响地面行军。'
  const cover = snow ? '积雪最多减速 2%，沿菌毯行军可免除这部分减速。' : ''
  return direct + cover + '工人和矿骡不受影响，攻城坦克和飓风飞弹车只受一半影响。'
}

function write(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text
}

// Both notices are windows in match time. A skipped snapshot, pause or
// reconnect needs no queue and can never replay an expired announcement.
export class WeatherReadout {
  private readonly root: HTMLElement
  private readonly icon: SVGPathElement
  private readonly current: HTMLElement
  private readonly ground: HTMLElement
  private readonly arrow: SVGSVGElement
  private readonly air: HTMLElement
  private readonly next: HTMLElement
  private readonly notice: HTMLElement
  private readonly forecastIcon: SVGPathElement
  private readonly report: HTMLElement
  private readonly details: HTMLElement
  private readonly groundEffect: HTMLElement
  private readonly groundStat: HTMLElement
  private readonly wind: HTMLElement
  private readonly airStat: HTMLElement
  private readonly forecast: HTMLElement
  private lastTick = -1
  private revealTick = 0
  private lastWeather?: BattleWeather
  private bearing?: number

  constructor(root: HTMLElement) {
    this.root = root
    root.innerHTML = `
      <div class="weather-dock">
        <div class="weather-line" role="group" tabindex="0" aria-label="天气与移速" aria-describedby="weather-info">
          <strong>${icon('')}<b></b></strong>
          <span class="weather-ground" aria-label="地面移速">${boot}<b></b></span>
          <span class="weather-air" aria-label="空军移速与风向">${aircraft}${arrow}<b></b></span>
          <span class="weather-next"><b></b>${icon('')}</span>
        </div>
        <section id="weather-info" class="weather-info" role="tooltip">
          <div class="weather-heading"><strong></strong><span></span></div>
          <div><span>地面移速</span><b class="weather-ground-stat"></b></div>
          <p class="weather-ground-effect"></p>
          <div><span>空军移速</span><b class="weather-air-stat"></b></div>
          <p class="weather-wind"></p>
          <div class="weather-forecast"><span>下次变化</span><b></b></div>
        </section>
      </div>
      <div class="weather-notice" role="status" aria-atomic="true"></div>`
    this.icon = root.querySelector('strong path')!
    this.current = root.querySelector('strong b')!
    this.ground = root.querySelector('.weather-ground b')!
    this.arrow = root.querySelector('.weather-arrow')!
    this.air = root.querySelector('.weather-air b')!
    this.next = root.querySelector('.weather-next b')!
    this.forecastIcon = root.querySelector('.weather-next path')!
    this.report = root.querySelector('.weather-heading strong')!
    this.details = root.querySelector('.weather-heading span')!
    this.groundEffect = root.querySelector('.weather-ground-effect')!
    this.groundStat = root.querySelector('.weather-ground-stat')!
    this.wind = root.querySelector('.weather-wind')!
    this.airStat = root.querySelector('.weather-air-stat')!
    this.forecast = root.querySelector('.weather-forecast b')!
    this.notice = root.querySelector('.weather-notice')!
  }

  // Loading may consume several simulation seconds before the field is visible.
  reveal(frame: Frame): void {
    this.revealTick = frame.weather?.startTick === 0 ? frame.tick : 0
    this.lastTick = -1
    this.render(frame)
  }

  render({weather: w, tick, winner}: Frame): void {
    if (tick < this.revealTick || !w) this.revealTick = 0
    if (!w || winner !== null) {
      if (!this.root.hidden) {
        this.root.hidden = true
        this.notice.textContent = ''
      }
      this.lastTick = -1
      return
    }
    if (tick === this.lastTick && w === this.lastWeather) return
    this.lastTick = tick
    this.lastWeather = w
    if (this.root.hidden) this.root.hidden = false
    if (this.root.dataset.kind !== w.kind) {
      this.root.dataset.kind = w.kind
      this.icon.setAttribute('d', conditions[w.kind].icon)
    }
    const name = weatherName(w.kind, w.intensity)
    write(this.current, name)
    const remaining = Math.ceil((w.endTick - tick) / HZ)
    const warning = w.endTick - tick <= forecastTicks
    this.root.classList.toggle('weather-warning', warning)
    if (this.bearing !== w.windDirection) {
      this.bearing = w.windDirection
      const angle = w.windDirection * Math.PI / 180
      // Match the ground-plane projection used by FieldCamera.project.
      const projected = Math.atan2(Math.sin(angle) * Math.sin(elevation), Math.cos(angle))
      this.arrow.style.transform = `rotate(${projected}rad)`
    }
    const slow = w.groundSlow <= 0 ? '0%' : w.groundSlow < .0001 ? '≈0%' : '−' + percent(w.groundSlow)
    const air = percent(w.airBonus)
    const change = w.next === w.kind ? '风向变化' : w.next === 'clear' ? '放晴' : weatherName(w.next, w.nextPeak)
    const nextIcon = conditions[w.next === w.kind ? 'wind' : w.next].icon
    if (this.forecastIcon.getAttribute('d') !== nextIcon) this.forecastIcon.setAttribute('d', nextIcon)
    this.root.classList.toggle('weather-slow', w.groundSlow > 0)
    write(this.ground, slow)
    write(this.air, w.airBonus ? '±' + air : '0%')
    write(this.next, weatherCountdown(remaining))
    write(this.report, name)
    write(this.details, surfaceReport(w))
    write(this.groundStat, w.groundSlow > 0 ? slow : '正常')
    write(this.groundEffect, groundEffect(w))
    write(this.airStat, w.airBonus ? '顺风 +' + air + '　逆风 −' + air : '正常')
    write(this.wind, `风吹向${bearingName(w.windDirection)}，风力 ${amount(w.windStrength / 3)}。沿箭头飞行最快，横风不影响移速。`)
    const peak = w.nextPeak > 0 ? ' · 峰值 ' + amount(w.nextPeak) : ''
    const minutes = remaining >= 60 ? Math.floor(remaining / 60) + '分' : ''
    const seconds = remaining % 60 ? remaining % 60 + '秒' : ''
    write(this.forecast, `${minutes}${seconds}后${change}${peak}`)
    // Only this separate, stable sentence goes to the live region.
    write(this.notice, weatherBulletin(w, tick, this.revealTick))
  }
}
