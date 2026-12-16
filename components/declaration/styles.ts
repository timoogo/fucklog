/**
 * Utility class sets of the declaration wizard. The focus ring colour comes from `--focus-ring`, set by the region
 * the element is rendered in: the wizard sets the primary red, the signed-in pages their own red.
 */
export const focusRing = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-(--focus-ring)'
/** Headings that receive focus after a change of view: no ring on click, a wider one from the keyboard. */
export const focusableHeading = 'focus:outline-none focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-primary'

export const kicker = 'm-0 font-mono text-[.8rem] font-bold tracking-[.08em] text-muted-foreground'
export const hint = 'm-0 text-[.88rem] text-muted-foreground'
export const errorText = 'm-0 text-[.9rem] font-bold text-primary'
export const statusText = 'mt-1 mb-0 min-h-[1.2em] text-[.88rem] text-muted-foreground'
export const requirement = 'text-[.85rem] font-medium text-muted-foreground'

export const fields = 'grid gap-5'
export const subfields = 'border-l-[3px] border-muted pl-4'
export const row = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-4'
export const field = 'grid content-start gap-[.35rem]'
export const fieldLabel = 'font-extrabold'
export const fieldset = 'm-0 grid gap-3 border-2 border-foreground p-4'
export const legend = 'px-[.4rem] font-extrabold'
export const control = `w-full border-2 border-foreground bg-white p-[.65rem] text-foreground aria-invalid:border-primary aria-invalid:shadow-[inset_4px_0_0_var(--color-primary)] ${focusRing}`
export const textarea = `${control} resize-y leading-[1.45]`
export const choiceInput = `size-[1.15rem] shrink-0 accent-foreground ${focusRing}`

const buttonBase = `m-0 inline-flex cursor-pointer items-center justify-center gap-[.4rem] border-2 border-foreground px-4 py-[.7rem] font-extrabold no-underline disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`
export const button = `${buttonBase} bg-foreground text-background`
export const buttonSecondary = `${buttonBase} bg-background text-foreground hover:bg-muted`
export const buttonDanger = `${buttonBase} border-primary bg-primary text-white`
/** A file input wrapped in a label that looks like a button: the ring goes on the label. */
export const fileButton = 'has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-primary'
export const linkButton = `m-0 cursor-pointer bg-transparent p-0 text-left font-bold text-foreground underline underline-offset-3 disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`
export const link = `underline ${focusRing}`
export const actions = 'flex flex-wrap items-center gap-2'
/** Third-level heading of the signed-in pages. */
export const subheading = 'mt-6 mb-2 text-[1.15rem] font-extrabold'
export const badge = 'inline-block border border-foreground px-[.35rem] text-[.8rem] font-bold text-foreground'
export const badgePublic = 'bg-foreground text-background'

/** A keyword chip; the summary shows the same chips without buttons. Kept here: a constant exported by a client module is a client reference in server components. */
export const chip = 'm-0 inline-flex items-center gap-[.15rem] border-2 border-foreground bg-background py-[.15rem] pl-[.6rem] font-bold'
