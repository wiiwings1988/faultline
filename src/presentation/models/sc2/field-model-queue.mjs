// A local pack can arrive almost immediately. Starting the entire tech tree
// together also schedules every GLTF parse and its continuations together.
// Limit *cold pack starts*, never simulation, existing models or animations.
export class FieldModelQueue {
  live = new Map()
  idle = new Map()
  cancel = null
  closed = false
  #busy
  #yielded = 0

  constructor(busy = null) {
    this.#busy = busy
  }

  enqueue(key, background, start) {
    if (this.closed) return Promise.resolve(null)
    const promise = new Promise((resolve, reject) => {
      const job = isBackground => {
        try { resolve(start(isBackground)) } catch (e) { reject(e) }
      }
      job.skip = () => resolve(null)
      const jobs = background ? this.idle : this.live
      jobs.set(key, job)
    })
    // Keep single-unit creation immediate. A pending idle slot cannot
    // hold up a visible actor. Subsequent misses share the next slots.
    if (!this.cancel && !background) this.#step()
    else this.#schedule()
    return promise
  }

  promote(key) {
    const job = this.idle.get(key)
    if (!job) return
    this.idle.delete(key)
    this.live.set(key, job)
  }

  #step() {
    this.cancel = null
    // A request leaving the queue has only *started*. Its GLB parse, image
    // callbacks and actor binding can still be running when the live queue
    // empties. Delay only speculative requests, with a bounded wait even if
    // the network is slow. A promoted model always takes the next slot.
    if (!this.live.size && this.idle.size && this.#yielded < 4 && this.#busy?.()) {
      this.#yielded++
      this.#schedule()
      return
    }
    this.#yielded = 0
    const jobs = this.live.size ? this.live : this.idle
    const entry = jobs.entries().next().value
    if (!entry) return
    jobs.delete(entry[0])
    this.#schedule()
    entry[1](jobs === this.idle)
  }

  #schedule() {
    if (this.cancel || this.closed) return
    // The timer also lets a hidden / throttled page finish loading.
    const run = () => {
      if (this.cancel !== cancel) return
      cancel()
      this.#step()
    }
    const frame = requestAnimationFrame(run)
    const timer = setTimeout(run, 100)
    const cancel = () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
    this.cancel = cancel
  }

  dispose() {
    this.closed = true
    this.cancel?.()
    this.cancel = null
    for (const jobs of [this.live, this.idle]) {
      for (const job of jobs.values()) job.skip()
      jobs.clear()
    }
  }
}
