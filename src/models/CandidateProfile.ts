import mongoose, { Schema, Document, Types } from 'mongoose'

// Denormalized searchable candidate profile — rebuilt whenever resume is scored
export interface ICandidateProfile extends Document {
  userId: Types.ObjectId
  resumeId: Types.ObjectId
  visibleToRecruiters: boolean
  name?: string                      // from User.name
  location?: string
  skills: string[]
  atsScore: number
  healthScore?: number
  careerLevel?: string               // from health scorer
  topRole?: string                   // best-fit role from health scorer
  yearsOfExperience?: number         // AI-extracted
  education?: string
  expectedSalaryLPA?: number
  createdAt: Date
  updatedAt: Date
}

const CandidateProfileSchema = new Schema<ICandidateProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    resumeId: { type: Schema.Types.ObjectId, ref: 'Resume', required: true },
    visibleToRecruiters: { type: Boolean, default: false },
    name: String,
    location: String,
    skills: [String],
    atsScore: { type: Number, default: 0 },
    healthScore: Number,
    careerLevel: String,
    topRole: String,
    yearsOfExperience: Number,
    education: String,
    expectedSalaryLPA: Number,
  },
  { timestamps: true }
)

CandidateProfileSchema.index({ visibleToRecruiters: 1, atsScore: -1 })
CandidateProfileSchema.index({ skills: 1 })
CandidateProfileSchema.index({ location: 1 })

export const CandidateProfile = (mongoose.models['CandidateProfile'] as mongoose.Model<ICandidateProfile>) ||
  mongoose.model<ICandidateProfile>('CandidateProfile', CandidateProfileSchema)
