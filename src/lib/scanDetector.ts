/**
 * 识别扫码枪的"连发"：扫码枪每个字符间隔通常只有几毫秒，最后带回车；人手打字一般 > 50ms。
 * 连续 3 个字符间隔都很短，就认定为扫码：
 *   - 'pass'    交给浏览器正常处理
 *   - 'start'   刚确认是扫码：调用方应撤销前两个已经打进输入框的字符，并拦截本键
 *   - 'swallow' 扫码中，拦截本键
 *   - {code}    扫码结束（回车），拦截回车并把 code 当作一次扫码
 */
export type DetectResult = 'pass' | 'start' | 'swallow' | { code: string }

export class ScanDetector {
  private buffer = ''
  private last = -Infinity
  private bursting = false

  constructor(private gapMs = 35, private minBurst = 3, private enterGapMs = 120) {}

  feed(key: string, t: number): DetectResult {
    const gap = t - this.last
    if (key === 'Enter') {
      const result: DetectResult = this.bursting && gap <= this.enterGapMs && this.buffer.length >= this.minBurst
        ? { code: this.buffer }
        : 'pass'
      this.reset()
      return result
    }
    if (key.length !== 1) {
      this.reset()
      return 'pass'
    }
    this.last = t
    if (gap > this.gapMs) {
      this.buffer = key
      this.bursting = false
      return 'pass'
    }
    this.buffer += key
    if (this.bursting) return 'swallow'
    if (this.buffer.length >= this.minBurst) {
      this.bursting = true
      return 'start'
    }
    return 'pass'
  }

  /** 当前这一串里已收到的字符数（1 表示新一串的第一个字符） */
  get length(): number {
    return this.buffer.length
  }

  reset(): void {
    this.buffer = ''
    this.last = -Infinity
    this.bursting = false
  }
}

/** 全角数字字母（中文输入法全角模式）转半角，去首尾空白 */
export function normalizeScan(raw: string): string {
  return raw.normalize('NFKC').trim()
}

/** 给 React 受控输入框改值并触发 onChange（撤销扫码枪误打进输入框的字符） */
export function restoreValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
