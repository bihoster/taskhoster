export type Security = 'starttls' | 'ssl' | 'none'

export type EmailSettings = {
  host: string | null; port: number; security: Security; username: string | null; password_configured: boolean
  from_email: string | null; from_name: string | null; allowed_domains: string | null; configured: boolean; logo_url: string | null
  portal?: string | null // sob o BIHoster, quem envia e o portal
}

export type EmailTemplate = {
  key: string; label: string; description: string; variables: { name: string; label: string }[]
  has_button: boolean; customized: boolean
  default_subject: string; default_body: string; default_button: string | null
  subject: string | null; body: string | null; button: string | null
}
