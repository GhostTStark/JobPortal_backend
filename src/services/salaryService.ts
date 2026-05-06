import OpenAI from 'openai'
import { env } from '../config/env'
import { SalaryIntelligence } from '../types'
import { SalaryCache } from '../models/SalaryCache'

let client: OpenAI | null = null

function getClient(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.OPENAI_API_KEY })
  return client
}

function makeCacheKey(role: string, location: string, experience: number): string {
  return `${role.toLowerCase().trim()}|${location.toLowerCase().trim()}|${experience}`
}

const SYSTEM = `You are an Indian compensation and benefits expert with data from Glassdoor India, AmbitionBox, and LinkedIn Salary Insights. Provide realistic salary intelligence for the Indian job market. Return ONLY valid JSON — no markdown.

Return this exact structure:
{
  "role": "<role>",
  "location": "<location>",
  "experience": <years>,
  "salaryP25": <annual CTC in INR>,
  "salaryMedian": <annual CTC in INR>,
  "salaryP75": <annual CTC in INR>,
  "topPayingCompanies": [<top 5 companies paying highest for this role in India>],
  "skillPremiums": [
    { "skill": "<skill name>", "premium": <percentage salary boost as integer> }
  ],
  "demandLevel": "<high|medium|low>",
  "trend": "<growing|stable|declining>",
  "insight": "<2-3 sentence market insight for this role in India>",
  "currency": "INR"
}

Use realistic Indian market data. Annual CTC in INR. Include 5-7 skill premiums.`

export async function getSalaryIntelligence(
  role: string,
  location: string,
  experience: number
): Promise<SalaryIntelligence> {
  const cacheKey = makeCacheKey(role, location, experience)

  const cached = await SalaryCache.findOne({ cacheKey })
  if (cached) return cached.data as SalaryIntelligence

  const res = await getClient().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Role: ${role}\nLocation: ${location}\nExperience: ${experience} years` },
    ],
    temperature: 0.3,
    max_tokens: 1000,
    response_format: { type: 'json_object' },
  })

  const raw = JSON.parse(res.choices[0].message.content ?? '{}')
  const data: SalaryIntelligence = {
    role: raw.role ?? role,
    location: raw.location ?? location,
    experience: Number(raw.experience ?? experience),
    salaryP25: Number(raw.salaryP25 || 0),
    salaryMedian: Number(raw.salaryMedian || 0),
    salaryP75: Number(raw.salaryP75 || 0),
    topPayingCompanies: Array.isArray(raw.topPayingCompanies) ? raw.topPayingCompanies : [],
    skillPremiums: Array.isArray(raw.skillPremiums) ? raw.skillPremiums : [],
    demandLevel: raw.demandLevel ?? 'medium',
    trend: raw.trend ?? 'stable',
    insight: raw.insight ?? '',
    currency: 'INR',
  }

  await SalaryCache.findOneAndUpdate(
    { cacheKey },
    { cacheKey, data },
    { upsert: true, returnDocument: 'after' }
  )

  return data
}
