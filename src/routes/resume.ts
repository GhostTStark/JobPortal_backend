import { Router, Response } from 'express'
import { Resume } from '../models/Resume'
import { Payment } from '../models/Payment'
import { User } from '../models/User'
import { upload } from '../middleware/upload'
import { authenticate, authenticateOptional } from '../middleware/auth'
import { extractText } from '../services/textExtractor'
import { scoreResume, rebuildResume } from '../services/atsScorer'
import { scoreHealth } from '../services/healthScorer'
import { roastResume } from '../services/roastService'
import { uploadFile } from '../services/s3Service'
import { syncCandidateProfile } from '../services/candidateProfileService'
import { checkAndIncrement, getActivePlan } from '../services/planLimits'
import { AuthRequest } from '../types'

const router = Router()

// GET /api/resume/list
router.get('/list', authenticate, async (req: AuthRequest, res: Response) => {
  const resumes = await Resume.find({ userId: req.user!.sub })
    .sort({ createdAt: -1 })
    .select('_id fileName atsScore status createdAt')

  res.json(resumes.map(r => ({
    id: r._id,
    file_name: r.fileName,
    ats_score: r.atsScore,
    status: r.status,
    created_at: r.createdAt,
  })))
})

// POST /api/resume/upload
router.post('/upload', authenticateOptional, upload.single('file'), async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ detail: 'No file uploaded.' })
    return
  }

  const { buffer, originalname, mimetype } = req.file

  // Check plan limit for authenticated users
  if (req.user?.sub) {
    const limitResult = await checkAndIncrement(req.user.sub, 'atsScans')
    if (!limitResult.allowed) {
      res.status(402).json({
        detail: limitResult.message,
        upgrade_required: true,
        plan_required: limitResult.plan_required,
        feature: 'ats_scan',
      })
      return
    }
  }

  let rawText: string
  try {
    rawText = await extractText(buffer, originalname)
  } catch (err: unknown) {
    res.status(422).json({ detail: err instanceof Error ? err.message : 'Text extraction failed.' })
    return
  }

  let fileUrl: string | null = null
  try {
    fileUrl = await uploadFile(buffer, originalname, mimetype)
  } catch {
    // storage optional
  }

  const analysis = await scoreResume(rawText)

  const resume = await Resume.create({
    userId: req.user?.sub ?? undefined,
    fileUrl: fileUrl ?? undefined,
    fileName: originalname,
    rawText,
    atsScore: analysis.score,
    analysisJson: analysis as unknown as Record<string, unknown>,
    status: 'scored',
  })

  res.status(201).json({
    resume_id: (resume as { _id: unknown })._id,
    teaser_score: analysis.score,
    teaser_keywords: analysis.missing_keywords.slice(0, 3),
  })
})

// GET /api/resume/:id/report
router.get('/:id/report', authenticate, async (req: AuthRequest, res: Response) => {
  const resume = await Resume.findById(req.params.id)
  if (!resume) {
    res.status(404).json({ detail: 'Resume not found.' })
    return
  }
  const data = resume.analysisJson ?? {}
  // Include rebuilt info if available
  res.json({
    ...data,
    _meta: {
      status: resume.status,
      ats_score: resume.atsScore,
      rebuilt_score: resume.rebuiltScore ?? null,
      has_rebuilt: !!resume.rebuiltText,
    },
  })
})

// GET /api/resume/:id/rebuild-status
router.get('/:id/rebuild-status', authenticate, async (req: AuthRequest, res: Response) => {
  const resume = await Resume.findById(req.params.id).select('rebuiltText rebuiltScore status atsScore')
  if (!resume) {
    res.status(404).json({ detail: 'Resume not found.' })
    return
  }

  const user = await User.findById(req.user!.sub).select('candidatePlan planExpiresAt')
  const activePlan = getActivePlan(user!)

  // Check how many rebuilds remain this month
  const { UserUsage } = await import('../models/UserUsage')
  const { currentMonth } = await import('../services/planLimits')
  const month = currentMonth()
  const usageDoc = await UserUsage.findOne({ userId: req.user!.sub, month })
  const rebuildsUsed = usageDoc?.resumeRebuilds ?? 0

  const planRebuildLimit = activePlan === 'premium' ? -1 : activePlan === 'pro' ? 2 : 0
  const rebuildsRemaining = planRebuildLimit === -1 ? 'unlimited' : Math.max(0, planRebuildLimit - rebuildsUsed)

  // Check if paid rebuild exists for this specific resume (free user path)
  const payment = await Payment.findOne({
    resumeId: req.params.id,
    userId: req.user!.sub,
    feature: 'resume_rebuild',
    status: 'completed',
  })

  res.json({
    has_rebuilt: !!resume.rebuiltText,
    rebuilt_score: resume.rebuiltScore ?? null,
    original_score: resume.atsScore ?? null,
    plan: activePlan,
    rebuilds_remaining: rebuildsRemaining,
    has_paid_rebuild: !!payment,
    can_rebuild_free: activePlan !== 'free' && (planRebuildLimit === -1 || rebuildsUsed < planRebuildLimit),
  })
})

