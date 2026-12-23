import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import Toasts from './components/Toasts.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Toasts><App /></Toasts>
  </StrictMode>,
)
