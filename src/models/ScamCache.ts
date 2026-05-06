import mongoose, { Schema, Document } from 'mongoose'
import { ScamCheckResult } from '../types'

export interface IScamCache extends Document {
  cacheKey: string
  data: ScamCheckResult
  createdAt: Date
}

const ScamCacheSchema = new Schema<IScamCache>(
  {
    cacheKey: { type: String, required: true, unique: true },
    data: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
)

// Auto-expire after 30 days
ScamCacheSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 })

export const ScamCache = (mongoose.models['ScamCache'] as mongoose.Model<IScamCache>) ||
  mongoose.model<IScamCache>('ScamCache', ScamCacheSchema)
