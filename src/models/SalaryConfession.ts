import mongoose, { Schema, Document, Types } from 'mongoose'

export interface ISalaryConfession extends Document {
  role: string
  company: string
  location: string
  experience: number
  salary: number
  totalComp?: number
  currency: string
  gender?: string
  education?: string
  comment?: string
  upvotes: number
  upvotedBy: Types.ObjectId[]
  isVerified: boolean
  createdAt: Date
}

const SalaryConfessionSchema = new Schema<ISalaryConfession>(
  {
    role: { type: String, required: true },
    company: { type: String, required: true },
    location: { type: String, required: true },
    experience: { type: Number, required: true },
    salary: { type: Number, required: true },
    totalComp: Number,
    currency: { type: String, default: 'INR' },
    gender: String,
    education: String,
    comment: { type: String, maxlength: 500 },
    upvotes: { type: Number, default: 0 },
    upvotedBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    isVerified: { type: Boolean, default: false },
  },
  { timestamps: true }
)

SalaryConfessionSchema.index({ role: 1, company: 1, location: 1 })

export const SalaryConfession = (mongoose.models['SalaryConfession'] as mongoose.Model<ISalaryConfession>) ||
  mongoose.model<ISalaryConfession>('SalaryConfession', SalaryConfessionSchema)
