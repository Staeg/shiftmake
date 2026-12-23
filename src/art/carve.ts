/** The part of a carved Rift where people can stand without losing anything to the missing corner. In CSS pixels. */
export interface Safe { x: number; y: number; w: number; h: number }

/** Which corner faces the middle of the board. The other three are whole. */
export interface Corner { left: boolean; top: boolean }

/** `cutX` and `cutY` say how much of the two edges is gone, from 0 to 1. */
export function safeArea(w: number, h: number, corner: Corner, cutX: number, cutY: number): Safe {
  const [sw, sh] = [w * (1 - 0.47 * cutX), h * (1 - 0.3 * cutY)];
  // A little sky above, or the gate would lose its top.
  return { x: corner.left ? w - sw : 0, y: corner.top ? h - sh : h * 0.06, w: sw, h: sh };
}
