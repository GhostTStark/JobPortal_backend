import mongoose, { Schema, Document, Types } from 'mongoose'

export interface IJob extends Document {
  title: string
  company: string
  location: string
  jobType: string
  salaryMin?: number
  salaryMax?: number
  description: string
  skills: string[]
  experience: number
  isVerified: boolean
  source: string
  postedBy?: Types.ObjectId
  isActive: boolean
  createdAt: Date
}

const JobSchema = new Schema<IJob>(
  {
    title: { type: String, required: true },
    company: { type: String, required: true },
    location: { type: String, required: true },
    jobType: { type: String, default: 'full-time' },
    salaryMin: Number,
    salaryMax: Number,
    description: { type: String, required: true },
    skills: [String],
    experience: { type: Number, default: 0 },
    isVerified: { type: Boolean, default: false },
    source: { type: String, default: 'manual' },
    postedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
)

export const Job = (mongoose.models['Job'] as mongoose.Model<IJob>) ||
  mongoose.model<IJob>('Job', JobSchema)
