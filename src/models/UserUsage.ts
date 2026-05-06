import mongoose, { Schema, Document, Types } from 'mongoose'

export interface IUserUsage extends Document {
  userId: Types.ObjectId
  month: string
  atsScans: number
  healthScores: number
  jobMatches: number
  roastCount: number
  scamChecks: number
  salaryLookups: number
  skillGapReports: number
  resumeRebuilds: number
  createdAt: Date
  updatedAt: Date
}

const UserUsageSchema = new Schema<IUserUsage>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: String, required: true },
    atsScans: { type: Number, default: 0 },
    healthScores: { type: Number, default: 0 },
    jobMatches: { type: Number, default: 0 },
    roastCount: { type: Number, default: 0 },
    scamChecks: { type: Number, default: 0 },
    salaryLookups: { type: Number, default: 0 },
    skillGapReports: { type: Number, default: 0 },
    resumeRebuilds: { type: Number, default: 0 },
  },
  { timestamps: true }
)

UserUsageSchema.index({ userId: 1, month: 1 }, { unique: true })

export const UserUsage = (mongoose.models['UserUsage'] as mongoose.Model<IUserUsage>) ||
  mongoose.model<IUserUsage>('UserUsage', UserUsageSchema)
