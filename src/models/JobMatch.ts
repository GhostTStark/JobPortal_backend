import mongoose, { Schema, Document, Types } from 'mongoose'

export interface IJobMatch extends Document {
  resumeId: Types.ObjectId
  userId?: Types.ObjectId
  matchedJobs: {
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
  }[]
  createdAt: Date
}

const JobMatchSchema = new Schema<IJobMatch>(
  {
    resumeId: { type: Schema.Types.ObjectId, ref: 'Resume', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    matchedJobs: [
      {
        title: String,
        company: String,
        location: String,
        jobType: String,
        salaryMin: Number,
        salaryMax: Number,
        matchScore: Number,
        matchedSkills: [String],
        missingSkills: [String],
        whyMatch: String,
        applyUrl: String,
        postedAt: String,
      },
    ],
  },
  { timestamps: true }
)

export const JobMatch = (mongoose.models['JobMatch'] as mongoose.Model<IJobMatch>) ||
  mongoose.model<IJobMatch>('JobMatch', JobMatchSchema)
