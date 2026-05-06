import OpenAI from 'openai'
import { env } from '../config/env'
import { ScamCheckResult } from '../types'

let client: OpenAI | null = null
function getClient(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.OPENAI_API_KEY })
  return client
}

const URGENCY_PATTERNS = [
  /\burgent\b/i, /\bimmediate(ly)?\b/i, /\bjoin today\b/i,
  /\bguaranteed income\b/i, /\bno experience (needed|required)\b/i,
  /\beasy money\b/i, /\bmake money online\b/i,
  /\bwork from home\b.*\bearn(ing)?\b/i,
]

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com','yahoo.com','yahoo.in','hotmail.com',
  'outlook.com','rediffmail.com','ymail.com','protonmail.com',
])

const LARGE_COMPANIES = [
  'tata','infosys','wipro','hcl','tech mahindra','accenture',
  'ibm','amazon','google','microsoft','apple','meta','reliance',
  'deloitte','kpmg','pwc','capgemini',
]

const ROLE_SALARY_THRESHOLDS: Record<string, number> = {
  fresher: 60000, intern: 30000, 'data entry': 25000,
  packing: 20000, delivery: 25000, telecaller: 30000,
  receptionist: 35000, 'office boy': 20000, helper: 20000,
}

function parseMonthlyINR(salary: string): number | null {
  const s = salary.toLowerCase().replace(/,/g, '')
  const lpa = s.match(/(\d+(?:\.\d+)?)\s*lpa/)
  if (lpa) return Math.round(parseFloat(lpa[1]) * 100000 / 12)
  const pm = s.match(/(\d+(?:\.\d+)?)\s*(?:per month|\/month|pm\b)/)
  if (pm) return Math.round(parseFloat(pm[1]))
  const k = s.match(/(\d+(?:\.\d+)?)\s*k\b/)
  if (k) return Math.round(parseFloat(k[1]) * 1000)
  const plain = s.match(/(\d{4,7})/)
  if (plain) return parseInt(plain[1])
  return null
}

export function runRuleChecks(params: {
  job_title: string
  company_name: string
  salary_offered: string
  contact_email?: string
  job_url?: string
}): string[] {
  const flags: string[] = []
  const text = `${params.job_title} ${params.company_name} ${params.salary_offered}`.toLowerCase()

  if (URGENCY_PATTERNS.some(p => p.test(text))) {
    flags.push('Suspicious urgency or "easy money" language detected.')
  }

  if (params.contact_email) {
    const domain = params.contact_email.split('@').pop()?.toLowerCase() ?? ''
    if (FREE_EMAIL_DOMAINS.has(domain)) {
      const companyLower = params.company_name.toLowerCase()
      if (LARGE_COMPANIES.some(c => companyLower.includes(c))) {
        flags.push(`Reputable company using free email domain "${domain}" — strong scam signal.`)
      } else {
        flags.push(`Contact uses free email (${domain}). Legitimate employers use corporate email.`)
      }
    }
  }

  const monthly = parseMonthlyINR(params.salary_offered)
  if (monthly) {
    for (const [keyword, threshold] of Object.entries(ROLE_SALARY_THRESHOLDS)) {
      if (params.job_title.toLowerCase().includes(keyword) && monthly > threshold) {
        flags.push(`Salary ₹${monthly.toLocaleString()}/month is unusually high for a "${keyword}" role.`)
        break
      }
    }
  }

  if (!params.company_name.trim() || ['n/a','na','unknown','-'].includes(params.company_name.toLowerCase())) {
    flags.push('Company name is missing or suspiciously vague.')
  }

  if (params.job_url) {
    const shorteners = ['bit.ly','tinyurl.com','t.co','goo.gl','ow.ly','rb.gy']
    try {
      const domain = new URL(params.job_url).hostname.toLowerCase()
      if (shorteners.some(s => domain.includes(s))) {
        flags.push('Job URL uses a URL shortener — common in scam postings.')
      }
    } catch { /* invalid URL, ignore */ }
  }

  return flags
}

const SCAM_SYSTEM = `You are an expert at identifying fake and fraudulent job postings in India.
Return ONLY valid JSON:
{
  "risk_score": <integer 0-100>,
  "is_scam": <boolean>,
  "flags": [<up to 5 specific red-flag strings>],
  "advice": "<one practical sentence for the job seeker>"
}`

export async function checkScam(params: {
  job_title: string
  company_name: string
  salary_offered: string
  contact_email?: string
  job_url?: string
}): Promise<ScamCheckResult> {
  const ruleFlags = runRuleChecks(params)

  const userMsg = [
    `Job Title: ${params.job_title}`,
    `Company: ${params.company_name}`,
    `Salary: ${params.salary_offered}`,
    `Contact Email: ${params.contact_email ?? 'Not provided'}`,
    `Job URL: ${params.job_url ?? 'Not provided'}`,
    `Rule-based flags: ${ruleFlags.length ? ruleFlags.join('; ') : 'None'}`,
  ].join('\n')

  try {
    const res = await getClient().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: SCAM_SYSTEM },
        { role: 'user', content: userMsg },
      ],
      temperature: 0.2,
      max_tokens: 500,
      response_format: { type: 'json_object' },
    })

    const raw = JSON.parse(res.choices[0].message.content ?? '{}')
    const gptFlags: string[] = Array.isArray(raw.flags) ? raw.flags : []
    const combined = [...new Set([...ruleFlags, ...gptFlags])]
    const risk = Math.max(0, Math.min(100, Number(raw.risk_score) || 0))

    return {
      risk_score: risk,
      is_scam: Boolean(raw.is_scam ?? risk > 60),
      flags: combined,
      advice: String(raw.advice ?? 'Verify the company independently before applying.'),
    }
  } catch {
    const risk = Math.min(ruleFlags.length * 20, 100)
    return {
      risk_score: risk,
      is_scam: risk > 60,
      flags: ruleFlags,
      advice: 'AI analysis unavailable. Verify the company independently.',
    }
  }
}

export async function quickScamCheck(rawInput: string): Promise<ScamCheckResult> {
  try {
    const res = await getClient().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: SCAM_SYSTEM },
        { role: 'user', content: `Job details: ${rawInput.slice(0, 500)}` },
      ],
      temperature: 0.2,
      max_tokens: 300,
      response_format: { type: 'json_object' },
    })
    const raw = JSON.parse(res.choices[0].message.content ?? '{}')
    const risk = Math.max(0, Math.min(100, Number(raw.risk_score) || 0))
    return {
      risk_score: risk,
      is_scam: Boolean(raw.is_scam ?? risk > 60),
      flags: Array.isArray(raw.flags) ? raw.flags : [],
      advice: String(raw.advice ?? 'Verify the company independently.'),
    }
  } catch {
    return { risk_score: 50, is_scam: false, flags: [], advice: 'Analysis unavailable. Proceed with caution.' }
  }
}
