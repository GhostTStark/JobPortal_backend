import { Router, Response } from 'express'
import Razorpay from 'razorpay'
import crypto from 'crypto'
import { z } from 'zod'
import { Resume } from '../models/Resume'
import { Payment } from '../models/Payment'
import { User } from '../models/User'
import { env } from '../config/env'
import { authenticate } from '../middleware/auth'
import { AuthRequest } from '../types'
import { getUsageStatus } from '../services/planLimits'

const router = Router()

function getRazorpay(): Razorpay {
  return new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET })
}

const CreateOrderSchema = z.object({
  amount: z.number().int().positive(),
  resume_id: z.string().min(1),
  feature: z.string().min(1),
})

const VerifySchema = z.object({
  payment_id: z.string(),
  order_id: z.string(),
  signature: z.string(),
  resume_id: z.string().min(1),
})

// POST /api/payment/create-order
router.post('/create-order', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = CreateOrderSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { amount, resume_id, feature } = parsed.data

  const resume = await Resume.findById(resume_id)
  if (!resume) {
    res.status(404).json({ detail: 'Resume not found.' })
    return
  }

  const existing = await Payment.findOne({
    userId: req.user!.sub,
    resumeId: resume_id,
    feature,
    status: 'completed',
  })
  if (existing) {
    res.status(409).json({ detail: `Feature '${feature}' is already unlocked for this resume.` })
    return
  }

  const rz = getRazorpay()
  const order = await rz.orders.create({
    amount,
    currency: 'INR',
    receipt: `rz_${crypto.randomBytes(6).toString('hex')}`,
    notes: { resume_id, feature, user_id: req.user!.sub },
  })

  await Payment.create({
    userId: req.user!.sub,
    resumeId: resume_id,
    razorpayOrderId: order.id,
    amount,
    status: 'pending',
    feature,
  })

  res.json({ order_id: order.id, amount: order.amount, currency: order.currency })
})

// POST /api/payment/verify
router.post('/verify', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = VerifySchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { payment_id, order_id, signature, resume_id } = parsed.data

  const payment = await Payment.findOne({ razorpayOrderId: order_id, userId: req.user!.sub })
  if (!payment) {
    res.status(404).json({ detail: 'Payment record not found.' })
    return
  }

  const body = `${order_id}|${payment_id}`
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update(body)
    .digest('hex')

  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) {
    await Payment.findByIdAndUpdate(payment._id, { status: 'failed' })
    res.status(400).json({ detail: 'Invalid payment signature. Verification failed.' })
    return
  }

  await Payment.findByIdAndUpdate(payment._id, { status: 'completed', razorpayPaymentId: payment_id })

  res.json({ success: true, feature_unlocked: payment.feature })
})

// GET /api/payment/history
router.get('/history', authenticate, async (req: AuthRequest, res: Response) => {
  const payments = await Payment.find({ userId: req.user!.sub })
    .sort({ createdAt: -1 })
    .select('_id amount status feature createdAt razorpayPaymentId')

  res.json(payments.map(p => ({
    id: p._id,
    amount: p.amount,
    status: p.status,
    feature: p.feature,
    payment_id: p.razorpayPaymentId,
    created_at: p.createdAt,
  })))
})

// ── Plan subscription endpoints ──────────────────────────────────────────────

const SubscribeSchema = z.object({
  plan: z.enum(['pro', 'premium']),
  billing: z.enum(['monthly', 'annual']),
})

const PLAN_PRICES: Record<string, Record<string, number>> = {
  pro: { monthly: 29900, annual: 209900 },
  premium: { monthly: 59900, annual: 419900 },
}

// POST /api/payment/plan/subscribe
router.post('/plan/subscribe', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = SubscribeSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { plan, billing } = parsed.data
  const amount = PLAN_PRICES[plan][billing]

  const rz = getRazorpay()
  const order = await rz.orders.create({
    amount,
    currency: 'INR',
    receipt: `plan_${crypto.randomBytes(6).toString('hex')}`,
    notes: { plan, billing, user_id: req.user!.sub },
  })

  res.json({
    order_id: order.id,
    amount: order.amount,
    currency: order.currency,
    plan,
    billing,
    key_id: env.RAZORPAY_KEY_ID,
  })
})

const PlanVerifySchema = z.object({
  payment_id: z.string(),
  order_id: z.string(),
  signature: z.string(),
  plan: z.enum(['pro', 'premium']),
  billing: z.enum(['monthly', 'annual']),
})

// POST /api/payment/plan/verify
router.post('/plan/verify', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = PlanVerifySchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { payment_id, order_id, signature, plan, billing } = parsed.data

  const body = `${order_id}|${payment_id}`
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update(body)
    .digest('hex')

  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) {
    res.status(400).json({ detail: 'Invalid payment signature. Verification failed.' })
    return
  }

  const now = new Date()
  const planExpiresAt = billing === 'annual'
    ? new Date(now.getTime() + 366 * 24 * 60 * 60 * 1000)
    : new Date(now.getTime() + 31 * 24 * 60 * 60 * 1000)

  await User.findByIdAndUpdate(req.user!.sub, {
    candidatePlan: plan,
    planExpiresAt,
    isPro: true,
  })

  res.json({ success: true, plan, expires_at: planExpiresAt })
})

// GET /api/payment/plan/status
router.get('/plan/status', authenticate, async (req: AuthRequest, res: Response) => {
  const status = await getUsageStatus(req.user!.sub)

  const user = await User.findById(req.user!.sub).select('candidatePlan planExpiresAt')
  let planPrice = 0
  let daysRemaining = 0

  if (user && status.plan !== 'free') {
    if (status.planExpiresAt) {
      const diff = new Date(status.planExpiresAt).getTime() - Date.now()
      daysRemaining = Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)))
    }
    // We can't know if monthly/annual from just the plan, so omit price lookup here
    planPrice = 0
  }

  res.json({ ...status, planPrice, daysRemaining })
})

// ── Add-on purchase endpoint ─────────────────────────────────────────────────

const ADDON_PRICES: Record<string, number> = {
  resume_rebuild: 14900,
  resume_rebuild_3pack: 34900,
  mock_interview: 19900,
  career_plan: 149900,
}

const AddonSchema = z.object({
  addon: z.enum(['resume_rebuild', 'resume_rebuild_3pack', 'mock_interview', 'career_plan']),
})

// POST /api/payment/addon
router.post('/addon', authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = AddonSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { addon } = parsed.data
  const amount = ADDON_PRICES[addon]

  const rz = getRazorpay()
  const order = await rz.orders.create({
    amount,
    currency: 'INR',
    receipt: `addon_${crypto.randomBytes(6).toString('hex')}`,
    notes: { addon, user_id: req.user!.sub },
  })

  // Create a Payment record using userId as resumeId placeholder
  await Payment.create({
    userId: req.user!.sub,
    resumeId: req.user!.sub,
    razorpayOrderId: order.id,
    amount,
    status: 'pending',
    feature: addon,
  })

  res.json({
    order_id: order.id,
    amount: order.amount,
    currency: order.currency,
    addon,
    key_id: env.RAZORPAY_KEY_ID,
  })
})

export default router
