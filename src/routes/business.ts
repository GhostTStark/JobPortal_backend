import { Router, Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { User } from '../models/User'
import { RecruiterProfile } from '../models/RecruiterProfile'
import { CollegeProfile } from '../models/CollegeProfile'
import { CandidateProfile } from '../models/CandidateProfile'
import { Job } from '../models/Job'
import { CampusDrive } from '../models/CampusDrive'
import { RecruiterPipeline } from '../models/RecruiterPipeline'
import { env } from '../config/env'
import { authenticate } from '../middleware/auth'
import { AuthRequest } from '../types'

const router = Router()

const BusinessRegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(1).max(255),
  company: z.string().min(1).max(255),
  designation: z.string().min(1).max(255),
  industry: z.string().min(1),
  phone: z.string().optional(),
  website: z.string().url().optional().or(z.literal('')),
})

const BusinessLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

function signToken(userId: string, email: string): string {
  return jwt.sign({ sub: userId, email, role: 'business' }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as unknown as number,
  })
}

function userOut(user: { _id: unknown; email: string; name?: string; isPro: boolean; role: string; createdAt: Date }) {
  return {
    id: user._id,
    email: user.email,
    name: user.name ?? null,
    is_pro: user.isPro,
    role: user.role,
    created_at: user.createdAt,
  }
}

// POST /api/business/register
router.post('/register', async (req: Request, res: Response) => {
  const parsed = BusinessRegisterSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { email, password, name, company, designation, industry, phone, website } = parsed.data

  const existing = await User.findOne({ email })
  if (existing) {
    res.status(409).json({ detail: 'An account with this email already exists.' })
    return
  }

  const passwordHash = await bcrypt.hash(password, 12)
  const user = await User.create({ email, name, passwordHash, role: 'business' })

  const profile = await RecruiterProfile.create({
    userId: user._id,
    company,
    designation,
    industry,
    phone: phone ?? undefined,
    website: website ?? undefined,
  })

  res.status(201).json({
    access_token: signToken(String(user._id), user.email),
    user: userOut(user),
    profile,
  })
})

// POST /api/business/login
router.post('/login', async (req: Request, res: Response) => {
  const parsed = BusinessLoginSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { email, password } = parsed.data

  const user = await User.findOne({ email })
  if (!user || !user.isActive) {
    res.status(401).json({ detail: 'Invalid email or password.' })
    return
  }

  if (user.role !== 'business') {
    res.status(403).json({ detail: 'This account is not registered as a business account.' })
    return
  }

  const valid = await bcrypt.compare(password, user.passwordHash)
  if (!valid) {
    res.status(401).json({ detail: 'Invalid email or password.' })
    return
  }

  const profile = await RecruiterProfile.findOne({ userId: user._id })

  res.json({
    access_token: signToken(String(user._id), user.email),
    user: userOut(user),
    profile,
  })
})

// GET /api/business/me
router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user) {
    res.status(404).json({ detail: 'User not found.' })
    return
  }

  if (user.role !== 'business') {
    res.status(403).json({ detail: 'Access denied.' })
    return
  }

  const profile = await RecruiterProfile.findOne({ userId: user._id })

  res.json({ user: userOut(user), profile })
})

// ─── Job posting schemas ──────────────────────────────────────────────────────

const JobCreateSchema = z.object({
  title: z.string().min(2).max(200),
  location: z.string().min(1),
  jobType: z.enum(['full-time', 'part-time', 'contract', 'internship', 'remote']).default('full-time'),
  salaryMin: z.number().int().min(0).optional(),
  salaryMax: z.number().int().min(0).optional(),
  description: z.string().min(10),
  skills: z.array(z.string().min(1)).min(1).max(20),
  experience: z.number().min(0).max(30).default(0),
})

// POST /api/business/jobs
router.post('/jobs', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const parsed = JobCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const profile = await RecruiterProfile.findOne({ userId: user._id })
  const company = profile?.company ?? user.name ?? 'Unknown Company'

  const job = await Job.create({
    ...parsed.data,
    company,
    source: 'business',
    isVerified: true,
    postedBy: user._id,
  })

  res.status(201).json(job)
})

// GET /api/business/jobs
router.get('/jobs', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const jobs = await Job.find({ postedBy: user._id }).sort({ createdAt: -1 })
  res.json(jobs)
})

// GET /api/business/jobs/:id
router.get('/jobs/:id', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const job = await Job.findOne({ _id: req.params.id, postedBy: user._id })
  if (!job) {
    res.status(404).json({ detail: 'Job not found.' })
    return
  }
  res.json(job)
})

// PATCH /api/business/jobs/:id
router.patch('/jobs/:id', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const job = await Job.findOneAndUpdate(
    { _id: req.params.id, postedBy: user._id },
    { $set: req.body },
    { new: true }
  )
  if (!job) {
    res.status(404).json({ detail: 'Job not found.' })
    return
  }
  res.json(job)
})

// DELETE /api/business/jobs/:id
router.delete('/jobs/:id', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const job = await Job.findOneAndDelete({ _id: req.params.id, postedBy: user._id })
  if (!job) {
    res.status(404).json({ detail: 'Job not found.' })
    return
  }
  res.json({ deleted: true })
})

// ─── College discovery ────────────────────────────────────────────────────────

