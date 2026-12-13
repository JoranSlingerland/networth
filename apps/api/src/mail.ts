import { createTransport, type Transporter } from 'nodemailer'
import { config } from './config'

let transport: Transporter | undefined

export const mailConfigured = () => Boolean(config.smtpUrl) || !config.production

export async function sendMail(to: string, subject: string, text: string) {
  if (config.smtpUrl) {
    transport ??= createTransport(config.smtpUrl)
    await transport.sendMail({ from: config.mailFrom, to, subject, text })
    return
  }
  if (config.production) {
    throw new Error('Email is not set up on this server (SMTP_URL)')
  }
  // Development only: there is no mail server, so show what would be sent.
  console.warn(`\n[mail to ${to}] ${subject}\n${text}\n`)
}
