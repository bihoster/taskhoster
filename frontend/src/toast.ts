import { createContext, useContext } from 'react'

export type ShowToast = (message: string, type?: 'success' | 'error') => void
export const ToastContext = createContext<ShowToast>(() => undefined)
export const useToast = () => useContext(ToastContext)
