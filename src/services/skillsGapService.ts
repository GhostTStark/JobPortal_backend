import OpenAI from 'openai'
import { env } from '../config/env'

let client: OpenAI | null = null
function getClient(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.OPENAI_API_KEY })
  return client
}

export interface SkillsGapResult {
  targetRole: string
  gapScore: number
  readinessPercent: number
  matchedSkills: string[]
  missingSkills: {
    skill: string
    importance: 'critical' | 'important' | 'nice-to-have'
    learnIn: string
    resources: { name: string; url: string; type: string }[]
  }[]
  strengths: string[]
  roadmap: { week: number; goal: string; skills: string[] }[]
  estimatedWeeksToReady: number
}

const SYSTEM = `You are a senior Indian tech hiring manager and skills coach. Analyse the resume vs the target role and identify the skills gap with a learning roadmap. Return ONLY valid JSON — no markdown.

{
  "targetRole": "<role>",
  "gapScore": <integer 0-100, 100 = perfect match>,
  "readinessPercent": <integer 0-100>,
  "matchedSkills": [<skills candidate has that match the role>],
  "missingSkills": [
    {
      "skill": "<skill name>",
      "importance": "<critical|important|nice-to-have>",
      "learnIn": "<e.g. '2 weeks', '1 month'>",
      "resources": [
        { "name": "<resource name>", "url": "<real URL>", "type": "<course|book|docs|youtube>" }
      ]
    }
  ],
  "strengths": [<2-3 strong points that make candidate competitive>],
  "roadmap": [
    { "week": <week number>, "goal": "<what to achieve>", "skills": [<skills to focus on>] }
  ],
  "estimatedWeeksToReady": <integer>
}

Use real learning resources: Coursera, Udemy, freeCodeCamp, YouTube, official docs, NPTEL.`

export async function analyseSkillsGap(resumeText: string, targetRole: string): Promise<SkillsGapResult> {
  const res = await getClient().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `Target Role: ${targetRole}\n\nResume:\n${resumeText.slice(0, 10000)}`,
      },
    ],
    temperature: 0.3,
    max_tokens: 2500,
    response_format: { type: 'json_object' },
  })

  const raw = JSON.parse(res.choices[0].message.content ?? '{}')
  return {
    targetRole: raw.targetRole ?? targetRole,
    gapScore: Math.max(0, Math.min(100, Number(raw.gapScore) || 0)),
    readinessPercent: Math.max(0, Math.min(100, Number(raw.readinessPercent) || 0)),
    matchedSkills: Array.isArray(raw.matchedSkills) ? raw.matchedSkills : [],
    missingSkills: Array.isArray(raw.missingSkills) ? raw.missingSkills : [],
    strengths: Array.isArray(raw.strengths) ? raw.strengths : [],
    roadmap: Array.isArray(raw.roadmap) ? raw.roadmap : [],
    estimatedWeeksToReady: Math.max(0, Number(raw.estimatedWeeksToReady) || 4),
  }
}
