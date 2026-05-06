import mongoose, { Schema, Document, Types } from 'mongoose'

export type CollegePlan = 'free' | 'standard' | 'premium'

export interface ICollegeProfile extends Document {
  userId: Types.ObjectId
  institutionName: string
  institutionType: string
  location: string
  affiliationId?: string
  website?: string
  departments: string[]
  studentCount: number
  plan: CollegePlan
  isVerified: boolean
  createdAt: Date
  updatedAt: Date
}

const CollegeProfileSchema = new Schema<ICollegeProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    institutionName: { type: String, required: true, trim: true },
    institutionType: {
      type: String,
      enum: ['engineering', 'medical', 'arts', 'science', 'management', 'polytechnic', 'other'],
      required: true,
    },
    location: { type: String, required: true, trim: true },
    affiliationId: { type: String, trim: true },
    website: { type: String, trim: true },
    departments: { type: [String], default: [] },
    studentCount: { type: Number, default: 0 },
    plan: { type: String, enum: ['free', 'standard', 'premium'], default: 'free' },
    isVerified: { type: Boolean, default: false },
  },
  { timestamps: true }
)

CollegeProfileSchema.index({ institutionName: 'text', location: 1 })

export const CollegeProfile =
  (mongoose.models['CollegeProfile'] as mongoose.Model<ICollegeProfile>) ||
  mongoose.model<ICollegeProfile>('CollegeProfile', CollegeProfileSchema)
