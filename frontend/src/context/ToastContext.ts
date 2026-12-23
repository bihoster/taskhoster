import { useToast as useShow } from '../toast.ts'

export function useToast() {
  const show = useShow()
  return { showToast: (message: string, type?: 'success' | 'error') => show(message, type) }
}
