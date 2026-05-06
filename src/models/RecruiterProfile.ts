import mongoose, { Schema, Document, Types } from 'mongoose'

export type RecruiterPlan = 'trial' | 'starter' | 'growth' | 'enterprise'

export interface IRecruiterProfile extends Document {
  userId: Types.ObjectId
  company: string
  designation: string
  phone?: string
  website?: string
  industry: string
  plan: RecruiterPlan
  searchCreditsUsed: number
  contactUnlocks: Types.ObjectId[]     // candidate userIds unlocked
  shortlisted: Types.ObjectId[]        // candidate userIds saved
  razorpaySubscriptionId?: string
  trialEndsAt: Date
  isVerified: boolean
  createdAt: Date
  updatedAt: Date
}

const RecruiterProfileSchema = new Schema<IRecruiterProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    company: { type: String, required: true },
    designation: { type: String, required: true },
    phone: String,
    website: String,
    industry: { type: String, required: true },
    plan: { type: String, enum: ['trial', 'starter', 'growth', 'enterprise'], default: 'trial' },
    searchCreditsUsed: { type: Number, default: 0 },
    contactUnlocks: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    shortlisted: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    razorpaySubscriptionId: String,
    trialEndsAt: { type: Date, default: () => new Date(Date.now() + 14 * 24 * 60 * 60 * 1000) },
    isVerified: { type: Boolean, default: false },
  },
  { timestamps: true }
)

RecruiterProfileSchema.index({ company: 'text', industry: 1 })

export const RecruiterProfile = (mongoose.models['RecruiterProfile'] as mongoose.Model<IRecruiterProfile>) ||
  mongoose.model<IRecruiterProfile>('RecruiterProfile', RecruiterProfileSchema)
