import { User } from '../models/User'
import { UserUsage } from '../models/UserUsage'

export type PlanFeature =
  | 'atsScans'
  | 'healthScores'
  | 'jobMatches'
  | 'roastCount'
  | 'scamChecks'
  | 'salaryLookups'
  | 'skillGapReports'
  | 'resumeRebuilds'

export const PLAN_LIMITS: Record<string, Record<PlanFeature, number>> = {
  free: {
    atsScans: 3,
    healthScores: 1,
    jobMatches: 4,
    roastCount: 2,
    scamChecks: 10,
    salaryLookups: 1,
    skillGapReports: 1,
    resumeRebuilds: 0,
  },
  pro: {
    atsScans: -1,
    healthScores: -1,
    jobMatches: -1,
    roastCount: -1,
    scamChecks: -1,
    salaryLookups: -1,
    skillGapReports: -1,
    resumeRebuilds: 2,
  },
  premium: {
    atsScans: -1,
    healthScores: -1,
    jobMatches: -1,
    roastCount: -1,
    scamChecks: -1,
    salaryLookups: -1,
    skillGapReports: -1,
    resumeRebuilds: -1,
  },
}

export function getActivePlan(user: { candidatePlan?: string; planExpiresAt?: Date | null }): string {
  const plan = user.candidatePlan ?? 'free'
  if (plan === 'free') return 'free'
  if (!user.planExpiresAt) return 'free'
  if (new Date() > new Date(user.planExpiresAt)) return 'free'
  return plan
}

export function currentMonth(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export async function checkAndIncrement(
  userId: string,
  feature: PlanFeature
): Promise<{
  allowed: boolean
  plan_required?: 'pro' | 'premium'
  upgrade_required?: boolean
  message?: string
  remaining?: number
}> {
  const user = await User.findById(userId).select('candidatePlan planExpiresAt')
  if (!user) {
    return { allowed: false, message: 'User not found.' }
  }

  const activePlan = getActivePlan(user)
  const limits = PLAN_LIMITS[activePlan] ?? PLAN_LIMITS['free']
  const limit = limits[feature]

  const month = currentMonth()

  if (limit === -1) {
    // Unlimited — increment for analytics and allow
    await UserUsage.findOneAndUpdate(
      { userId: user._id, month },
      { $inc: { [feature]: 1 } },
      { upsert: true, new: true }
    )
    return { allowed: true }
  }

  // Limited — check current usage
  const usageDoc = await UserUsage.findOne({ userId: user._id, month })
  const used = usageDoc ? (usageDoc[feature] as number) : 0

  if (used >= limit) {
    return {
      allowed: false,
      upgrade_required: true,
      plan_required: 'pro',
      message: `You've used all ${limit} free ${feature} for this month. Upgrade to Pro for unlimited access.`,
    }
  }

  // Under limit — increment and allow
  await UserUsage.findOneAndUpdate(
    { userId: user._id, month },
    { $inc: { [feature]: 1 } },
    { upsert: true, new: true }
  )

  return { allowed: true, remaining: limit - used - 1 }
}

export async function getUsageStatus(userId: string): Promise<{
  plan: string
  planExpiresAt: Date | null
  usage: Record<PlanFeature, number>
  limits: Record<PlanFeature, number>
  remaining: Record<PlanFeature, number | 'unlimited'>
}> {
  const user = await User.findById(userId).select('candidatePlan planExpiresAt')
  if (!user) {
    throw new Error('User not found.')
  }

  const activePlan = getActivePlan(user)
  const limits = PLAN_LIMITS[activePlan] ?? PLAN_LIMITS['free']
  const month = currentMonth()

  const usageDoc = await UserUsage.findOne({ userId: user._id, month })

  const features: PlanFeature[] = [
    'atsScans',
    'healthScores',
    'jobMatches',
    'roastCount',
    'scamChecks',
    'salaryLookups',
    'skillGapReports',
    'resumeRebuilds',
  ]

  const usage = {} as Record<PlanFeature, number>
  const remaining = {} as Record<PlanFeature, number | 'unlimited'>

  for (const f of features) {
    usage[f] = usageDoc ? (usageDoc[f] as number) : 0
    const lim = limits[f]
    if (lim === -1) {
      remaining[f] = 'unlimited'
    } else {
      remaining[f] = Math.max(0, lim - usage[f])
    }
  }

  return {
    plan: activePlan,
    planExpiresAt: user.planExpiresAt ?? null,
    usage,
    limits,
    remaining,
  }
}
