import mongoose, { Schema, Document } from 'mongoose'

export interface IUser extends Document {
  email: string
  name?: string
  passwordHash: string
  isActive: boolean
  isPro: boolean
  role: 'candidate' | 'business' | 'college'
  userType?: 'student' | 'fresher' | 'experienced'
  candidatePlan: 'free' | 'pro' | 'premium'
  planExpiresAt?: Date
  createdAt: Date
  updatedAt: Date
}

const UserSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, trim: true },
    passwordHash: { type: String, required: true },
    isActive: { type: Boolean, default: true },
    isPro: { type: Boolean, default: false },
    role: { type: String, enum: ['candidate', 'business', 'college'], default: 'candidate' },
    userType: { type: String, enum: ['student', 'fresher', 'experienced'] },
    candidatePlan: { type: String, enum: ['free', 'pro', 'premium'], default: 'free' },
    planExpiresAt: { type: Date },
  },
  { timestamps: true }
)

export const User = (mongoose.models['User'] as mongoose.Model<IUser>) ||
  mongoose.model<IUser>('User', UserSchema)
