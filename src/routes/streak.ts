import { Router, Response } from 'express'
import { authenticate } from '../middleware/auth'
import { getOrCreateStreak, recordActivity } from '../services/streakService'
import { AuthRequest } from '../types'

const router = Router()

// GET /api/streak
router.get('/', authenticate, async (req: AuthRequest, res: Response) => {
  const streak = await getOrCreateStreak(req.user!.sub)
  res.json(streak)
})

// POST /api/streak/activity
router.post('/activity', authenticate, async (req: AuthRequest, res: Response) => {
  const streak = await recordActivity(req.user!.sub)
  res.json(streak)
})

export default router
