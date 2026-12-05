import { useEffect, useRef, useState } from 'react'
import { ScanBarcode } from 'lucide-react'
import { cn } from './ui'

function editableFocused(): boolean {
  const el = document.activeElement as HTMLElement | null
  if (!el || el === document.body) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

/**
 * 扫码枪输入框：扫码枪相当于键盘，输入一串字符后回车。
 * 没有对话框、也没有其他输入框在编辑时，自动把焦点拉回来，保证扫码不会丢。
 */
export function BarcodeInput({ onScan, disabled, placeholder = '请扫码（或输入条码后按回车）', tone = 'emerald' }: {
  onScan: (code: string) => void
  disabled?: boolean
  placeholder?: string
  tone?: 'emerald' | 'orange' | 'blue'
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')

  useEffect(() => {
    if (disabled) return
    ref.current?.focus()
    const timer = window.setInterval(() => {
      if (document.querySelector('[role="dialog"]')) return
      if (document.activeElement === ref.current || editableFocused()) return
      ref.current?.focus()
    }, 400)
    return () => window.clearInterval(timer)
  }, [disabled])

  const ring = { emerald: 'focus:border-emerald-500 focus:ring-emerald-100', orange: 'focus:border-orange-500 focus:ring-orange-100', blue: 'focus:border-blue-500 focus:ring-blue-100' }[tone]

  return (
    <div className="relative">
      <ScanBarcode className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={30} />
      <input
        ref={ref}
        value={value}
        disabled={disabled}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          const code = value.trim()
          setValue('')
          if (code) onScan(code)
        }}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        className={cn('h-16 w-full rounded-2xl border-2 border-slate-300 bg-white pl-16 pr-4 text-2xl font-medium outline-none transition focus:ring-4', ring)}
        data-testid="barcode-input"
      />
    </div>
  )
}
