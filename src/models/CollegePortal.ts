import mongoose, { Schema, Document, Types } from 'mongoose'

export interface ICollegePortal extends Document {
  name: string
  city: string
  state: string
  contactEmail: string
  contactName: string
  tier: 'tier1' | 'tier2' | 'tier3'
  studentCount: number
  placementRate?: number
  topRecruiters: string[]
  avgPackage?: number
  highestPackage?: number
  isVerified: boolean
  isActive: boolean
  adminUserId?: Types.ObjectId
  requirements: {
    role: string
    count: number
    skills: string[]
    minCGPA?: number
    branch?: string
  }[]
  createdAt: Date
  updatedAt: Date
}

const CollegePortalSchema = new Schema<ICollegePortal>(
  {
    name: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    contactEmail: { type: String, required: true },
    contactName: { type: String, required: true },
    tier: { type: String, enum: ['tier1', 'tier2', 'tier3'], default: 'tier2' },
    studentCount: { type: Number, default: 0 },
    placementRate: Number,
    topRecruiters: [String],
    avgPackage: Number,
    highestPackage: Number,
    isVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    adminUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    requirements: [
      {
        role: String,
        count: Number,
        skills: [String],
        minCGPA: Number,
        branch: String,
      },
    ],
  },
  { timestamps: true }
)

export const CollegePortal = (mongoose.models['CollegePortal'] as mongoose.Model<ICollegePortal>) ||
  mongoose.model<ICollegePortal>('CollegePortal', CollegePortalSchema)
