import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { env } from './config/env'

import authRoutes from './routes/auth'
import businessAuthRoutes from './routes/business'
import resumeRoutes from './routes/resume'
import paymentRoutes from './routes/payment'
import scamRoutes from './routes/scam'
import whatsappRoutes from './routes/whatsapp'
import jobRoutes from './routes/jobs'
import salaryRoutes from './routes/salary'
import streakRoutes from './routes/streak'
import skillsGapRoutes from './routes/skillsGap'
import applicationsRoutes from './routes/applications'
import quizRoutes from './routes/quiz'
import confessionsRoutes from './routes/confessions'
import govtJobsRoutes from './routes/govtJobs'
import marketPulseRoutes from './routes/marketPulse'
import collegeRoutes from './routes/college'
import recruiterRoutes from './routes/recruiter'
import candidateRoutes from './routes/candidate'

const app = express()

// Security
app.use(helmet())
app.use(cors({
  origin: [env.FRONTEND_URL, 'http://localhost:3000'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}))

// Rate limiting
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { detail: 'Too many requests, please try again later.' } })
const uploadLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { detail: 'Upload limit reached. Try again in an hour.' } })
const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 500, standardHeaders: true, legacyHeaders: false, message: { detail: 'Too many requests.' } })
app.use('/api/auth', authLimiter)
app.use('/api/business/login', authLimiter)
app.use('/api/business/register', authLimiter)
app.use('/api/college/login', authLimiter)
app.use('/api/college/register', authLimiter)
app.use('/api/resume/upload', uploadLimiter)
app.use('/api', apiLimiter)

// Body parsing — WhatsApp webhook needs urlencoded
app.use('/api/whatsapp', express.urlencoded({ extended: false }))
app.use(express.json({ limit: '10mb' }))

// Routes
app.use('/api/auth', authRoutes)
app.use('/api/resume', resumeRoutes)
app.use('/api/payment', paymentRoutes)
app.use('/api/scam', scamRoutes)
app.use('/api/whatsapp', whatsappRoutes)
app.use('/api/jobs', jobRoutes)
app.use('/api/salary', salaryRoutes)
app.use('/api/streak', streakRoutes)
app.use('/api/skills-gap', skillsGapRoutes)
app.use('/api/applications', applicationsRoutes)
app.use('/api/quiz', quizRoutes)
app.use('/api/confessions', confessionsRoutes)
app.use('/api/govt-jobs', govtJobsRoutes)
app.use('/api/market-pulse', marketPulseRoutes)
app.use('/api/business', businessAuthRoutes)
app.use('/api/college', collegeRoutes)
app.use('/api/recruiter', recruiterRoutes)
app.use('/api/candidate', candidateRoutes)

// Health check — returns DB connection state
app.get('/health', (_req, res) => {
  const mongoose = require('mongoose')
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting']
  res.json({
    status: 'ok',
    db: states[mongoose.connection.readyState] ?? 'unknown',
    uptime: Math.floor(process.uptime()),
    env: process.env.NODE_ENV ?? 'development',
  })
})

// 404
app.use((_req, res) => res.status(404).json({ detail: 'Not found' }))

// Global error handler — never leaks stack traces in production
app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = err.status ?? 500
  const isProd = process.env.NODE_ENV === 'production'
  if (status >= 500) {
    console.error(`[ERROR ${status}]`, err.message, isProd ? '' : err.stack)
  }
  res.status(status).json({
    detail: isProd && status >= 500 ? 'Internal server error' : (err.message || 'Internal server error'),
  })
})

export default app
