// Selection and form changes invalidate the last paint in RadioPortraits.
// The Warcraft provider retains its existing limit except for selected
// structures. Every SC portrait samples the two clocks on each HUD frame.
export function needsRadioFrame(current, previous, dirty) {
  if (!previous || dirty || current.speaking !== previous.speaking) return true
  if (current.provider && !current.followDisplay) {
    return Math.abs(current.time - previous.time) >= .032
  }
  return current.time !== previous.time || current.poseTime !== previous.poseTime
}
