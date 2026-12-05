let ctx: AudioContext | null = null

function tone(freq: number, start: number, duration: number, volume = 0.18): void {
  if (!ctx) return
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'square'
  osc.frequency.value = freq
  gain.gain.setValueAtTime(volume, ctx.currentTime + start)
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration)
  osc.connect(gain).connect(ctx.destination)
  osc.start(ctx.currentTime + start)
  osc.stop(ctx.currentTime + start + duration + 0.02)
}

/** 扫码提示音：ok 短促高音；error 两声低音；attention 两声上扬（需要填写） */
export function beep(kind: 'ok' | 'error' | 'attention'): void {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    if (kind === 'ok') tone(1760, 0, 0.09)
    else if (kind === 'error') { tone(220, 0, 0.18, 0.25); tone(220, 0.25, 0.18, 0.25) }
    else { tone(880, 0, 0.1); tone(1320, 0.14, 0.12) }
  } catch { /* 无声卡或浏览器不支持时静默 */ }
}
