import { Router, Response } from 'express'
import { z } from 'zod'
import { Resume } from '../models/Resume'
import { JobMatch } from '../models/JobMatch'
import { authenticate } from '../middleware/auth'
import { matchRealJobs } from '../services/realJobsService'
import { checkAndIncrement } from '../services/planLimits'
import { AuthRequest, ATSAnalysis } from '../types'

const router = Router()

const MatchSchema = z.object({
  resume_id: z.string().min(1),
  force_refresh: z.boolean().optional(),
})

const MATCH_TTL_HOURS = 6   // shorter TTL so jobs stay fresh

// POST /api/jobs/match
router.post('/match', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = MatchSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { resume_id, force_refresh } = parsed.data

  const resume = await Resume.findById(resume_id)
  if (!resume) {
    res.status(404).json({ detail: 'Resume not found.' })
    return
  }
  if (!resume.rawText) {
    res.status(422).json({ detail: 'Resume has no text content. Please re-upload.' })
    return
  }

  // Return cached match if fresh and not forcing refresh
  if (!force_refresh) {
    const cutoff = new Date(Date.now() - MATCH_TTL_HOURS * 60 * 60 * 1000)
    const recent = await JobMatch.findOne({
      resumeId: resume._id,
      userId: req.user!.sub,
      createdAt: { $gte: cutoff },
    }).sort({ createdAt: -1 })

    if (recent) {
      // Cached — serve for free without consuming quota
      res.json({ match_id: recent._id, matches: recent.matchedJobs, cached: true })
      return
    }
  }

  // Only check limit when actually fetching fresh matches
  const limitResult = await checkAndIncrement(req.user!.sub, 'jobMatches')
  if (!limitResult.allowed) {
    res.status(402).json({
      detail: limitResult.message,
      upgrade_required: true,
      plan_required: limitResult.plan_required,
      feature: 'job_matches',
    })
    return
  }

  const analysis = (resume.analysisJson ?? {}) as unknown as ATSAnalysis

  try {
    const matches = await matchRealJobs(resume.rawText, analysis)
    const jobMatch = await JobMatch.create({
      resumeId: resume._id,
      userId: req.user!.sub,
      matchedJobs: matches,
    })
    res.json({ match_id: jobMatch._id, matches, cached: false })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Job matching failed.'
    res.status(502).json({ detail: msg })
  }
})

// GET /api/jobs/matches/:resumeId
router.get('/matches/:resumeId', authenticate, async (req: AuthRequest, res: Response) => {
  const latest = await JobMatch.findOne({
    resumeId: req.params.resumeId,
    userId: req.user!.sub,
  }).sort({ createdAt: -1 })

  if (!latest) {
    res.status(404).json({ detail: 'No matches found. Run /api/jobs/match first.' })
    return
  }

  res.json({ match_id: latest._id, matches: latest.matchedJobs, created_at: latest.createdAt })
})

export default router
