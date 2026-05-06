import OpenAI from 'openai'
import { env } from '../config/env'
import { CandidateProfile } from '../models/CandidateProfile'
import { Types } from 'mongoose'

let ai: OpenAI | null = null
function getAI() {
  if (!ai) ai = new OpenAI({ apiKey: env.OPENAI_API_KEY })
  return ai
}

const META_SYSTEM = `Extract candidate profile metadata from this resume. Return ONLY valid JSON:
{
  "location": "<city or state, India if unclear>",
  "yearsOfExperience": <number 0-40>,
  "education": "<highest degree + institution, concise, e.g. B.Tech CS, IIT Delhi>",
  "expectedSalaryLPA": <number in LPA if stated, otherwise null>
}
Rules:
- location: city/state only, no country suffix
- yearsOfExperience: total professional experience years, 0 for freshers
- education: most recent/highest qualification only
- expectedSalaryLPA: extract from resume if explicitly stated, else null`

async function extractMeta(resumeText: string) {
  try {
    const res = await getAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: META_SYSTEM },
        { role: 'user', content: resumeText.slice(0, 4000) },
      ],
      temperature: 0.1,
      max_tokens: 200,
      response_format: { type: 'json_object' },
    })
    const raw = JSON.parse(res.choices[0].message.content ?? '{}')
    return {
      location: typeof raw.location === 'string' ? raw.location : '',
      yearsOfExperience: Math.max(0, Number(raw.yearsOfExperience) || 0),
      education: typeof raw.education === 'string' ? raw.education : '',
      expectedSalaryLPA: raw.expectedSalaryLPA != null ? Number(raw.expectedSalaryLPA) : undefined,
    }
  } catch {
    return { location: '', yearsOfExperience: 0, education: '', expectedSalaryLPA: undefined }
  }
}

export async function syncCandidateProfile(opts: {
  userId: Types.ObjectId | string
  resumeId: Types.ObjectId | string
  resumeText: string
  name?: string
  atsScore: number
  presentKeywords: string[]
  healthScore?: number
  careerLevel?: string
  topRole?: string
}) {
  const meta = await extractMeta(opts.resumeText)

  await CandidateProfile.findOneAndUpdate(
    { userId: opts.userId },
    {
      resumeId: opts.resumeId,
      name: opts.name,
      atsScore: opts.atsScore,
      skills: opts.presentKeywords,
      healthScore: opts.healthScore,
      careerLevel: opts.careerLevel,
      topRole: opts.topRole,
      ...(meta.location && { location: meta.location }),
      yearsOfExperience: meta.yearsOfExperience,
      ...(meta.education && { education: meta.education }),
      ...(meta.expectedSalaryLPA != null && { expectedSalaryLPA: meta.expectedSalaryLPA }),
    },
    { upsert: true, new: true }
  )
}
