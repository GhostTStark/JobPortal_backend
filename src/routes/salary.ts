import { Router, Response } from 'express'
import { z } from 'zod'
import { getSalaryIntelligence } from '../services/salaryService'
import { scoreUrgency } from '../services/urgencyScorer'
import { authenticateOptional } from '../middleware/auth'
import { checkAndIncrement } from '../services/planLimits'
import { AuthRequest } from '../types'

const router = Router()

const SalaryQuerySchema = z.object({
  role: z.string().min(1),
  location: z.string().default('Bangalore'),
  experience: z.coerce.number().min(0).max(40).default(3),
})

const UrgencyQuerySchema = z.object({
  role: z.string().min(1),
  location: z.string().default('Bangalore'),
})

// GET /api/salary/intelligence
router.get('/intelligence', authenticateOptional, async (req: AuthRequest, res: Response) => {
  const parsed = SalaryQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  // Check plan limit for authenticated users only
  if (req.user?.sub) {
    const limitResult = await checkAndIncrement(req.user.sub, 'salaryLookups')
    if (!limitResult.allowed) {
      res.status(402).json({
        detail: limitResult.message,
        upgrade_required: true,
        plan_required: limitResult.plan_required,
        feature: 'salary_lookup',
      })
      return
    }
  }
  // Anonymous users: allow freely without tracking

  const { role, location, experience } = parsed.data
  const data = await getSalaryIntelligence(role, location, experience)
  res.json(data)
})

// GET /api/salary/urgency
router.get('/urgency', async (req: AuthRequest, res: Response) => {
  const parsed = UrgencyQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { role, location } = parsed.data
  const data = await scoreUrgency(role, location)
  res.json(data)
})

export default router
