/**
 * Utility class sets shared by several pages (detail pages, error pages). Font sizes use arbitrary values such as
 * `text-[14px]`: the named sizes (`text-sm`…) would also change the line height.
 */
export const textLink = 'inline-flex items-center gap-3 text-[14px] font-black hover:underline hover:decoration-2 hover:underline-offset-5'
export const sectionKicker = 'font-mono text-[14px] font-extrabold tracking-[.03em] text-primary'
export const kickerSquare = 'mr-2 inline-block size-[9px] bg-primary'
export const detailWrap = 'mx-auto max-w-[1600px] px-[5%] pt-[45px] pb-[100px] mobile:pt-[30px]'
export const detailTitle = 'my-6 text-[length:clamp(48px,6vw,92px)] leading-[.95] font-[1000] tracking-[-.07em] mobile:text-[length:clamp(32px,10vw,65px)]'
export const demoNotice = 'flex items-start gap-3 border-2 border-foreground bg-muted px-5 py-[17px] text-[14px] leading-[1.5]'
export const detailSection = 'mt-12 border-t-2 border-foreground pt-8'
export const detailSectionTitle = 'my-4 text-[36px] font-black tracking-[-.05em]'
export const detailText = 'max-w-[720px] text-[16px] leading-[1.7]'
export const asideBox = 'border-2 border-foreground p-[22px]'
export const asideLabel = 'mb-[18px] block font-mono text-[14px] font-extrabold tracking-[.03em]'
export const orgLogo = 'flex shrink-0 items-center justify-center bg-foreground font-black text-background'
export const errorPage = 'mx-auto min-h-[60vh] max-w-[1000px] px-[5%] py-[110px]'
export const errorCode = 'font-mono font-black text-primary'
export const errorTitle = 'text-[length:clamp(48px,7vw,90px)] leading-[.95] font-[1000] tracking-[-.07em]'
export const errorText = 'my-[25px] max-w-[600px] text-[17px] leading-[1.6]'
