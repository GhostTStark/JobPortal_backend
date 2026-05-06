import { Request } from 'express'

export interface AuthPayload {
  sub: string
  email: string
  role?: string
}

export interface AuthRequest extends Request {
  user?: AuthPayload
}

export interface ATSAnalysis {
  score: number
  section_scores: {
    summary: number | null
    experience: number | null
    skills: number | null
    education: number | null
  }
  missing_keywords: string[]
  present_keywords: string[]
  suggestions: string[]
  strengths: string[]
  overall_feedback: string
}

export interface RebuiltResume {
  rebuilt_text: string
  sections: {
    summary: string | null
    experience: string | null
    skills: string | null
    education: string | null
  }
  improvements?: string[]
  new_score?: number
  original_score?: number
}

export interface ScamCheckResult {
  is_scam: boolean
  risk_score: number
  flags: string[]
  advice: string
}

export interface HealthScore {
  overallScore: number
  dimensions: {
    completeness: number
    impact: number
    clarity: number
    keywords: number
    formatting: number
  }
  redFlags: string[]
  quickWins: string[]
  careerLevel: string
  topRole: string
  readinessScore: number
}

export interface JobMatchResult {
  title: string
  company: string
  location: string
  jobType: string
  salaryMin?: number
  salaryMax?: number
  matchScore: number
  matchedSkills: string[]
  missingSkills: string[]
  whyMatch: string
  applyUrl?: string
  postedAt?: string
}

export interface SalaryIntelligence {
  role: string
  location: string
  experience: number
  salaryP25: number
  salaryMedian: number
  salaryP75: number
  topPayingCompanies: string[]
  skillPremiums: { skill: string; premium: number }[]
  demandLevel: string
  trend: string
  insight: string
  currency: string
}
