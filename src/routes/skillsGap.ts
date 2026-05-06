import { Router, Response } from 'express'
import { z } from 'zod'
import { Resume } from '../models/Resume'
import { authenticate } from '../middleware/auth'
import { analyseSkillsGap } from '../services/skillsGapService'
import { checkAndIncrement } from '../services/planLimits'
import { AuthRequest } from '../types'

const router = Router()

const AnalyseSchema = z.object({
  resume_id: z.string().min(1),
  target_role: z.string().min(1),
})

// POST /api/skills-gap/analyse
router.post('/analyse', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = AnalyseSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const resume = await Resume.findById(parsed.data.resume_id)
  if (!resume) {
    res.status(404).json({ detail: 'Resume not found.' })
    return
  }

  // Check plan limit before running analysis
  const limitResult = await checkAndIncrement(req.user!.sub, 'skillGapReports')
  if (!limitResult.allowed) {
    res.status(402).json({
      detail: limitResult.message,
      upgrade_required: true,
      plan_required: limitResult.plan_required,
      feature: 'skill_gap_report',
    })
    return
  }

  if (!resume.rawText) {
    res.status(422).json({ detail: 'Resume has no text content.' })
    return
  }

  const result = await analyseSkillsGap(resume.rawText, parsed.data.target_role)
  res.json(result)
})

export default router
