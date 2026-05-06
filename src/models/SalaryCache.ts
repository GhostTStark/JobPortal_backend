import mongoose, { Schema, Document } from 'mongoose'
import { SalaryIntelligence } from '../types'

export interface ISalaryCache extends Document {
  cacheKey: string
  data: SalaryIntelligence
  createdAt: Date
}

const SalaryCacheSchema = new Schema<ISalaryCache>(
  {
    cacheKey: { type: String, required: true, unique: true },
    data: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
)

// Auto-expire after 7 days
SalaryCacheSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 7 })

export const SalaryCache = (mongoose.models['SalaryCache'] as mongoose.Model<ISalaryCache>) ||
  mongoose.model<ISalaryCache>('SalaryCache', SalaryCacheSchema)
