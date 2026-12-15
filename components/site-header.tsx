import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'

const navLink = 'hover:underline hover:decoration-2 hover:underline-offset-5'

export function SiteHeader() {
  return <header className="bg-foreground text-background"><div className="mx-auto flex min-h-[78px] max-w-[1600px] items-center justify-between gap-[30px] px-[5%] tablet:flex-wrap tablet:gap-4 tablet:py-[18px] mobile:min-h-0"><Link href="/" className="text-[30px] leading-none font-[1000] tracking-[-.08em] mobile:text-[26px]" aria-label="FuckLog, accueil">FUCKLOG<span className="text-primary">.</span></Link><nav className="flex items-center gap-8 text-[14px] font-extrabold tracking-[.01em] tablet:order-3 tablet:w-full tablet:overflow-x-auto tablet:pb-[3px] tablet:whitespace-nowrap mobile:flex-wrap mobile:gap-x-[22px] mobile:gap-y-3.5 mobile:overflow-visible" aria-label="Navigation principale"><Link className={navLink} href="/dossiers">DOSSIERS</Link><Link className={navLink} href="/data">DATA</Link><Link className={navLink} href="/map">CARTE</Link></nav><Link className="flex items-center gap-4 border-2 border-background px-[15px] py-3 text-[14px] font-black hover:bg-background hover:text-foreground mobile:p-[9px]" href="/mes-dossiers">CONTRIBUER <ArrowUpRight size={18}/></Link></div></header>
}
