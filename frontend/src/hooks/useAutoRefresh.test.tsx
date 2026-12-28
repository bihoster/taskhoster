import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useAutoRefresh } from './useAutoRefresh.ts'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

test('atualiza no intervalo e para enquanto ha arrasto ou campo em edicao', () => {
  const refresh = vi.fn()
  renderHook(() => useAutoRefresh(refresh, 1000))
  vi.advanceTimersByTime(1000)
  expect(refresh).toHaveBeenCalledTimes(1)

  window.dispatchEvent(new Event('dragstart'))
  vi.advanceTimersByTime(3000)
  expect(refresh).toHaveBeenCalledTimes(1)
  window.dispatchEvent(new Event('dragend'))

  const field = document.body.appendChild(document.createElement('textarea'))
  field.focus()
  vi.advanceTimersByTime(3000)
  expect(refresh).toHaveBeenCalledTimes(1)

  field.blur()
  vi.advanceTimersByTime(1000)
  expect(refresh).toHaveBeenCalledTimes(2)
})
