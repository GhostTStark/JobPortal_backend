import { Router, Response } from 'express'
import { z } from 'zod'
import { authenticate } from '../middleware/auth'
import { RecruiterProfile } from '../models/RecruiterProfile'
import { CandidateProfile } from '../models/CandidateProfile'
import { Job } from '../models/Job'
import { User } from '../models/User'
import { AuthRequest } from '../types'

const router = Router()

const PLAN_LIMITS = {
  trial:      { contactUnlocks: 5,   searchPerDay: 20 },
  starter:    { contactUnlocks: 30,  searchPerDay: 100 },
  growth:     { contactUnlocks: 150, searchPerDay: 500 },
  enterprise: { contactUnlocks: 999, searchPerDay: 9999 },
}

const PLAN_PRICE_INR = {
  trial: 0, starter: 1999, growth: 4999, enterprise: 14999,
}

// ── Register as recruiter ─────────────────────────────────────────────────────

const RegisterSchema = z.object({
  company: z.string().min(2),
  designation: z.string().min(2),
  industry: z.string().min(2),
  phone: z.string().optional(),
  website: z.string().url().optional(),
})

router.post('/register', authenticate, async (req: AuthRequest, res: Response) => {
  const existing = await RecruiterProfile.findOne({ userId: req.user!.sub })
  if (existing) { res.json(existing); return }

  const parsed = RegisterSchema.safeParse(req.body)
  if (!parsed.success) { res.status(422).json({ detail: parsed.error.flatten().fieldErrors }); return }

  const profile = await RecruiterProfile.create({ userId: req.user!.sub, ...parsed.data })
  res.status(201).json(profile)
})

// ── Get own recruiter profile ─────────────────────────────────────────────────

router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  const profile = await RecruiterProfile.findOne({ userId: req.user!.sub })
  if (!profile) { res.status(404).json({ detail: 'Not a recruiter account.' }); return }

  const isTrialActive = profile.plan === 'trial' && profile.trialEndsAt > new Date()
  const limits = PLAN_LIMITS[profile.plan]

  res.json({
    ...profile.toObject(),
    isTrialActive,
    limits,
    planPrice: PLAN_PRICE_INR[profile.plan],
    contactUnlocksRemaining: Math.max(0, limits.contactUnlocks - profile.contactUnlocks.length),
  })
})

// ── Search candidates ─────────────────────────────────────────────────────────

router.get('/search', authenticate, async (req: AuthRequest, res: Response) => {
  const recruiter = await RecruiterProfile.findOne({ userId: req.user!.sub })
  if (!recruiter) { res.status(403).json({ detail: 'Recruiter account required.' }); return }

  const isActive = recruiter.plan !== 'trial' || recruiter.trialEndsAt > new Date()
  if (!isActive) { res.status(402).json({ detail: 'Trial expired. Please upgrade your plan.' }); return }

  const {
    skills,         // comma-separated
    minAts,
    maxAts,
    location,
    careerLevel,
    minExp,
    maxExp,
    jobId,          // pre-filter by job's required skills
    page = '1',
    limit = '12',
  } = req.query as Record<string, string>

  const filter: Record<string, unknown> = { visibleToRecruiters: true }

  // When jobId provided, merge job's required skills into the skills filter
  let effectiveSkills = skills
  if (jobId) {
    const job = await Job.findById(jobId).select('skills')
    if (job && job.skills.length > 0) {
      const jobSkillsStr = job.skills.join(',')
      effectiveSkills = skills ? `${skills},${jobSkillsStr}` : jobSkillsStr
    }
  }

  if (effectiveSkills) {
    const skillList = effectiveSkills.split(',').map(s => s.trim()).filter(Boolean)
    filter.skills = { $all: skillList.map(s => new RegExp(s, 'i')) }
  }
  if (minAts || maxAts) {
    filter.atsScore = {}
    if (minAts) (filter.atsScore as Record<string, number>).$gte = Number(minAts)
    if (maxAts) (filter.atsScore as Record<string, number>).$lte = Number(maxAts)
  }
  if (location) filter.location = new RegExp(location, 'i')
  if (careerLevel) filter.careerLevel = new RegExp(careerLevel, 'i')
  if (minExp || maxExp) {
    filter.yearsOfExperience = {}
    if (minExp) (filter.yearsOfExperience as Record<string, number>).$gte = Number(minExp)
    if (maxExp) (filter.yearsOfExperience as Record<string, number>).$lte = Number(maxExp)
  }

  const pageNum = Math.max(1, Number(page))
  const limitNum = Math.min(24, Number(limit))
  const skip = (pageNum - 1) * limitNum

  const [candidates, total] = await Promise.all([
    CandidateProfile.find(filter)
      .sort({ atsScore: -1 })
      .skip(skip)
      .limit(limitNum)
      .select('-userId -resumeId -__v'),
    CandidateProfile.countDocuments(filter),
  ])

  // Mask contact info for non-unlocked candidates
  const unlockedSet = new Set(recruiter.contactUnlocks.map(id => id.toString()))
  const shortlistedSet = new Set(recruiter.shortlisted.map(id => id.toString()))

  const results = candidates.map(c => {
    const id = (c._id as { toString(): string }).toString()
    const isUnlocked = unlockedSet.has(id)
    return {
      _id: id,
      skills: c.skills,
      atsScore: c.atsScore,
      healthScore: c.healthScore,
      careerLevel: c.careerLevel,
      topRole: c.topRole,
      location: c.location,
      yearsOfExperience: c.yearsOfExperience,
      education: c.education,
      expectedSalaryLPA: c.expectedSalaryLPA,
      // name revealed only if unlocked
      name: isUnlocked ? c.name : undefined,
      isUnlocked,
      isShortlisted: shortlistedSet.has(id),
    }
  })

  recruiter.searchCreditsUsed += 1
  await recruiter.save()

  res.json({ candidates: results, total, page: pageNum, pages: Math.ceil(total / limitNum) })
})

