import mongoose, { Schema, Document } from 'mongoose'

export interface IGovtJob extends Document {
  title: string
  organization: string
  department: string
  category: string
  vacancies: number
  salaryMin: number
  salaryMax: number
  payScale: string
  eligibility: string
  lastDate: Date
  state: string
  applyUrl?: string
  notificationUrl?: string
  isActive: boolean
  createdAt: Date
}

const GovtJobSchema = new Schema<IGovtJob>(
  {
    title: { type: String, required: true },
    organization: { type: String, required: true },
    department: { type: String, required: true },
    category: { type: String, required: true },
    vacancies: { type: Number, default: 1 },
    salaryMin: { type: Number, required: true },
    salaryMax: { type: Number, required: true },
    payScale: String,
    eligibility: { type: String, required: true },
    lastDate: { type: Date, required: true },
    state: { type: String, default: 'Central' },
    applyUrl: String,
    notificationUrl: String,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
)

GovtJobSchema.index({ category: 1, state: 1, isActive: 1 })
GovtJobSchema.index({ lastDate: 1 })

export const GovtJob = (mongoose.models['GovtJob'] as mongoose.Model<IGovtJob>) ||
  mongoose.model<IGovtJob>('GovtJob', GovtJobSchema)
