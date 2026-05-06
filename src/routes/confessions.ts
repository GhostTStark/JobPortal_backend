import { Router, Request, Response } from 'express'
import { z } from 'zod'
import { SalaryConfession } from '../models/SalaryConfession'
import { authenticate, authenticateOptional } from '../middleware/auth'
import { AuthRequest } from '../types'

const router = Router()

const CreateSchema = z.object({
  role: z.string().min(1).max(100),
  company: z.string().min(1).max(100),
  location: z.string().min(1).max(100),
  experience: z.number().min(0).max(40),
  salary: z.number().int().positive(),
  total_comp: z.number().optional(),
  gender: z.string().optional(),
  education: z.string().optional(),
  comment: z.string().max(500).optional(),
})

const FilterSchema = z.object({
  role: z.string().optional(),
  company: z.string().optional(),
  location: z.string().optional(),
  sort: z.enum(['recent', 'salary', 'upvotes']).default('recent'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

// GET /api/confessions
router.get('/', async (req: Request, res: Response) => {
  const parsed = FilterSchema.safeParse(req.query)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { role, company, location, sort, page, limit } = parsed.data
  const filter: Record<string, unknown> = {}
  if (role) filter.role = { $regex: role, $options: 'i' }
  if (company) filter.company = { $regex: company, $options: 'i' }
  if (location) filter.location = { $regex: location, $options: 'i' }

  const sortMap = {
    recent: { createdAt: -1 },
    salary: { salary: -1 },
    upvotes: { upvotes: -1 },
  }

  const [docs, total] = await Promise.all([
    SalaryConfession.find(filter)
      .sort(sortMap[sort] as Record<string, 1 | -1>)
      .skip((page - 1) * limit)
      .limit(limit)
      .select('-upvotedBy'),
    SalaryConfession.countDocuments(filter),
  ])

  res.json({ confessions: docs, total, page, pages: Math.ceil(total / limit) })
})

// POST /api/confessions
router.post('/', async (req: Request, res: Response) => {
  const parsed = CreateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const d = parsed.data
  const doc = await SalaryConfession.create({
    role: d.role,
    company: d.company,
    location: d.location,
    experience: d.experience,
    salary: d.salary,
    totalComp: d.total_comp,
    gender: d.gender,
    education: d.education,
    comment: d.comment,
  })

  res.status(201).json(doc)
})

// POST /api/confessions/:id/upvote
router.post('/:id/upvote', authenticateOptional, async (req: AuthRequest, res: Response) => {
  const doc = await SalaryConfession.findById(req.params.id)
  if (!doc) {
    res.status(404).json({ detail: 'Not found.' })
    return
  }

  const userId = req.user?.sub
  if (userId) {
    const alreadyVoted = doc.upvotedBy.some(id => id.toString() === userId)
    if (alreadyVoted) {
      res.status(409).json({ detail: 'Already upvoted.' })
      return
    }
    doc.upvotedBy.push(userId as unknown as import('mongoose').Types.ObjectId)
  }

  doc.upvotes += 1
  await doc.save()
  res.json({ upvotes: doc.upvotes })
})

// GET /api/confessions/stats
router.get('/stats', async (_req: Request, res: Response) => {
  const [total, topCompanies] = await Promise.all([
    SalaryConfession.countDocuments(),
    SalaryConfession.aggregate([
      { $group: { _id: '$company', count: { $sum: 1 }, avgSalary: { $avg: '$salary' } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
    ]),
  ])
  res.json({ total, topCompanies })
})

export default router
