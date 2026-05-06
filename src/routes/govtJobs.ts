import { Router, Request, Response } from 'express'
import { z } from 'zod'
import { GovtJob } from '../models/GovtJob'

const router = Router()

const FilterSchema = z.object({
  category: z.string().optional(),
  state: z.string().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

const CATEGORIES = ['Engineering', 'Banking', 'Defence', 'Teaching', 'Medical', 'Administrative', 'Police', 'Railways']
const STATES = ['Central', 'Maharashtra', 'Karnataka', 'Delhi', 'UP', 'Tamil Nadu', 'Rajasthan', 'Gujarat', 'West Bengal', 'Telangana']

// GET /api/govt-jobs/meta
router.get('/meta', (_req: Request, res: Response) => {
  res.json({ categories: CATEGORIES, states: STATES })
})

// GET /api/govt-jobs
router.get('/', async (req: Request, res: Response) => {
  const parsed = FilterSchema.safeParse(req.query)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { category, state, search, page, limit } = parsed.data
  const filter: Record<string, unknown> = {
    isActive: true,
    lastDate: { $gte: new Date() },
  }
  if (category) filter.category = category
  if (state) filter.state = state
  if (search) filter.$text = { $search: search }

  const [docs, total] = await Promise.all([
    GovtJob.find(filter).sort({ lastDate: 1 }).skip((page - 1) * limit).limit(limit),
    GovtJob.countDocuments(filter),
  ])

  res.json({ jobs: docs, total, page, pages: Math.ceil(total / limit) })
})

// GET /api/govt-jobs/:id
router.get('/:id', async (req: Request, res: Response) => {
  const job = await GovtJob.findById(req.params.id)
  if (!job) {
    res.status(404).json({ detail: 'Job not found.' })
    return
  }
  res.json(job)
})

export default router
