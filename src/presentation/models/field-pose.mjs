// Authored field rigs use interpolated match seconds. Sample every new
// visible time, including the first draw after an offscreen interval.
// State changes and shot events may still force a sample at the same time.
export function poseSampleDue(time, sampledAt, inView, offscreenInterval) {
  return time !== sampledAt && (inView || time < sampledAt || time - sampledAt >= offscreenInterval)
}
