import type { CSSProperties } from 'react'
import type { ScreenTexts } from '../screens.ts'

type Props = {
  logo: string | null
  code: string
  texts: ScreenTexts
  onAction?: () => void
  // Previa dentro da Administracao: o titulo nao vira h1
  preview?: boolean
  style?: CSSProperties
}

/** O desenho das telas de aviso, usado pelas telas de verdade e pelas previas, para ficarem sempre iguais. */
export default function ScreenView({ logo, code, texts, onAction, preview = false, style }: Props) {
  const Title = preview ? 'div' : 'h1'
  return (
    <div className="error-page" style={style}>
      <img src={logo ?? '/icon.svg'} alt="" className="error-page-logo" />
      <div className="error-page-code">{code}</div>
      <Title className="error-page-title">{texts.title}</Title>
      <p className="error-page-desc">{texts.message}</p>
      <button type="button" className="btn btn-primary" onClick={onAction} tabIndex={preview ? -1 : undefined}>{texts.button}</button>
    </div>
  )
}
