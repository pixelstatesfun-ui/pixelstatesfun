/*
 * One-shot "click a pixel on the map" request.
 *
 * The map controls hand every clicked pixel to takeMapPick() before they
 * paint it, so a tool can simply wait for the next click:
 *
 *   const cell = await pickOnMap();   // [x, y], or null when cancelled
 */

let resolvePick = null;

export function isMapPickActive() {
  return resolvePick !== null;
}

/* stop waiting, the pending pickOnMap() resolves with null */
export function cancelMapPick() {
  resolvePick?.(null);
  resolvePick = null;
}

/* a newer request replaces the pending one */
export function pickOnMap() {
  cancelMapPick();
  return new Promise((resolve) => {
    resolvePick = resolve;
  });
}

/* called by the map controls, true when the click was used up by a request */
export function takeMapPick(cell) {
  if (!resolvePick) return false;
  resolvePick(cell);
  resolvePick = null;
  return true;
}
