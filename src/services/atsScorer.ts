import OpenAI from 'openai'
import { env } from '../config/env'
import { ATSAnalysis, RebuiltResume } from '../types'

let client: OpenAI | null = null

function getClient(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.OPENAI_API_KEY })
  return client
}

const SCORE_SYSTEM = `You are an expert ATS (Applicant Tracking System) resume analyser with 15+ years of experience in Indian and global recruitment. Analyse the provided resume text and return ONLY a valid JSON object — no markdown, no explanation, just raw JSON.

The JSON must match this exact structure:
{
  "score": <integer 0-100>,
  "section_scores": {
    "summary": <integer 0-100 or null if section missing>,
    "experience": <integer 0-100 or null if section missing>,
    "skills": <integer 0-100 or null if section missing>,
    "education": <integer 0-100 or null if section missing>
  },
  "missing_keywords": [<list of important missing keywords/skills>],
  "present_keywords": [<list of strong keywords already present>],
  "suggestions": [<list of specific, actionable improvement suggestions>],
  "strengths": [<list of strengths identified in the resume>],
  "overall_feedback": "<one paragraph overall feedback>"
}

Scoring: 80-100 excellent, 60-79 good, 40-59 average, 0-39 poor.`

const REBUILD_SYSTEM = `You are an elite ATS resume optimization specialist with 20 years of experience at top Indian tech companies and global MNCs. Your sole mission: rewrite a resume to achieve 95+ on ATS systems.

MANDATORY RULES FOR 95+ ATS SCORE:

KEYWORD INJECTION (CRITICAL):
- Include EVERY SINGLE missing keyword provided — ATS fails resumes that miss required terms
- Use exact keyword phrases (not synonyms) — ATS matches exact strings
- Include both abbreviated and expanded forms: "Machine Learning (ML)", "Continuous Integration / Continuous Deployment (CI/CD)"
- Weave keywords into bullets naturally — never list them in isolation

MANDATORY SECTION ORDER AND HEADERS (exact text, all caps):
1. PROFESSIONAL SUMMARY
2. TECHNICAL SKILLS
3. PROFESSIONAL EXPERIENCE
4. EDUCATION
5. CERTIFICATIONS (only if mentioned in original)

PROFESSIONAL SUMMARY (4-5 lines):
- Open: "[Exact Target Role] with [X]+ years of experience in [top 2-3 domains]"
- Middle lines: mention 4-5 specific technologies from the missing keyword list
- Close: quantified career highlight ("Delivered 3 production systems serving 500K+ users")

TECHNICAL SKILLS (ATS scans this section for keyword density):
Programming Languages: [every language mentioned or in keywords]
Frameworks & Libraries: [every framework from resume + keywords]
Databases: [all databases]
Cloud & DevOps: [all cloud tools + DevOps]
Tools & Platforms: [all tools]
Soft Skills: Leadership, Problem-Solving, Cross-functional Collaboration

PROFESSIONAL EXPERIENCE — HIGH-IMPACT BULLETS:
EVERY bullet MUST:
  1. Start with a strong past-tense action verb: Architected, Engineered, Spearheaded, Delivered, Reduced, Increased, Scaled, Optimized, Streamlined, Designed, Built, Led, Deployed, Automated, Integrated
  2. Include a SPECIFIC METRIC: "by 43%", "from 3.2s to 0.4s", "serving 2M+ users", "team of 8", "₹2.4Cr revenue", "saving 15 hours/week"
  3. Name 2-3 technologies: "using Python, FastAPI, and Redis"
  4. Current role: present tense; all prior roles: past tense
  5. Minimum 5 bullets per job role

EDUCATION:
- Degree | Institution | Year | CGPA/Percentage (if good)
- Include relevant coursework if it adds keywords

ATS-OPTIMAL FORMATTING:
- Section headers: ALL CAPS plain text
- Bullet symbol: •
- Company block: "Company Name | Job Title | City | Month YYYY – Month YYYY"
- NO tables, NO columns, NO text boxes, NO graphics
- NO special Unicode chars except • and |
- Dates: "Jan 2022 – Present" or "Jun 2019 – Dec 2021"

Return ONLY valid JSON (absolutely no markdown wrapper, no triple backticks):
{
  "rebuilt_text": "<COMPLETE rebuilt resume as plain text — minimum 600 words, all sections fully populated>",
  "sections": {
    "summary": "<4-5 line professional summary with role, years, domains, keywords>",
    "experience": "<complete experience section — every job with company block + 5+ quantified bullets>",
    "skills": "<grouped technical skills covering original + all missing keywords>",
    "education": "<education section>"
  },
  "improvements": [
    "<specific improvement made, e.g. Injected 12 missing keywords including React, Node.js, AWS>",
    "<specific improvement, e.g. Added quantified metrics to all 18 experience bullets>"
  ],
  "predicted_score": <integer 95-99>
}`

