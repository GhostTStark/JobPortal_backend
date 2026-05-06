import { Router, Request, Response } from 'express'
import crypto from 'crypto'
import { z } from 'zod'
import { checkScam } from '../services/scamDetector'
import { ScamCache } from '../models/ScamCache'
import { authenticateOptional } from '../middleware/auth'
import { checkAndIncrement } from '../services/planLimits'
import { AuthRequest } from '../types'

const router = Router()

const ScamCheckSchema = z.object({
  job_title: z.string().min(1),
  company_name: z.string().min(1),
  salary_offered: z.string().min(1),
  contact_email: z.string().email().optional(),
  job_url: z.string().url().optional(),
})

function makeCacheKey(data: { job_title: string; company_name: string; salary_offered: string }): string {
  const raw = `${data.job_title.toLowerCase()}|${data.company_name.toLowerCase()}|${data.salary_offered.toLowerCase()}`
  return crypto.createHash('sha256').update(raw).digest('hex')
}

// POST /api/scam/check
router.post('/check', authenticateOptional, async (req: AuthRequest, res: Response) => {
  const parsed = ScamCheckSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  // Check plan limit for authenticated users only
  if (req.user?.sub) {
    const limitResult = await checkAndIncrement(req.user.sub, 'scamChecks')
    if (!limitResult.allowed) {
      res.status(402).json({
        detail: limitResult.message,
        upgrade_required: true,
        plan_required: limitResult.plan_required,
        feature: 'scam_check',
      })
      return
    }
  }
  // Anonymous users: allow freely without tracking

  const cacheKey = makeCacheKey(parsed.data)
  const cached = await ScamCache.findOne({ cacheKey })
  if (cached) {
    res.json(cached.data)
    return
  }

  const result = await checkScam(parsed.data)

  await ScamCache.findOneAndUpdate(
    { cacheKey },
    { cacheKey, data: result },
    { upsert: true }
  )

  res.json(result)
})

export default router
