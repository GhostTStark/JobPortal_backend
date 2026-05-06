import { Router, Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { User } from '../models/User'
import { env } from '../config/env'
import { authenticate } from '../middleware/auth'
import { AuthRequest } from '../types'

const router = Router()

const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().max(255).optional(),
  role: z.enum(['candidate', 'business', 'college']).default('candidate'),
  userType: z.enum(['student', 'fresher', 'experienced']).optional(),
})

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

function signToken(userId: string, email: string, role: string): string {
  return jwt.sign({ sub: userId, email, role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as unknown as number,
  })
}

function userOut(user: { _id: unknown; email: string; name?: string; isPro: boolean; role: string; userType?: string; createdAt: Date }) {
  return {
    id: user._id,
    email: user.email,
    name: user.name ?? null,
    is_pro: user.isPro,
    role: user.role,
    userType: user.userType ?? null,
    created_at: user.createdAt,
  }
}

// POST /api/auth/register
router.post('/register', async (req: Request, res: Response) => {
  const parsed = RegisterSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors })
    return
  }

  const { email, password, name, role, userType } = parsed.data

  const existing = await User.findOne({ email })
  if (existing) {
    res.status(409).json({ detail: 'An account with this email already exists.' })
    return
  }

  const passwordHash = await bcrypt.hash(password, 12)
  const user = await User.create({ email, name, passwordHash, role, userType })

  res.status(201).json({ access_token: signToken(String(user._id), user.email, user.role), user: userOut(user) })
})

// POST /api/auth/login
router.post('/login', async (req: Request, res: Response) => {
  const parsed = LoginSchema.safeParse(req.body)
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

  const valid = await bcrypt.compare(password, user.passwordHash)
  if (!valid) {
    res.status(401).json({ detail: 'Invalid email or password.' })
    return
  }

  res.json({ access_token: signToken(String(user._id), user.email, user.role), user: userOut(user) })
})

// GET /api/auth/me
router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub)
  if (!user) {
    res.status(404).json({ detail: 'User not found.' })
    return
  }
  res.json({ user: userOut(user) })
})

export default router
