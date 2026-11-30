/** Class strings shared by several primitives, so floating surfaces and list rows look the same everywhere. */

/** Menus, selects, popovers: a raised panel that pops in from its trigger. */
export const floatingSurface =
  "z-popover rounded-xl border border-line bg-raised text-ink shadow-md outline-none origin-(--radix-popper-transform-origin) animate-pop-in data-[state=closed]:animate-pop-out";

/** A row inside a menu or listbox. */
export const menuRow =
  "relative flex min-h-9 cursor-default items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-ink outline-none select-none pointer-coarse:min-h-11 pointer-coarse:text-base data-[highlighted]:bg-fill data-[disabled]:pointer-events-none data-[disabled]:text-ink-disabled [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-secondary";

/** The dimmed backdrop behind dialogs and sheets. */
export const scrim =
  "fixed inset-0 z-overlay bg-scrim animate-fade-in data-[state=closed]:animate-fade-out";
