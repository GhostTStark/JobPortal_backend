import { Router, Request, Response } from 'express'
import { getMarketPulse } from '../services/marketPulseService'

const router = Router()

// GET /api/market-pulse
router.get('/', async (_req: Request, res: Response) => {
  const data = await getMarketPulse()
  res.json(data)
})

export default router
