import type { ReactElement } from 'react'
import { Bot } from 'lucide-react'
import { useTheme } from '../theme-context'
import eagle from '../../renderer/src/assets/syria-eagle.svg'
import tanalabMarkDark from '../../renderer/src/assets/tanalab-mark-dark.svg'
import tanalabMarkLight from '../../renderer/src/assets/tanalab-mark-light.svg'
import { brandOf, type Brand } from '../../core/brands'

export function BrandAvatar({ brand }: { brand: Brand }): ReactElement {
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: brand.color }} title={brand.label}>
      <svg viewBox="0 0 24 24" width="18" height="18" dangerouslySetInnerHTML={{ __html: brand.glyph }} />
    </div>
  )
}

export function Avatar({ model }: { model?: string; pin?: boolean } = {}): ReactElement {
  const { palette, theme } = useTheme()
  const brand = brandOf(model)
  if (brand) return <BrandAvatar brand={brand} />
  if (palette === 'tanalab')
    return (
      <div
        dir="ltr"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-outline"
        style={{ background: theme === 'dark' ? '#15151B' : '#FFFFFF' }}
      >
        <img
          src={theme === 'dark' ? tanalabMarkDark : tanalabMarkLight}
          alt="tana lab"
          className="h-[22px] w-[22px] object-contain"
          draggable={false}
        />
      </div>
    )
  if (palette === 'syrian')
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: '#054239' }}>
        <img src={eagle} alt="" className="h-6 w-6" draggable={false} />
      </div>
    )
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-white">
      <Bot size={18} />
    </div>
  )
}
