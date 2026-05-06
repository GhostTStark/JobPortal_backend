import OpenAI from 'openai'
import { env } from '../config/env'
import { InterviewQuiz, IInterviewQuiz } from '../models/InterviewQuiz'

let client: OpenAI | null = null
function getClient(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.OPENAI_API_KEY })
  return client
}

export const QUIZ_DOMAINS = [
  'DSA', 'System Design', 'React', 'Node.js', 'Python',
  'SQL', 'DevOps', 'Java', 'Machine Learning', 'HR & Behavioral',
]

function todayKey(): string {
  return new Date().toISOString().slice(0, 10)
}

const SYSTEM = `You are a senior Indian tech interviewer. Generate a challenging but fair interview quiz question. Return ONLY valid JSON — no markdown.

{
  "question": "<the interview question>",
  "options": ["<option A>", "<option B>", "<option C>", "<option D>"],
  "correctAnswer": <0-3, index of correct option>,
  "explanation": "<clear explanation of why the answer is correct, with example if applicable>",
  "difficulty": "<easy|medium|hard>"
}`

export async function getDailyQuiz(domain: string): Promise<IInterviewQuiz> {
  const dateKey = todayKey()
  const normDomain = domain.trim()

  const cached = await InterviewQuiz.findOne({ domain: normDomain, dateKey })
  if (cached) return cached

  const res = await getClient().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Domain: ${normDomain}\nGenerate a ${normDomain} interview question for a mid-level Indian tech role.` },
    ],
    temperature: 0.8,
    max_tokens: 800,
    response_format: { type: 'json_object' },
  })

  const raw = JSON.parse(res.choices[0].message.content ?? '{}')

  try {
    return await InterviewQuiz.create({
      domain: normDomain,
      difficulty: raw.difficulty ?? 'medium',
      question: raw.question ?? '',
      options: Array.isArray(raw.options) ? raw.options : [],
      correctAnswer: Number(raw.correctAnswer) ?? 0,
      explanation: raw.explanation ?? '',
      dateKey,
    })
  } catch {
    // Race condition — another request already inserted, return existing
    return InterviewQuiz.findOne({ domain: normDomain, dateKey }) as Promise<IInterviewQuiz>
  }
}
