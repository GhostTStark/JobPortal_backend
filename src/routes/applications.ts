import { Router, Response } from 'express'
import { z } from 'zod'
import { JobApplication } from '../models/JobApplication'
import { authenticate } from '../middleware/auth'
import { AuthRequest } from '../types'

const router = Router()

const CreateSchema = z.object({
  company: z.string().min(1),
  role: z.string().min(1),
  location: z.string().optional(),
  salary_min: z.number().optional(),
  salary_max: z.number().optional(),
  status: z.enum(['saved', 'applied', 'interview', 'offer', 'rejected', 'withdrawn']).default('saved'),
  applied_date: z.string().optional(),
  next_step: z.string().optional(),
  next_step_date: z.string().optional(),
  notes: z.string().max(2000).optional(),
  job_url: z.string().url().optional(),
  source: z.string().optional(),
})

const UpdateSchema = CreateSchema.partial()

// GET /api/applications
router.get('/', authenticate, async (req: AuthRequest, res: Response) => {
  const { status } = req.query
  const filter: Record<string, unknown> = { userId: req.user!.sub }
  if (status) filter.status = status

  const apps = await JobApplication.find(filter).sort({ updatedAt: -1 })
  res.json(apps)
})

// GET /api/applications/stats
router.get('/stats', authenticate, async (req: AuthRequest, res: Response) => {
  const all = await JobApplication.find({ userId: req.user!.sub })
  const stats = {
    total: all.length,
    saved: all.filter(a => a.status === 'saved').length,
    applied: all.filter(a => a.status === 'applied').length,
    interview: all.filter(a => a.status === 'interview').length,
    offer: all.filter(a => a.status === 'offer').length,
    rejected: all.filter(a => a.status === 'rejected').length,
    responseRate: all.length > 0
      ? Math.round(((all.filter(a => ['interview', 'offer'].includes(a.status)).length) / all.filter(a => a.status !== 'saved').length) * 100) || 0
      : 0,
  }
  res.json(stats)
})

// POST /api/applications
router.post('/', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = CreateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const d = parsed.data
  const app = await JobApplication.create({
    userId: req.user!.sub,
    company: d.company,
    role: d.role,
    location: d.location,
    salaryMin: d.salary_min,
    salaryMax: d.salary_max,
    status: d.status,
    appliedDate: d.applied_date ? new Date(d.applied_date) : undefined,
    nextStep: d.next_step,
    nextStepDate: d.next_step_date ? new Date(d.next_step_date) : undefined,
    notes: d.notes,
    jobUrl: d.job_url,
    source: d.source,
  })
  res.status(201).json(app)
})

// PATCH /api/applications/:id
router.patch('/:id', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = UpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const d = parsed.data
  const update: Record<string, unknown> = {}
  if (d.company !== undefined) update.company = d.company
  if (d.role !== undefined) update.role = d.role
  if (d.location !== undefined) update.location = d.location
  if (d.salary_min !== undefined) update.salaryMin = d.salary_min
  if (d.salary_max !== undefined) update.salaryMax = d.salary_max
  if (d.status !== undefined) update.status = d.status
  if (d.applied_date !== undefined) update.appliedDate = new Date(d.applied_date)
  if (d.next_step !== undefined) update.nextStep = d.next_step
  if (d.next_step_date !== undefined) update.nextStepDate = new Date(d.next_step_date)
  if (d.notes !== undefined) update.notes = d.notes
  if (d.job_url !== undefined) update.jobUrl = d.job_url

  const app = await JobApplication.findOneAndUpdate(
    { _id: req.params.id, userId: req.user!.sub },
    update,
    { returnDocument: 'after' }
  )
  if (!app) {
    res.status(404).json({ detail: 'Application not found.' })
    return
  }
  res.json(app)
})

// DELETE /api/applications/:id
router.delete('/:id', authenticate, async (req: AuthRequest, res: Response) => {
  const app = await JobApplication.findOneAndDelete({ _id: req.params.id, userId: req.user!.sub })
  if (!app) {
    res.status(404).json({ detail: 'Application not found.' })
    return
  }
  res.json({ success: true })
})

export default router
