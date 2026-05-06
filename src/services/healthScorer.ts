import OpenAI from 'openai'
import { env } from '../config/env'
import { HealthScore } from '../types'

let client: OpenAI | null = null

function getClient(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.OPENAI_API_KEY })
  return client
}

const SYSTEM = `You are a senior Indian career counsellor and resume expert. Evaluate the given resume on these dimensions and return ONLY valid JSON — no markdown, no explanation.

Return this exact structure:
{
  "overallScore": <integer 0-100>,
  "dimensions": {
    "completeness": <integer 0-100>,
    "impact": <integer 0-100>,
    "clarity": <integer 0-100>,
    "keywords": <integer 0-100>,
    "formatting": <integer 0-100>
  },
  "redFlags": [<critical issues that will get resume rejected>],
  "quickWins": [<easy fixes that will immediately improve score>],
  "careerLevel": "<fresher|junior|mid|senior|lead>",
  "topRole": "<most likely target job role>",
  "readinessScore": <integer 0-100, job market readiness>
}

Completeness: all required sections present (contact, summary, experience, skills, education).
Impact: quantified achievements, strong action verbs, results-oriented language.
Clarity: clear career narrative, no jargon, easy to scan.
Keywords: industry-relevant technical and soft skill keywords present.
Formatting: inferred from text structure — clear headings, consistent formatting.`

export async function scoreHealth(resumeText: string): Promise<HealthScore> {
  const res = await getClient().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Evaluate this resume:\n\n${resumeText.slice(0, 12000)}` },
    ],
    temperature: 0.3,
    max_tokens: 1500,
    response_format: { type: 'json_object' },
  })

  const raw = JSON.parse(res.choices[0].message.content ?? '{}')
  return {
    overallScore: Math.max(0, Math.min(100, Number(raw.overallScore) || 0)),
    dimensions: {
      completeness: Math.max(0, Math.min(100, Number(raw.dimensions?.completeness) || 0)),
      impact: Math.max(0, Math.min(100, Number(raw.dimensions?.impact) || 0)),
      clarity: Math.max(0, Math.min(100, Number(raw.dimensions?.clarity) || 0)),
      keywords: Math.max(0, Math.min(100, Number(raw.dimensions?.keywords) || 0)),
      formatting: Math.max(0, Math.min(100, Number(raw.dimensions?.formatting) || 0)),
    },
    redFlags: Array.isArray(raw.redFlags) ? raw.redFlags : [],
    quickWins: Array.isArray(raw.quickWins) ? raw.quickWins : [],
    careerLevel: raw.careerLevel ?? 'mid',
    topRole: raw.topRole ?? '',
    readinessScore: Math.max(0, Math.min(100, Number(raw.readinessScore) || 0)),
  }
}
