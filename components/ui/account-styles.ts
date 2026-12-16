/**
 * Utility class sets of the signed-in pages (account, cases, administration). Each element takes its classes
 * explicitly: a descendant selector on the page would also reach the declaration wizard rendered inside it.
 * The focus ring colour comes from `--focus-ring`, set by `page` (and by the wizard for its own region).
 */
export const focusRing = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-(--focus-ring)'

export const page = 'mx-auto max-w-[860px] px-6 py-12 [--focus-ring:#e33]'
/**
 * 7vw between 2.5rem and 5rem from 444px; below, 9vw so that the longest title word (« ADMINISTRATION. ») fits down
 * to 320px instead of being cut.
 */
export const pageTitle = 'my-8 text-[length:max(min(9vw,2.5rem),min(7vw,5rem))] leading-none font-black'
export const pageTitleDot = 'text-[#e33]'
export const heading = 'mt-8 mb-4 text-[1.5rem] font-extrabold'
export const subheading = 'mt-6 mb-2 text-[1.15rem] font-extrabold'
export const link = `underline ${focusRing}`
export const listItem = 'my-4'
export const button = `my-2 cursor-pointer bg-foreground px-4 py-[.8rem] font-bold text-white disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`
export const hint = 'text-[.9rem] text-muted-foreground'
export const notice = 'my-4 border-2 border-foreground p-4'
export const alertNotice = `${notice} border-primary`
export const inlineForm = 'ml-3 inline'
export const inlineCode = 'font-mono text-[.9em]'

export const form = 'my-6 grid gap-4'
export const formLabel = 'grid gap-[.4rem] font-bold'
export const formControl = `w-full border border-foreground bg-white p-[.7rem] text-foreground ${focusRing}`
export const checks = 'grid gap-[.6rem] border-2 border-foreground p-4'
export const checksLegend = 'px-[.4rem] font-extrabold'
export const checkLabel = 'block font-normal'
export const codeBlock = 'my-2 block w-full border-2 border-foreground bg-white p-4 font-mono text-[.85rem] leading-[1.45] wrap-anywhere whitespace-pre-wrap text-foreground'

export const table = 'w-full border-collapse'
export const cell = 'border-b border-foreground px-[.4rem] py-[.6rem] text-left align-top'
export const cellForm = 'mr-2 inline-block'

export const details = 'my-3'
export const summary = `cursor-pointer font-extrabold ${focusRing}`
