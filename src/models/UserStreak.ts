import mongoose, { Schema, Document, Types } from 'mongoose'

export interface IUserStreak extends Document {
  userId: Types.ObjectId
  currentStreak: number
  longestStreak: number
  lastActiveDate?: Date
  totalDays: number
  createdAt: Date
  updatedAt: Date
}

const UserStreakSchema = new Schema<IUserStreak>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    currentStreak: { type: Number, default: 0 },
    longestStreak: { type: Number, default: 0 },
    lastActiveDate: Date,
    totalDays: { type: Number, default: 0 },
  },
  { timestamps: true }
)

export const UserStreak = (mongoose.models['UserStreak'] as mongoose.Model<IUserStreak>) ||
  mongoose.model<IUserStreak>('UserStreak', UserStreakSchema)
