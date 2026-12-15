import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { WordRepeat } from '@/components/word-repeat'

const rows = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('[data-direction]')]
const tracks = (container: HTMLElement) => rows(container).map(row => row.firstElementChild as HTMLElement)

describe('WordRepeat', () => {
  it('repeats « fucklog » by default, hidden from assistive technologies', () => {
    const { container } = render(<WordRepeat/>)
    const root = container.firstElementChild as HTMLElement
    expect(root).toHaveAttribute('aria-hidden', 'true')
    expect(root.textContent?.match(/fucklog/g)?.length).toBeGreaterThan(5)
  })

  it('renders two identical copies per row, so the scroll loops without a visible seam', () => {
    const { container } = render(<WordRepeat word="preuves" rows={2}/>)
    for (const track of tracks(container)) {
      const [first, second] = track.children
      expect(track.children).toHaveLength(2)
      expect(second?.textContent).toBe(first?.textContent)
    }
  })

  it('alternates the direction between rows when asked', () => {
    const { container } = render(<WordRepeat rows={3} direction="right" alternate/>)
    expect(rows(container).map(row => row.dataset.direction)).toEqual(['right', 'left', 'right'])
  })

  it('keeps one direction without alternate, sets the loop duration and keeps the caller classes', () => {
    const { container } = render(<WordRepeat rows={2} speed={12} className="extra"/>)
    expect(rows(container).map(row => row.dataset.direction)).toEqual(['left', 'left'])
    const root = container.firstElementChild as HTMLElement
    expect(root).toHaveClass('extra')
    expect(root.style.getPropertyValue('--word-repeat-duration')).toBe('12s')
  })

  it('never sets a zero or negative duration', () => {
    const { container } = render(<WordRepeat speed={0}/>)
    expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--word-repeat-duration')).toBe('1s')
  })

  it('scrolls only when animated, and only for users who accept motion', () => {
    const animatedTracks = tracks(render(<WordRepeat rows={2}/>).container)
    for (const track of animatedTracks) expect(track.className).toMatch(/(^| )motion-safe:animate-word-repeat( |$)/)
    const staticTracks = tracks(render(<WordRepeat rows={2} animated={false}/>).container)
    for (const track of staticTracks) expect(track.className).not.toMatch(/animate/)
  })
})
