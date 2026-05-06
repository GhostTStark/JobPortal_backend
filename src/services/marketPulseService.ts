import OpenAI from 'openai'
import { env } from '../config/env'

let client: OpenAI | null = null
function getClient(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.OPENAI_API_KEY })
  return client
}

export interface MarketPulse {
  generatedAt: string
  hotRoles: { role: string; demandChange: number; avgSalary: number }[]
  trendingSkills: { skill: string; growth: number; category: string }[]
  hotCities: { city: string; openings: string; avgHike: number }[]
  layoffAlert: { company: string; count: string; sector: string }[]
  hiringAlert: { company: string; openings: string; roles: string[] }[]
  marketSentiment: 'bullish' | 'neutral' | 'bearish'
  sentimentReason: string
  weeklyInsight: string
}

const cache: { data: MarketPulse | null; ts: number } = { data: null, ts: 0 }
const TTL = 24 * 60 * 60 * 1000

const SYSTEM = `You are an Indian job market analyst. Generate a realistic market pulse report for Indian tech and professional job market as of Q2 2025. Return ONLY valid JSON — no markdown.

{
  "hotRoles": [
    { "role": "<role name>", "demandChange": <% change integer>, "avgSalary": <annual INR> }
  ],
  "trendingSkills": [
    { "skill": "<skill>", "growth": <% growth integer>, "category": "<AI/Cloud/Web/Data/DevOps>" }
  ],
  "hotCities": [
    { "city": "<city>", "openings": "<e.g. '12,000+'>" , "avgHike": <% hike integer> }
  ],
  "layoffAlert": [
    { "company": "<company>", "count": "<number or range>", "sector": "<sector>" }
  ],
  "hiringAlert": [
    { "company": "<company>", "openings": "<count>", "roles": ["<role1>", "<role2>"] }
  ],
  "marketSentiment": "<bullish|neutral|bearish>",
  "sentimentReason": "<one sentence>",
  "weeklyInsight": "<2-3 sentence key insight for Indian job seekers this week>"
}

Include 5 hotRoles, 6 trendingSkills, 4 hotCities, 2 layoffAlerts, 3 hiringAlerts. Use real Indian companies and realistic data.`

export async function getMarketPulse(): Promise<MarketPulse> {
  if (cache.data && Date.now() - cache.ts < TTL) return cache.data

  const res = await getClient().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: 'Generate the Indian job market pulse report for this week.' },
    ],
    temperature: 0.5,
    max_tokens: 1500,
    response_format: { type: 'json_object' },
  })

  const raw = JSON.parse(res.choices[0].message.content ?? '{}')
  const data: MarketPulse = {
    generatedAt: new Date().toISOString(),
    hotRoles: Array.isArray(raw.hotRoles) ? raw.hotRoles : [],
    trendingSkills: Array.isArray(raw.trendingSkills) ? raw.trendingSkills : [],
    hotCities: Array.isArray(raw.hotCities) ? raw.hotCities : [],
    layoffAlert: Array.isArray(raw.layoffAlert) ? raw.layoffAlert : [],
    hiringAlert: Array.isArray(raw.hiringAlert) ? raw.hiringAlert : [],
    marketSentiment: raw.marketSentiment ?? 'neutral',
    sentimentReason: raw.sentimentReason ?? '',
    weeklyInsight: raw.weeklyInsight ?? '',
  }

  cache.data = data
  cache.ts = Date.now()
  return data
}
