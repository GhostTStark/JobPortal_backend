import { quickScamCheck } from './scamDetector'
import { getSalaryIntelligence } from './salaryService'
import { scoreUrgency } from './urgencyScorer'
import { getDailyQuiz, QUIZ_DOMAINS } from './quizService'

const WELCOME = `👋 Welcome to *RozgarAI*!

I help Indian job seekers with:
✅ ATS Resume Score
🛡️ Fake Job Scam Check
💰 Salary Intelligence
⚡ Job Urgency Check
🧠 Daily Interview Quiz

Commands:
• *score* — How to check your resume
• *scam <job details>* — Check a job for scams
• *salary <role> in <city>* — Get salary data
• *urgency <role> in <city>* — Should you apply now?
• *quiz <domain>* — Daily interview question
• *help* — Show this menu

Visit rozgarai.com to upload your resume! 🚀`

const SCORE_INSTRUCTIONS = `📄 *How to check your ATS Score:*

1. Go to *rozgarai.com/resume*
2. Upload your PDF or DOCX resume
3. Get your score in under 2 minutes
4. See exactly which keywords you're missing

It's free! Sign up to unlock the full report. 💪`

const HELP = `*RozgarAI Bot Commands:*

• *hi / hello* — Welcome message
• *score* — How to check your ATS score
• *scam <details>* — Check if a job is fake
  _Example: scam Data Entry at ABC Corp salary 80000/month_
• *salary <role> in <city>* — Salary data
  _Example: salary Software Engineer in Bangalore_
• *urgency <role> in <city>* — Is now a good time to apply?
  _Example: urgency Data Scientist in Mumbai_
• *quiz <domain>* — Today's interview question
  _Domains: DSA, System Design, React, Python, SQL, DevOps, ML, HR_
• *help* — Show this menu

🌐 rozgarai.com`

const FALLBACK = `🤔 I didn't understand that.

Type *help* to see what I can do!
Or visit *rozgarai.com* to check your resume. 🚀`

export async function handleMessage(from: string, body: string): Promise<string> {
  const text = body.trim().toLowerCase()

  if (['hi', 'hello', 'start', 'hey'].includes(text)) return WELCOME
  if (text === 'score') return SCORE_INSTRUCTIONS
  if (text === 'help') return HELP
  if (text.startsWith('scam ')) return handleScam(body.slice(5).trim())
  if (text.startsWith('salary ')) return handleSalary(body.slice(7).trim())
  if (text.startsWith('urgency ')) return handleUrgency(body.slice(8).trim())
  if (text.startsWith('quiz ')) return handleQuiz(body.slice(5).trim())
  if (text === 'quiz') return `Send: *quiz <domain>*\nDomains: ${QUIZ_DOMAINS.join(', ')}`

  return FALLBACK
}

async function handleScam(details: string): Promise<string> {
  if (!details) {
    return 'Please provide job details after *scam*.\nExample: *scam Data Entry at XYZ Corp salary 80000/month*'
  }

  const result = await quickScamCheck(details)

  if (result.is_scam) {
    const flagLines = result.flags.slice(0, 3).map(f => `  ⚠️ ${f}`).join('\n')
    return `🚨 *HIGH SCAM RISK* (Score: ${result.risk_score}/100)\n\nRed flags:\n${flagLines}\n\n💡 ${result.advice}\n\nNever pay upfront fees or share Aadhaar/bank details!`
  }

  if (result.risk_score > 40) {
    return `⚠️ *Suspicious Job* (Risk: ${result.risk_score}/100)\n\n💡 ${result.advice}\n\nVerify the company independently before applying.`
  }

  return `✅ *Looks Legitimate* (Risk: ${result.risk_score}/100)\n\n💡 ${result.advice}\n\nStill — never pay upfront fees!`
}

async function handleSalary(query: string): Promise<string> {
  if (!query) {
    return 'Usage: *salary <role> in <city>*\nExample: *salary Software Engineer in Bangalore*'
  }

  const inIdx = query.toLowerCase().lastIndexOf(' in ')
  const role = inIdx !== -1 ? query.slice(0, inIdx).trim() : query.trim()
  const location = inIdx !== -1 ? query.slice(inIdx + 4).trim() : 'Bangalore'

  try {
    const data = await getSalaryIntelligence(role, location, 3)
    const fmt = (n: number) => `₹${(n / 100000).toFixed(1)}L`
    return `💰 *${data.role}* in ${data.location}\n\n📊 Annual CTC Range:\n  • 25th: ${fmt(data.salaryP25)}\n  • Median: ${fmt(data.salaryMedian)}\n  • 75th: ${fmt(data.salaryP75)}\n\n📈 Market: ${data.demandLevel} demand, ${data.trend}\n\n🏢 Top Payers: ${data.topPayingCompanies.slice(0, 3).join(', ')}\n\n💡 ${data.insight}\n\n🌐 rozgarai.com/salary for full report`
  } catch {
    return '❌ Could not fetch salary data. Try again in a moment.'
  }
}

async function handleQuiz(domain: string): Promise<string> {
  const match = QUIZ_DOMAINS.find(d => d.toLowerCase() === domain.toLowerCase())
  if (!match) {
    return `❓ Unknown domain. Try:\n${QUIZ_DOMAINS.map(d => `• ${d}`).join('\n')}`
  }
  try {
    const quiz = await getDailyQuiz(match)
    const opts = quiz.options.map((o, i) => `${String.fromCharCode(65 + i)}) ${o}`).join('\n')
    return `🧠 *Daily ${quiz.domain} Quiz* (${quiz.difficulty})\n\n${quiz.question}\n\n${opts}\n\n_Reply with the correct letter. Visit rozgarai.com/quiz to see the answer!_`
  } catch {
    return '❌ Could not fetch quiz. Try again in a moment.'
  }
}

async function handleUrgency(query: string): Promise<string> {
  if (!query) {
    return 'Usage: *urgency <role> in <city>*\nExample: *urgency Data Scientist in Mumbai*'
  }

  const inIdx = query.toLowerCase().lastIndexOf(' in ')
  const role = inIdx !== -1 ? query.slice(0, inIdx).trim() : query.trim()
  const location = inIdx !== -1 ? query.slice(inIdx + 4).trim() : 'Bangalore'

  try {
    const data = await scoreUrgency(role, location)
    const emoji = { critical: '🔴', high: '🟠', medium: '🟡', low: '🟢' }[data.urgencyLevel]
    return `${emoji} *Apply urgency for ${role}*\n\nLevel: *${data.urgencyLevel.toUpperCase()}* (${data.urgencyScore}/100)\n\n📋 Why:\n${data.reasons.slice(0, 3).map(r => `  • ${r}`).join('\n')}\n\n⏰ Act within: ${data.daysToAct} days\n\n💡 ${data.recommendation}\n\n🌐 rozgarai.com/jobs for AI job matches`
  } catch {
    return '❌ Could not fetch urgency data. Try again in a moment.'
  }
}
