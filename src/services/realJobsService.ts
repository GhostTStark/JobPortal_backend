import axios from 'axios'
import OpenAI from 'openai'
import { env } from '../config/env'
import { ATSAnalysis, JobMatchResult } from '../types'

let ai: OpenAI | null = null
function getAI() {
  if (!ai) ai = new OpenAI({ apiKey: env.OPENAI_API_KEY })
  return ai
}

// ── Adzuna India API ──────────────────────────────────────────────────────────

interface AdzunaJob {
  id: string
  title: string
  company: { display_name: string }
  location: { display_name: string }
  salary_min?: number
  salary_max?: number
  description: string
  redirect_url: string
  created: string
  category?: { label: string }
}

async function fetchAdzunaJobs(query: string, location: string): Promise<AdzunaJob[]> {
  if (!env.ADZUNA_APP_ID || !env.ADZUNA_APP_KEY) return []
  try {
    const res = await axios.get('https://api.adzuna.com/v1/api/jobs/in/search/1', {
      params: {
        app_id: env.ADZUNA_APP_ID,
        app_key: env.ADZUNA_APP_KEY,
        what: query,
        where: location || 'India',
        results_per_page: 12,
        sort_by: 'date',
        'content-type': 'application/json',
      },
      timeout: 8000,
    })
    return (res.data?.results ?? []) as AdzunaJob[]
  } catch {
    return []
  }
}

// ── Step 1: AI extracts search queries from resume ────────────────────────────

const EXTRACT_SYSTEM = `You are a recruiter. Extract the best job search queries for this candidate.
Return ONLY valid JSON:
{
  "queries": ["<role title 1>", "<role title 2>", "<role title 3>"],
  "location": "<city from resume OR India>",
  "experience": "<fresher|junior|mid|senior>"
}
Rules:
- queries must be generic role titles, NOT company names (e.g. "React Developer", "Data Analyst", "DevOps Engineer")
- 3 queries maximum
- location: extract from resume address/education; default "India"
- experience: infer from years of experience or education level`

async function extractSearchParams(resumeText: string, analysis: ATSAnalysis) {
  const res = await getAI().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: EXTRACT_SYSTEM },
      { role: 'user', content: `Skills: ${analysis.present_keywords.slice(0, 15).join(', ')}\n\nResume:\n${resumeText.slice(0, 3000)}` },
    ],
    temperature: 0.2,
    max_tokens: 200,
    response_format: { type: 'json_object' },
  })
  const raw = JSON.parse(res.choices[0].message.content ?? '{}')
  return {
    queries: Array.isArray(raw.queries) ? raw.queries.slice(0, 3).map(String) : ['Software Engineer'],
    location: typeof raw.location === 'string' ? raw.location : 'India',
    experience: typeof raw.experience === 'string' ? raw.experience : 'mid',
  }
}

// ── Step 2: Batch AI scoring of real jobs ─────────────────────────────────────

const SCORE_SYSTEM = `You are a recruiter scoring job matches. Given a resume summary and multiple job listings, score each job.
Return ONLY valid JSON:
{
  "scores": [
    {
      "id": "<job id>",
      "matchScore": <integer 40-99>,
      "matchedSkills": ["<skill>"],
      "missingSkills": ["<skill>"],
      "whyMatch": "<1-2 sentences, specific to this job and this candidate>"
    }
  ]
}
Rules:
- matchScore must be honest — only 85+ if genuinely strong match
- matchedSkills: skills from candidate that this job actually needs
- missingSkills: skills the job needs but candidate lacks
- whyMatch: reference the candidate's real experience and the job's real requirements`

async function scoreBatch(
  resumeText: string,
  analysis: ATSAnalysis,
  jobs: AdzunaJob[]
): Promise<Map<string, { matchScore: number; matchedSkills: string[]; missingSkills: string[]; whyMatch: string }>> {
  const jobSummaries = jobs.map(j => ({
    id: j.id,
    title: j.title,
    company: j.company.display_name,
    description: j.description.slice(0, 300),
  }))

  const res = await getAI().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SCORE_SYSTEM },
      {
        role: 'user',
        content: `Candidate skills: ${analysis.present_keywords.slice(0, 20).join(', ')}
ATS Score: ${analysis.score}/100

Resume excerpt:
${resumeText.slice(0, 2000)}

Jobs to score:
${JSON.stringify(jobSummaries, null, 2)}`,
      },
    ],
    temperature: 0.3,
    max_tokens: 2500,
    response_format: { type: 'json_object' },
  })

  const raw = JSON.parse(res.choices[0].message.content ?? '{}')
  const map = new Map<string, { matchScore: number; matchedSkills: string[]; missingSkills: string[]; whyMatch: string }>()
  if (Array.isArray(raw.scores)) {
    for (const s of raw.scores) {
      map.set(String(s.id), {
        matchScore: Math.max(40, Math.min(99, Number(s.matchScore) || 60)),
        matchedSkills: Array.isArray(s.matchedSkills) ? s.matchedSkills.map(String) : [],
        missingSkills: Array.isArray(s.missingSkills) ? s.missingSkills.map(String) : [],
        whyMatch: String(s.whyMatch ?? ''),
      })
    }
  }
  return map
}

// ── Public entry point ────────────────────────────────────────────────────────

export async function matchRealJobs(resumeText: string, analysis: ATSAnalysis): Promise<JobMatchResult[]> {
  // Step 1: extract what to search for
  const { queries, location } = await extractSearchParams(resumeText, analysis)

  // Step 2: fetch real jobs from Adzuna for all queries in parallel
  const fetchResults = await Promise.all(queries.map((q: string) => fetchAdzunaJobs(q, location)))
  const allJobs = fetchResults.flat()

  // Deduplicate by id
  const seen = new Set<string>()
  const uniqueJobs = allJobs.filter(j => {
    if (seen.has(j.id)) return false
    seen.add(j.id); return true
  })

  if (uniqueJobs.length === 0) {
    throw new Error('No jobs found from Adzuna. Please check ADZUNA_APP_ID and ADZUNA_APP_KEY in your .env file.')
  }

  // Step 3: AI batch scoring
  const scoreMap = await scoreBatch(resumeText, analysis, uniqueJobs.slice(0, 20))

  // Step 4: assemble results
  const results: JobMatchResult[] = uniqueJobs.slice(0, 20).map(j => {
    const score = scoreMap.get(j.id)
    const annualMin = j.salary_min ?? 0
    const annualMax = j.salary_max ?? 0
    return {
      title: j.title,
      company: j.company.display_name,
      location: j.location.display_name,
      jobType: 'full-time',
      salaryMin: annualMin > 0 ? Math.round(annualMin / 12) : undefined,   // annual → monthly INR
      salaryMax: annualMax > 0 ? Math.round(annualMax / 12) : undefined,
      matchScore: score?.matchScore ?? 60,
      matchedSkills: score?.matchedSkills ?? [],
      missingSkills: score?.missingSkills ?? [],
      whyMatch: score?.whyMatch ?? '',
      applyUrl: j.redirect_url,
      postedAt: j.created,
    }
  })

  return results
    .filter(r => r.matchScore >= 45)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 12)
}
