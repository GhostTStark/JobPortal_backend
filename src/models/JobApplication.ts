import mongoose, { Schema, Document, Types } from 'mongoose'

export type AppStatus = 'saved' | 'applied' | 'interview' | 'offer' | 'rejected' | 'withdrawn'

export interface IJobApplication extends Document {
  userId: Types.ObjectId
  company: string
  role: string
  location?: string
  salaryMin?: number
  salaryMax?: number
  status: AppStatus
  appliedDate?: Date
  nextStep?: string
  nextStepDate?: Date
  notes?: string
  jobUrl?: string
  source?: string
  createdAt: Date
  updatedAt: Date
}

const JobApplicationSchema = new Schema<IJobApplication>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    company: { type: String, required: true },
    role: { type: String, required: true },
    location: String,
    salaryMin: Number,
    salaryMax: Number,
    status: {
      type: String,
      enum: ['saved', 'applied', 'interview', 'offer', 'rejected', 'withdrawn'],
      default: 'saved',
    },
    appliedDate: Date,
    nextStep: String,
    nextStepDate: Date,
    notes: String,
    jobUrl: String,
    source: { type: String, default: 'manual' },
  },
  { timestamps: true }
)

export const JobApplication = (mongoose.models['JobApplication'] as mongoose.Model<IJobApplication>) ||
  mongoose.model<IJobApplication>('JobApplication', JobApplicationSchema)
