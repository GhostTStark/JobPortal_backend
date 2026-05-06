import mongoose, { Schema, Document, Types } from 'mongoose'

export interface ICampusDrive extends Document {
  title: string
  description?: string
  businessUserId: Types.ObjectId
  companyName: string
  collegeId?: Types.ObjectId
  collegeName?: string
  scheduledDate: Date
  mode: 'online' | 'offline' | 'hybrid'
  requiredSkills: string[]
  eligibility?: string
  salary?: string
  status: 'scheduled' | 'active' | 'completed' | 'cancelled'
  createdAt: Date
  updatedAt: Date
}

const CampusDriveSchema = new Schema<ICampusDrive>(
  {
    title: { type: String, required: true },
    description: String,
    businessUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    companyName: { type: String, required: true },
    collegeId: { type: Schema.Types.ObjectId, ref: 'CollegeProfile' },
    collegeName: String,
    scheduledDate: { type: Date, required: true },
    mode: { type: String, enum: ['online', 'offline', 'hybrid'], default: 'offline' },
    requiredSkills: [String],
    eligibility: String,
    salary: String,
    status: { type: String, enum: ['scheduled', 'active', 'completed', 'cancelled'], default: 'scheduled' },
  },
  { timestamps: true }
)

CampusDriveSchema.index({ businessUserId: 1, status: 1 })
CampusDriveSchema.index({ collegeId: 1, status: 1 })

export const CampusDrive =
  (mongoose.models['CampusDrive'] as mongoose.Model<ICampusDrive>) ||
  mongoose.model<ICampusDrive>('CampusDrive', CampusDriveSchema)
