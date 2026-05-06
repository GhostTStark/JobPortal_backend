import { Router, Response } from 'express'
import { authenticate } from '../middleware/auth'
import { CandidateProfile } from '../models/CandidateProfile'
import { AuthRequest } from '../types'

const router = Router()

// GET /api/candidate/visibility — get current visibility status
router.get('/visibility', authenticate, async (req: AuthRequest, res: Response) => {
  const profile = await CandidateProfile.findOne({ userId: req.user!.sub }).select('visibleToRecruiters')
  if (!profile) {
    res.json({ visibleToRecruiters: false, hasProfile: false })
    return
  }
  res.json({ visibleToRecruiters: profile.visibleToRecruiters, hasProfile: true })
})

// PATCH /api/candidate/visibility — toggle recruiter visibility
router.patch('/visibility', authenticate, async (req: AuthRequest, res: Response) => {
  const { visible } = req.body as { visible: boolean }
  if (typeof visible !== 'boolean') {
    res.status(422).json({ detail: 'visible must be a boolean.' })
    return
  }

  const profile = await CandidateProfile.findOneAndUpdate(
    { userId: req.user!.sub },
    { visibleToRecruiters: visible },
    { new: true }
  )

  if (!profile) {
    res.status(404).json({ detail: 'No candidate profile found. Please run Health Score first.' })
    return
  }

  res.json({ visibleToRecruiters: profile.visibleToRecruiters })
})

export default router