// GET /api/resume/:id/health
router.get('/:id/health', authenticate, async (req: AuthRequest, res: Response) => {
  const resume = await Resume.findById(req.params.id)
  if (!resume) {
    res.status(404).json({ detail: 'Resume not found.' })
    return
  }

  if (resume.healthJson) {
    // Cached — serve for free without consuming quota
    res.json(resume.healthJson)
    return
  }

  // Only check limit for fresh (uncached) health scores
  const limitResult = await checkAndIncrement(req.user!.sub, 'healthScores')
  if (!limitResult.allowed) {
    res.status(402).json({
      detail: limitResult.message,
      upgrade_required: true,
      plan_required: limitResult.plan_required,
      feature: 'health_score',
    })
    return
  }

  if (!resume.rawText) {
    res.status(422).json({ detail: 'No text content found for this resume.' })
    return
  }

  const health = await scoreHealth(resume.rawText)
  await Resume.findByIdAndUpdate(req.params.id, { healthJson: health })
  res.json(health)

  // Background sync — doesn't block the response
  const user = await User.findById(req.user!.sub).select('name')
  const atsAnalysis = resume.analysisJson as { present_keywords?: string[]; score?: number } | null
  syncCandidateProfile({
    userId: req.user!.sub,
    resumeId: resume._id as import('mongoose').Types.ObjectId,
    resumeText: resume.rawText,
    name: user?.name,
    atsScore: resume.atsScore ?? 0,
    presentKeywords: atsAnalysis?.present_keywords ?? [],
    healthScore: health.overallScore,
    careerLevel: health.careerLevel,
    topRole: health.topRole,
  }).catch(console.error)
})

// POST /api/resume/:id/rebuild
router.post('/:id/rebuild', authenticate, async (req: AuthRequest, res: Response) => {
  const resume = await Resume.findById(req.params.id)
  if (!resume) {
    res.status(404).json({ detail: 'Resume not found.' })
    return
  }

  const user = await User.findById(req.user!.sub).select('candidatePlan planExpiresAt')
  const activePlan = getActivePlan(user!)

  // Pro/Premium users: use monthly rebuild quota
  if (activePlan === 'pro' || activePlan === 'premium') {
    const limitResult = await checkAndIncrement(req.user!.sub, 'resumeRebuilds')
    if (!limitResult.allowed) {
      res.status(402).json({
        detail: limitResult.message ?? 'Monthly rebuild limit reached. Upgrade to Premium for unlimited rebuilds.',
        upgrade_required: true,
        plan_required: 'premium',
        feature: 'resume_rebuild',
      })
      return
    }
  } else {
    // Free users: require payment per rebuild
    const payment = await Payment.findOne({
      resumeId: req.params.id,
      userId: req.user!.sub,
      feature: 'resume_rebuild',
      status: 'completed',
    })
    if (!payment) {
      res.status(402).json({
        detail: 'Payment required. Purchase AI Resume Rebuild to optimise your resume for 95+ ATS score.',
        upgrade_required: false,
        feature: 'resume_rebuild',
      })
      return
    }
  }

  if (!resume.rawText) {
    res.status(422).json({ detail: 'No text content found for this resume.' })
    return
  }

  const analysis = resume.analysisJson as { missing_keywords?: string[] } | null
  const missing = analysis?.missing_keywords ?? []
  const originalScore = resume.atsScore ?? 0

  const rebuilt = await rebuildResume(resume.rawText, missing)

  await Resume.findByIdAndUpdate(req.params.id, {
    status: 'rebuilt',
    rebuiltText: rebuilt.rebuilt_text,
    rebuiltScore: rebuilt.new_score,
  })

  res.json({ ...rebuilt, original_score: originalScore })
})

// GET /api/resume/:id/roast
router.get('/:id/roast', authenticate, async (req: AuthRequest, res: Response) => {
  const resume = await Resume.findById(req.params.id)
  if (!resume) {
    res.status(404).json({ detail: 'Resume not found.' })
    return
  }

  const cached = resume.roastJson as Record<string, unknown> | null
  if (cached && cached.memeLabel) {
    // Cached — serve for free without consuming quota
    res.json(cached)
    return
  }

  // Only check limit for fresh (uncached) roasts
  const roastLimit = await checkAndIncrement(req.user!.sub, 'roastCount')
  if (!roastLimit.allowed) {
    res.status(402).json({
      detail: roastLimit.message,
      upgrade_required: true,
      plan_required: roastLimit.plan_required,
      feature: 'roast',
    })
    return
  }

  if (!resume.rawText) {
    res.status(422).json({ detail: 'No text content found for this resume.' })
    return
  }

  const roast = await roastResume(resume.rawText)
  await Resume.findByIdAndUpdate(req.params.id, { roastJson: roast })
  res.json(roast)
})

export default router
