// SKETCH – not part of Erfana's source, not compiled, not tested. It shows how main would call the new
// commands of fix 4 (`Overlay.setPersistentOutline` and friends) from `src/main/services/browser/pick/`.
//
// Where it plugs in (inferred from reading the files, to be confirmed when the work is planned):
//   - `pickHighlight.ts`  – the hover outline: today Erfana's band or `Overlay.highlightQuad`.
//   - `pickSelected.ts`   – the selected element's line and its "…" bubble.
//   - `cdp/cdpAllowList.ts` + `cdp/cdpPinned.ts` – three new allow-list entries, parameters pinned as below.
//   - before every `capturePage` – `hideOutlines`, as the engine outline is hidden today.
import type { Debugger } from 'electron'

interface Rgba { readonly r: number; readonly g: number; readonly b: number; readonly a: number }

/** `--color-brand-violet-active` (#7680FF), the Select mode line. */
const LINE: Rgba = Object.freeze({ r: 118, g: 128, b: 255, a: 1 })
/** `--color-brand-violet-muted` as the browser outline uses it: rgba(160, 168, 255, 0.2). */
const FILL: Rgba = Object.freeze({ r: 160, g: 168, b: 255, a: 0.2 })
/** The line's width, DIP – the band's 2 DIP, just outside the box (`inset` stays off). */
const LINE_WIDTH = 2

/** The only two outlines Select mode shows; the allow-list pins `outlineId` to these. */
export type OutlineId = 'hover' | 'selected'

/** Where main wants the "…" bubble: its top-left corner relative to the element box's top-left corner, DIP. */
export interface BubbleSpot { readonly offsetX: number; readonly offsetY: number; readonly size: number }

export interface OutlineColours { readonly line: Rgba; readonly fill: Rgba | null; readonly ink: Rgba }

/** Product colours; in forced colours pass the system highlight as `line` and `fill: null` (`forcedOutline`). */
export const PRODUCT: OutlineColours = Object.freeze({ line: LINE, fill: FILL, ink: Object.freeze({ r: 255, g: 255, b: 255, a: 1 }) })

/** Parameters of `Overlay.setPersistentOutline` – what the allow-list would pin (everything but the node and the bubble's place). */
export function persistentOutlineParams(id: OutlineId, backendNodeId: number, colours: OutlineColours, bubble?: BubbleSpot) {
  return Object.freeze({
    outlineId: id,
    backendNodeId,
    style: Object.freeze({ color: colours.line, width: LINE_WIDTH, ...(colours.fill ? { fillColor: colours.fill } : {}) }),
    ...(bubble ? { bubble: Object.freeze({ ...bubble, color: colours.line, dotColor: colours.ink }) } : {})
  })
}

/**
 * Draws or moves an outline. `sessionId` is the session of the target that owns the node: undefined for the
 * page and its same-process frames, the frame's own session for an out-of-process frame (the node id comes
 * from that session too, as it does for `Overlay.highlightQuad` today).
 *
 * Returns false when the engine does not know the command (stock Electron): the caller keeps today's band.
 */
export async function showOutline(
  dbg: Debugger, sessionId: string | undefined, id: OutlineId, backendNodeId: number,
  colours: OutlineColours = PRODUCT, bubble?: BubbleSpot
): Promise<boolean> {
  try {
    // No `Overlay.enable` and no `DOM.enable` needed: a backend node id is enough.
    await dbg.sendCommand('Overlay.setPersistentOutline', persistentOutlineParams(id, backendNodeId, colours, bubble), sessionId)
    return true
  } catch (error) {
    if (/wasn't found|not found/i.test(String(error))) return false
    throw error // a stale node ("No node found for given backend id") is the caller's to handle: clear the mark
  }
}

/** Removes one outline, or both. One call per session that was ever given an outline. */
export function clearOutline(dbg: Debugger, sessionId: string | undefined, id?: OutlineId): Promise<unknown> {
  return dbg.sendCommand('Overlay.clearPersistentOutlines', id ? { outlineId: id } : {}, sessionId)
}

/**
 * Hides the outlines before a capture and shows them after, without forgetting them. The command returns
 * before the next frame is drawn, so the capture must still wait for a frame without the marks – the same
 * wait the engine outline needs today.
 */
export function hideOutlines(dbg: Debugger, sessionId: string | undefined, hidden: boolean): Promise<unknown> {
  return dbg.sendCommand('Overlay.setPersistentOutlinesHidden', { hidden }, sessionId)
}

// Things the engine does by itself, so main no longer has to:
//   - follow scrolling, in any scroller, in the same frame (this is the point of the change);
//   - follow layout changes, CSS transforms and animations of the element;
//   - stop drawing when the element loses its box or is removed, and draw again when the box returns;
//   - drop everything when the debugger detaches or the page navigates.
// Things main still does:
//   - decide which element is hovered/selected and when (a wheel no longer has to end the hover);
//   - choose the bubble's corner with the shared rule (`actionBubble.ts`) and re-send it when the choice
//     changes – the engine keeps the bubble at the offset it was given;
//   - take the click on the bubble in the mouse router: the engine's bubble is paint only;
//   - the element label in the pick row, and the still picture during a capture.
