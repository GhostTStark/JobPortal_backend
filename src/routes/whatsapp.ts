import { Router, Request, Response } from 'express'
import crypto from 'crypto'
import { env } from '../config/env'
import { handleMessage } from '../services/whatsappHandler'

const router = Router()

function verifyTwilioSignature(
  requestUrl: string,
  params: Record<string, string>,
  signature: string
): boolean {
  if (!env.TWILIO_AUTH_TOKEN) return true

  const sorted = Object.keys(params)
    .sort()
    .reduce((acc, k) => acc + k + params[k], requestUrl)

  const expected = crypto
    .createHmac('sha1', env.TWILIO_AUTH_TOKEN)
    .update(sorted)
    .digest('base64')

  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
}

// POST /api/whatsapp/webhook
router.post('/webhook', async (req: Request, res: Response) => {
  const signature = (req.headers['x-twilio-signature'] as string) ?? ''
  const params = req.body as Record<string, string>

  if (env.TWILIO_AUTH_TOKEN) {
    const requestUrl = `${req.protocol}://${req.get('host')}${req.originalUrl}`
    if (!verifyTwilioSignature(requestUrl, params, signature)) {
      res.status(403).send('Forbidden')
      return
    }
  }

  const from: string = params.From ?? ''
  const body: string = params.Body ?? ''

  const reply = await handleMessage(from, body)

  res.type('text/xml').send(`<?xml version="1.0" encoding="UTF-8"?><Response><Message>${reply}</Message></Response>`)
})

export default router
