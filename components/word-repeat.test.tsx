import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { WordRepeat } from '@/components/word-repeat'

const rows = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('.word-repeat-row')]

describe('WordRepeat', () => {
  it('repeats « fucklog » by default, hidden from assistive technologies', () => {
    const { container } = render(<WordRepeat/>)
    const root = container.firstElementChild as HTMLElement
    expect(root).toHaveAttribute('aria-hidden', 'true')
    expect(root.textContent?.match(/fucklog/g)?.length).toBeGreaterThan(5)
  })

  it('renders two identical copies per row, so the scroll loops without a visible seam', () => {
    const { container } = render(<WordRepeat word="preuves" rows={2}/>)
    for (const row of rows(container)) {
      const [first, second] = row.querySelectorAll('.word-repeat-group')
      expect(second?.textContent).toBe(first?.textContent)
    }
  })

  it('alternates the direction between rows when asked', () => {
    const { container } = render(<WordRepeat rows={3} direction="right" alternate/>)
    expect(rows(container).map(row => row.dataset.direction)).toEqual(['right', 'left', 'right'])
  })

  it('keeps one direction without alternate, and exposes speed and variant to the stylesheet', () => {
    const { container } = render(<WordRepeat rows={2} speed={12} variant="outline" className="extra"/>)
    expect(rows(container).map(row => row.dataset.direction)).toEqual(['left', 'left'])
    const root = container.firstElementChild as HTMLElement
    expect(root).toHaveClass('word-repeat', 'word-repeat-outline', 'word-repeat-animated', 'extra')
    expect(root.style.getPropertyValue('--word-repeat-duration')).toBe('12s')
  })

  it('is static when not animated', () => {
    const { container } = render(<WordRepeat animated={false}/>)
    expect(container.firstElementChild).not.toHaveClass('word-repeat-animated')
  })
})
