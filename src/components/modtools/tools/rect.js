/* the fields every area action sends */
export default function rect({ canvasId, area }) {
  return { canvasid: canvasId, ulcoor: area.tl, brcoor: area.br };
}