// ── Unlock contact ────────────────────────────────────────────────────────────

router.post('/unlock/:candidateId', authenticate, async (req: AuthRequest, res: Response) => {
  const recruiter = await RecruiterProfile.findOne({ userId: req.user!.sub })
  if (!recruiter) { res.status(403).json({ detail: 'Recruiter account required.' }); return }

  const limits = PLAN_LIMITS[recruiter.plan]
  if (recruiter.contactUnlocks.length >= limits.contactUnlocks) {
    res.status(402).json({ detail: `Contact unlock limit reached for your ${recruiter.plan} plan. Please upgrade.` })
    return
  }

  const candidateId = req.params.candidateId
  const alreadyUnlocked = recruiter.contactUnlocks.some(id => id.toString() === candidateId)
  if (alreadyUnlocked) {
    const profile = await CandidateProfile.findById(candidateId)
    const user = profile ? await User.findById(profile.userId).select('name email') : null
    res.json({ name: profile?.name, email: user?.email })
    return
  }

  const candidateProfile = await CandidateProfile.findById(candidateId)
  if (!candidateProfile || !candidateProfile.visibleToRecruiters) {
    res.status(404).json({ detail: 'Candidate not found.' })
    return
  }

  recruiter.contactUnlocks.push(candidateProfile._id as unknown as import('mongoose').Types.ObjectId)
  await recruiter.save()

  const user = await User.findById(candidateProfile.userId).select('name email')
  res.json({ name: candidateProfile.name, email: user?.email })
})

// ── Shortlist / remove ────────────────────────────────────────────────────────

router.post('/shortlist/:candidateId', authenticate, async (req: AuthRequest, res: Response) => {
  const recruiter = await RecruiterProfile.findOne({ userId: req.user!.sub })
  if (!recruiter) { res.status(403).json({ detail: 'Recruiter account required.' }); return }

  const cid = req.params.candidateId as unknown as import('mongoose').Types.ObjectId
  const idx = recruiter.shortlisted.findIndex(id => id.toString() === req.params.candidateId)
  if (idx >= 0) {
    recruiter.shortlisted.splice(idx, 1)
  } else {
    recruiter.shortlisted.push(cid)
  }
  await recruiter.save()
  res.json({ shortlisted: idx < 0 })
})

// ── Get shortlisted candidates ────────────────────────────────────────────────

router.get('/shortlist', authenticate, async (req: AuthRequest, res: Response) => {
  const recruiter = await RecruiterProfile.findOne({ userId: req.user!.sub })
  if (!recruiter) { res.status(403).json({ detail: 'Recruiter account required.' }); return }

  const candidates = await CandidateProfile.find({
    _id: { $in: recruiter.shortlisted },
  }).select('-userId -resumeId -__v')

  res.json(candidates)
})

// ── Plans info ────────────────────────────────────────────────────────────────

router.get('/plans', async (_req, res: Response) => {
  res.json([
    { id: 'trial',      name: 'Free Trial',  priceINR: 0,     contactUnlocks: 5,   features: ['20 searches/day', '5 contact unlocks', 'Basic filters'] },
    { id: 'starter',    name: 'Starter',     priceINR: 1999,  contactUnlocks: 30,  features: ['100 searches/day', '30 contact unlocks', 'All filters', 'Shortlist'] },
    { id: 'growth',     name: 'Growth',      priceINR: 4999,  contactUnlocks: 150, features: ['500 searches/day', '150 contact unlocks', 'Priority listing', 'CSV export'] },
    { id: 'enterprise', name: 'Enterprise',  priceINR: 14999, contactUnlocks: 999, features: ['Unlimited searches', '999 contact unlocks', 'API access', 'Dedicated support'] },
  ])
})

export default router
