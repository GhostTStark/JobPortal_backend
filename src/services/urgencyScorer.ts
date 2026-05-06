import OpenAI from 'openai'
import { env } from '../config/env'

let client: OpenAI | null = null

function getClient(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.OPENAI_API_KEY })
  return client
}

export interface UrgencyScore {
  urgencyLevel: 'critical' | 'high' | 'medium' | 'low'
  urgencyScore: number
  reasons: string[]
  recommendation: string
  daysToAct: number
  marketSignals: string[]
}

const SYSTEM = `You are a job market analyst specializing in the Indian tech and professional job market. Given a job role and location, assess the urgency of applying NOW vs waiting. Consider: hiring cycle timing, market demand, competition level, seasonal patterns.

Return ONLY valid JSON:
{
  "urgencyLevel": "<critical|high|medium|low>",
  "urgencyScore": <integer 1-100, higher = more urgent to apply now>,
  "reasons": [<3-4 specific reasons why urgency is this level>],
  "recommendation": "<one clear action recommendation>",
  "daysToAct": <recommended days within which to apply>,
  "marketSignals": [<2-3 real market signals supporting this urgency>]
}`

export async function scoreUrgency(role: string, location: string): Promise<UrgencyScore> {
  const res = await getClient().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Role: ${role}\nLocation: ${location}\nCurrent date context: Q2 2025` },
    ],
    temperature: 0.4,
    max_tokens: 600,
    response_format: { type: 'json_object' },
  })

  const raw = JSON.parse(res.choices[0].message.content ?? '{}')
  return {
    urgencyLevel: (['critical', 'high', 'medium', 'low'].includes(raw.urgencyLevel) ? raw.urgencyLevel : 'medium') as UrgencyScore['urgencyLevel'],
    urgencyScore: Math.max(1, Math.min(100, Number(raw.urgencyScore) || 50)),
    reasons: Array.isArray(raw.reasons) ? raw.reasons : [],
    recommendation: raw.recommendation ?? '',
    daysToAct: Math.max(1, Number(raw.daysToAct) || 7),
    marketSignals: Array.isArray(raw.marketSignals) ? raw.marketSignals : [],
  }
}
