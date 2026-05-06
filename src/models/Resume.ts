import mongoose, { Schema, Document, Types } from 'mongoose'

export interface IResume extends Document {
  userId?: Types.ObjectId
  fileUrl?: string
  fileName?: string
  rawText?: string
  atsScore?: number
  analysisJson?: Record<string, unknown>
  healthJson?: Record<string, unknown>
  roastJson?: Record<string, unknown>
  rebuiltText?: string
  rebuiltScore?: number
  status: string
  createdAt: Date
  updatedAt: Date
}

const ResumeSchema = new Schema<IResume>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    fileUrl: String,
    fileName: String,
    rawText: String,
    atsScore: Number,
    analysisJson: Schema.Types.Mixed,
    healthJson: Schema.Types.Mixed,
    roastJson: Schema.Types.Mixed,
    rebuiltText: String,
    rebuiltScore: Number,
    status: { type: String, default: 'uploaded' },
  },
  { timestamps: true }
)

export const Resume = (mongoose.models['Resume'] as mongoose.Model<IResume>) ||
  mongoose.model<IResume>('Resume', ResumeSchema)