export async function scoreResume(text: string): Promise<ATSAnalysis> {
  const res = await getClient().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SCORE_SYSTEM },
      { role: 'user', content: `Analyse this resume:\n\n${text.slice(0, 12000)}` },
    ],
    temperature: 0.3,
    max_tokens: 2000,
    response_format: { type: 'json_object' },
  })

  const raw = JSON.parse(res.choices[0].message.content ?? '{}')
  return sanitiseScore(raw)
}

export async function rebuildResume(
  text: string,
  missingKeywords: string[]
): Promise<RebuiltResume & { new_score: number; original_score?: number; improvements: string[] }> {
  const keywords = missingKeywords.length > 0
    ? missingKeywords.join(', ')
    : 'none identified — focus on general ATS optimisation'

  const res = await getClient().chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: REBUILD_SYSTEM },
      {
        role: 'user',
        content: `ORIGINAL RESUME:\n${text.slice(0, 12000)}\n\nMISSING KEYWORDS (every single one must appear in the rebuilt resume):\n${keywords}`,
      },
    ],
    temperature: 0.25,
    max_tokens: 4000,
    response_format: { type: 'json_object' },
  })

  const raw = JSON.parse(res.choices[0].message.content ?? '{}')
  const rebuiltText: string = raw.rebuilt_text ?? ''

  // Re-score the rebuilt resume to verify quality and return accurate new score
  let newScore = raw.predicted_score ?? 95
  try {
    const newAnalysis = await scoreResume(rebuiltText)
    newScore = newAnalysis.score
  } catch {
    // If re-scoring fails, use AI's own prediction
  }

  return {
    rebuilt_text: rebuiltText,
    sections: {
      summary: raw.sections?.summary ?? null,
      experience: raw.sections?.experience ?? null,
      skills: raw.sections?.skills ?? null,
      education: raw.sections?.education ?? null,
    },
    improvements: Array.isArray(raw.improvements) ? raw.improvements as string[] : [],
    new_score: newScore,
  }
}

function sanitiseScore(data: Record<string, unknown>): ATSAnalysis {
  const ss = (data.section_scores as Record<string, unknown>) ?? {}
  return {
    score: Math.max(0, Math.min(100, Number(data.score) || 0)),
    section_scores: {
      summary: ss.summary != null ? Math.max(0, Math.min(100, Number(ss.summary))) : null,
      experience: ss.experience != null ? Math.max(0, Math.min(100, Number(ss.experience))) : null,
      skills: ss.skills != null ? Math.max(0, Math.min(100, Number(ss.skills))) : null,
      education: ss.education != null ? Math.max(0, Math.min(100, Number(ss.education))) : null,
    },
    missing_keywords: Array.isArray(data.missing_keywords) ? (data.missing_keywords as string[]) : [],
    present_keywords: Array.isArray(data.present_keywords) ? (data.present_keywords as string[]) : [],
    suggestions: Array.isArray(data.suggestions) ? (data.suggestions as string[]) : [],
    strengths: Array.isArray(data.strengths) ? (data.strengths as string[]) : [],
    overall_feedback: String(data.overall_feedback ?? ''),
  }
}
