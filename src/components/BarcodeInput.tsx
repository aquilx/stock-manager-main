import { useEffect, useRef, useState } from 'react'
import { ScanBarcode } from 'lucide-react'
import { ScanDetector, normalizeScan } from '../lib/scanDetector'
import { cn } from './ui'

function editableFocused(): boolean {
  const el = document.activeElement as HTMLElement | null
  if (!el || el === document.body) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

type Snapshot = { el: HTMLInputElement | HTMLTextAreaElement; value: string } | null

/** 给 React 受控输入框改值并触发 onChange */
function restoreValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * 扫码枪输入框：扫码枪相当于键盘，输入一串字符后回车。
 * - 没有对话框、也没有其他输入框在编辑时，自动把焦点拉回来。
 * - 焦点在别处（数量框、售价框、按钮、对话框）时，全局识别扫码枪连发：
 *   撤销已经打进去的字符，把这串条码当作一次扫码，回车也不会误触按钮。
 */
export function BarcodeInput({ onScan, disabled, placeholder = '请扫码（或输入条码后按回车）', tone = 'emerald' }: {
  onScan: (code: string) => void
  disabled?: boolean
  placeholder?: string
  tone?: 'emerald' | 'orange' | 'blue'
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')
  const onScanRef = useRef(onScan)
  onScanRef.current = onScan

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

  useEffect(() => {
    if (disabled) return
    const detector = new ScanDetector()
    let snapshot: Snapshot = null
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target === ref.current) { detector.reset(); return }
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) { detector.reset(); return }
      const result = detector.feed(e.key, e.timeStamp)
      if (result === 'pass') {
        if (detector.length === 1) {
          const t = e.target as HTMLElement
          snapshot = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement ? { el: t, value: t.value } : null
        }
        return
      }
      e.preventDefault()
      e.stopPropagation()
      if (result === 'start') {
        if (snapshot) restoreValue(snapshot.el, snapshot.value)
        snapshot = null
        return
      }
      if (result === 'swallow') return
      const code = normalizeScan(result.code)
      if (code) onScanRef.current(code)
      if (!document.querySelector('[role="dialog"]')) ref.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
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
          const code = normalizeScan(value)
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
