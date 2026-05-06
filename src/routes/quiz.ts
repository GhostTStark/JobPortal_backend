import { Router, Request, Response } from 'express'
import { z } from 'zod'
import { getDailyQuiz, QUIZ_DOMAINS } from '../services/quizService'

const router = Router()

const QuerySchema = z.object({
  domain: z.string().min(1),
})

// GET /api/quiz/domains
router.get('/domains', (_req: Request, res: Response) => {
  res.json({ domains: QUIZ_DOMAINS })
})

// GET /api/quiz/daily?domain=DSA
router.get('/daily', async (req: Request, res: Response) => {
  const parsed = QuerySchema.safeParse(req.query)
  if (!parsed.success) {
    res.status(422).json({ detail: 'domain query param required.' })
    return
  }

  const { domain } = parsed.data
  if (!QUIZ_DOMAINS.includes(domain)) {
    res.status(422).json({ detail: `Invalid domain. Choose from: ${QUIZ_DOMAINS.join(', ')}` })
    return
  }

  const quiz = await getDailyQuiz(domain)
  res.json({
    id: quiz._id,
    domain: quiz.domain,
    difficulty: quiz.difficulty,
    question: quiz.question,
    options: quiz.options,
    date: quiz.dateKey,
  })
})

// GET /api/quiz/daily/:id/answer — reveal answer
router.get('/daily/:id/answer', async (req: Request, res: Response) => {
  const { InterviewQuiz } = await import('../models/InterviewQuiz')
  const quiz = await InterviewQuiz.findById(req.params.id)
  if (!quiz) {
    res.status(404).json({ detail: 'Quiz not found.' })
    return
  }
  res.json({
    correctAnswer: quiz.correctAnswer,
    explanation: quiz.explanation,
  })
})

export default router