// GET /api/business/colleges
router.get('/colleges', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const { q, type, page = '1', limit = '20' } = req.query as Record<string, string>
  const filter: Record<string, unknown> = {}
  if (q) filter.$text = { $search: q }
  if (type) filter.institutionType = type

  const pageNum = Math.max(1, Number(page))
  const limitNum = Math.min(50, Number(limit))
  const skip = (pageNum - 1) * limitNum

  const [colleges, total] = await Promise.all([
    CollegeProfile.find(filter)
      .select('institutionName institutionType location departments studentCount website isVerified plan')
      .sort({ studentCount: -1 })
      .skip(skip)
      .limit(limitNum),
    CollegeProfile.countDocuments(filter),
  ])

  res.json({ colleges, total, page: pageNum, pages: Math.ceil(total / limitNum) })
})

// ─── Campus drive schemas + routes ───────────────────────────────────────────

const DriveCreateSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().optional(),
  collegeId: z.string().optional(),
  collegeName: z.string().optional(),
  scheduledDate: z.string().min(1),
  mode: z.enum(['online', 'offline', 'hybrid']).default('offline'),
  requiredSkills: z.array(z.string()).optional().default([]),
  eligibility: z.string().optional(),
  salary: z.string().optional(),
})

// POST /api/business/drives
router.post('/drives', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const parsed = DriveCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const profile = await RecruiterProfile.findOne({ userId: user._id })
  const companyName = profile?.company ?? user.name ?? 'Unknown Company'

  const drive = await CampusDrive.create({
    ...parsed.data,
    scheduledDate: new Date(parsed.data.scheduledDate),
    businessUserId: user._id,
    companyName,
  })

  res.status(201).json(drive)
})

// GET /api/business/drives
router.get('/drives', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const { status } = req.query as Record<string, string>
  const filter: Record<string, unknown> = { businessUserId: user._id }
  if (status) filter.status = status

  const drives = await CampusDrive.find(filter).sort({ scheduledDate: 1 })
  res.json(drives)
})

// DELETE /api/business/drives/:id
router.delete('/drives/:id', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const drive = await CampusDrive.findOneAndDelete({ _id: req.params.id, businessUserId: user._id })
  if (!drive) {
    res.status(404).json({ detail: 'Drive not found.' })
    return
  }
  res.json({ deleted: true })
})

// ─── Analytics ────────────────────────────────────────────────────────────────

// GET /api/business/analytics
router.get('/analytics', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const [profile, jobCount, driveCount, pipelineCounts] = await Promise.all([
    RecruiterProfile.findOne({ userId: user._id }),
    Job.countDocuments({ postedBy: user._id, isActive: true }),
    CampusDrive.countDocuments({ businessUserId: user._id }),
    RecruiterPipeline.aggregate([
      { $match: { recruiterId: user._id } },
      { $group: { _id: '$stage', count: { $sum: 1 } } },
    ]),
  ])

  const stageMap: Record<string, number> = {}
  for (const s of pipelineCounts) stageMap[s._id] = s.count

  res.json({
    jobsPosted: jobCount,
    drivesScheduled: driveCount,
    candidatesSearched: profile?.searchCreditsUsed ?? 0,
    contactsUnlocked: profile?.contactUnlocks?.length ?? 0,
    shortlisted: profile?.shortlisted?.length ?? 0,
    pipeline: {
      screening: stageMap.screening ?? 0,
      interview: stageMap.interview ?? 0,
      offer: stageMap.offer ?? 0,
      hired: stageMap.hired ?? 0,
      rejected: stageMap.rejected ?? 0,
    },
    plan: profile?.plan ?? 'trial',
    planPrice: { trial: 0, starter: 1999, growth: 4999, enterprise: 14999 }[profile?.plan ?? 'trial'] ?? 0,
  })
})

// ─── Pipeline ─────────────────────────────────────────────────────────────────

const PipelineAddSchema = z.object({
  candidateId: z.string().min(1),
  candidateName: z.string().optional(),
  jobId: z.string().optional(),
  jobTitle: z.string().optional(),
  stage: z.enum(['screening', 'interview', 'offer', 'hired', 'rejected']).default('screening'),
  notes: z.string().optional(),
})

// GET /api/business/pipeline
router.get('/pipeline', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const entries = await RecruiterPipeline.find({ recruiterId: user._id })
    .populate('candidateId', 'skills atsScore healthScore careerLevel topRole location yearsOfExperience')
    .sort({ updatedAt: -1 })

  res.json(entries)
})

// POST /api/business/pipeline
router.post('/pipeline', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const parsed = PipelineAddSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  // Verify candidate exists and is unlocked by this recruiter
  const recruiter = await RecruiterProfile.findOne({ userId: user._id })
  if (!recruiter) {
    res.status(403).json({ detail: 'Recruiter profile required.' })
    return
  }

  const entry = await RecruiterPipeline.findOneAndUpdate(
    { recruiterId: user._id, candidateId: parsed.data.candidateId },
    { $set: { ...parsed.data, recruiterId: user._id } },
    { upsert: true, new: true }
  )

  res.json(entry)
})

// PATCH /api/business/pipeline/:candidateId
router.patch('/pipeline/:candidateId', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  const { stage, notes } = req.body as { stage?: string; notes?: string }
  const update: Record<string, unknown> = {}
  if (stage) update.stage = stage
  if (notes !== undefined) update.notes = notes

  const entry = await RecruiterPipeline.findOneAndUpdate(
    { recruiterId: user._id, candidateId: req.params.candidateId },
    { $set: update },
    { new: true }
  )

  if (!entry) {
    res.status(404).json({ detail: 'Pipeline entry not found.' })
    return
  }
  res.json(entry)
})

// DELETE /api/business/pipeline/:candidateId
router.delete('/pipeline/:candidateId', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user || user.role !== 'business') {
    res.status(403).json({ detail: 'Business account required.' })
    return
  }

  await RecruiterPipeline.findOneAndDelete({ recruiterId: user._id, candidateId: req.params.candidateId })
  res.json({ deleted: true })
})

export default router
