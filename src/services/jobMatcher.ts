import OpenAI from 'openai'
import { env } from '../config/env'
import { ATSAnalysis, JobMatchResult } from '../types'

let client: OpenAI | null = null

function getClient(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.OPENAI_API_KEY })
  return client
}

function buildApplyUrls(title: string, company: string) {
  const q = encodeURIComponent(`${title} ${company}`)
  const titleSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
  const companySlug = company.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
  return {
    linkedin: `https://www.linkedin.com/jobs/search/?keywords=${q}&location=India&f_TPR=r604800`,
    naukri: `https://www.naukri.com/${titleSlug}-jobs-in-${companySlug}?src=jobsearchDesk`,
    indeed: `https://in.indeed.com/jobs?q=${encodeURIComponent(title)}&l=India&fromage=14`,
  }
}

const SYSTEM = `You are a senior Indian tech recruiter with deep knowledge of the Indian job market (2024-25). Analyse the candidate's resume and return 10 highly targeted, realistic job matches.

Critical rules:
- Match MUST align with the candidate's actual skills and experience level
- Use REAL Indian companies only
- Salary MUST be realistic for India (monthly CTC in INR) — junior: 40K-80K/mo, mid: 80K-200K/mo, senior: 200K-500K/mo
- matchScore must be honest (only give 90+ if genuinely strong match)
- missingSkills should be specific and actionable
- whyMatch should be concrete — mention specific skills/experience that match

Return ONLY valid JSON — no markdown, no code blocks:
{
  "matches": [
    {
      "title": "<exact job title>",
      "company": "<real company name>",
      "location": "<city or Remote, India>",
      "jobType": "full-time",
      "salaryMin": <monthly INR integer>,
      "salaryMax": <monthly INR integer>,
      "matchScore": <integer 55-99>,
      "matchedSkills": ["<skill1>", "<skill2>"],
      "missingSkills": ["<skill1>", "<skill2>"],
      "whyMatch": "<2 specific sentences about why this role fits this candidate's background>"
    }
  ]
}

Real Indian companies to use (pick what fits the candidate's domain):
TCS, Infosys, Wipro, HCL, Tech Mahindra, Zomato, Swiggy, Flipkart, Amazon India, Google India, Microsoft India, Razorpay, CRED, PhonePe, Paytm, Meesho, Nykaa, Freshworks, Zoho, Groww, Zepto, Juspay, BrowserStack, Postman, Hasura, Setu, Fi Money, Slice, Smallcase, Niyo, Lenskart, Navi, upGrad, Unacademy, Byju's, Urban Company, Ola, Rapido, Porter, Delhivery, Shiprocket, MakeMyTrip, Cleartax, Perfios, Zaggle, Khatabook`

export async function matchJobs(resumeText: string, analysis: ATSAnalysis): Promise<JobMatchResult[]> {
  const context = `Candidate skills: ${analysis.present_keywords.slice(0, 20).join(', ')}
Skills to develop: ${analysis.missing_keywords.slice(0, 10).join(', ')}
ATS Score: ${analysis.score}/100
Experience level hint: ${analysis.score >= 75 ? 'mid-senior' : analysis.score >= 50 ? 'junior-mid' : 'entry-junior'}`

  const res = await getClient().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `Resume text:\n${resumeText.slice(0, 8000)}\n\nSkill context:\n${context}`,
      },
    ],
    temperature: 0.4,
    max_tokens: 3500,
    response_format: { type: 'json_object' },
  })

  const raw = JSON.parse(res.choices[0].message.content ?? '{}')
  const matches = Array.isArray(raw.matches) ? raw.matches : []

  return matches
    .map((m: Record<string, unknown>) => {
      const title = String(m.title ?? '')
      const company = String(m.company ?? '')
      const urls = buildApplyUrls(title, company)
      return {
        title,
        company,
        location: String(m.location ?? ''),
        jobType: String(m.jobType ?? 'full-time'),
        salaryMin: m.salaryMin ? Number(m.salaryMin) : undefined,
        salaryMax: m.salaryMax ? Number(m.salaryMax) : undefined,
        matchScore: Math.max(0, Math.min(100, Number(m.matchScore) || 0)),
        matchedSkills: Array.isArray(m.matchedSkills) ? m.matchedSkills.map(String) : [],
        missingSkills: Array.isArray(m.missingSkills) ? m.missingSkills.map(String) : [],
        whyMatch: String(m.whyMatch ?? ''),
        applyUrls: urls,
      }
    })
    .sort((a: JobMatchResult, b: JobMatchResult) => b.matchScore - a.matchScore)
}
