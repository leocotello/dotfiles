/**
 * How other components open the command palette without a shared React context: the palette
 * (mounted once in the app shell) listens for this window event.
 */

export const OPEN_PALETTE_EVENT = "indexator:open-search";

export interface OpenPaletteDetail {
  /** Text to start with (e.g. what was already typed in a page's search field). */
  query?: string;
}

export function openCommandPalette(detail: OpenPaletteDetail = {}): void {
  window.dispatchEvent(new CustomEvent<OpenPaletteDetail>(OPEN_PALETTE_EVENT, { detail }));
}

let returningFocus = false;

/**
 * True while the palette is handing focus back to the element that opened it. A search field
 * that opens the palette on focus must ignore that focus, or closing would reopen it at once.
 */
export function isReturningFocus(): boolean {
  return returningFocus;
}

export function markReturningFocus(): void {
  returningFocus = true;
  setTimeout(() => {
    returningFocus = false;
  }, 0);
}
