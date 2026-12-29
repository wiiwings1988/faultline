// PLACEHOLDER_WC3. Reuse the skinning work of the peer camera only when
// the same member was already projected this frame. Keep storage independent.
// Both packets share the plan, including the palette's exact byte length.
// A bulk copy also fills unused padding, which is outside the draw range.
// Neither camera ever writes to the other camera's storage.
function copySlot(peer,slot,target) {
  target.set(peer.meshes[slot].skeleton.boneMatrices)
  return true
}

function slotMatchesIds(peer, slotIdx, ids, count) {
  if (peer.slotCounts[slotIdx] !== count) return false
  const pIds = peer.slotIds[slotIdx]
  if (!pIds) return false
  for (let k = 0; k < count; k++) {
    if (pIds[k] !== ids[k]) return false
  }
  return true
}

/**
 * Copies the whole palette when the peer pass
 * already emitted a slot with the exact same ordered member IDs in this frame.
 */
export function tryCopyMatchingPeerSlot(peer, frame, preferredSlot, ids, count, target) {
  if (!peer || peer.frame !== frame) return false
  const used = peer.usedSlots
  if (used <= 0) return false

  if (preferredSlot < used && slotMatchesIds(peer, preferredSlot, ids, count)) {
    return copySlot(peer,preferredSlot,target)
  }
  for (let s = 0; s < used; s++) {
    if (s === preferredSlot) continue
    if (slotMatchesIds(peer, s, ids, count)) {
      return copySlot(peer,s,target)
    }
  }
  return false
}

/**
 * Copies a single member's `jointStride` skinning matrix slice from any active
 * slot of the peer pass in the same frame, enabling zero-math matrix reassembly
 * when camera Z order, frustum membership, or shadow hit-flash merging differs.
 */
export function tryCopyPeerMemberSlice(peer, frame, objId, jointStride, target, dstOffset) {
  if (!peer || peer.frame !== frame) return false
  const used = peer.usedSlots
  for (let s = 0; s < used; s++) {
    const len = peer.slotCounts[s]
    const pIds = peer.slotIds[s]
    for (let k = 0; k < len; k++) {
      if (pIds[k] === objId) {
        const src = peer.meshes[s].skeleton.boneMatrices
        let from=k*jointStride
        const end=from+jointStride
        for(;from<end;from++)target[dstOffset++]=src[from]
        return true
      }
    }
  }
  return false
}
