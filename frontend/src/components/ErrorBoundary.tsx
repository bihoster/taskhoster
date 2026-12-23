import { Component, type ReactNode } from 'react'
import type { Appearance } from '../branding.ts'
import { screenTexts } from '../screens.ts'
import ScreenView from './ScreenView.tsx'

type Props = { brand: Appearance; children: ReactNode }

export default class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    const { brand } = this.props
    return <ScreenView logo={brand.logo_url} code="Ops" texts={screenTexts('error', brand)} onAction={() => { window.location.href = '/' }} />
  }
}
