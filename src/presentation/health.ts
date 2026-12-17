// Shared condition colours for the field and the selected-unit readout.
export function healthColor(fraction: number): string {
  return fraction <= 1/3 ? '#ff3826' : fraction <= 2/3 ? '#ffda22' : '#44ef29'
}
