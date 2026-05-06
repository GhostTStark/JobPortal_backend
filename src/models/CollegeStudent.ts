import mongoose, { Schema, Document, Types } from 'mongoose'

export interface ICollegeStudent extends Document {
  collegeId: Types.ObjectId
  name: string
  email: string
  rollNumber?: string
  department?: string
  graduationYear?: number
  cgpa?: number
  skills: string[]
  atsScore?: number
  isPlaced: boolean
  placedCompany?: string
  placedPackageLPA?: number
  createdAt: Date
  updatedAt: Date
}

const CollegeStudentSchema = new Schema<ICollegeStudent>(
  {
    collegeId: { type: Schema.Types.ObjectId, ref: 'CollegeProfile', required: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    rollNumber: String,
    department: String,
    graduationYear: Number,
    cgpa: Number,
    skills: [String],
    atsScore: Number,
    isPlaced: { type: Boolean, default: false },
    placedCompany: String,
    placedPackageLPA: Number,
  },
  { timestamps: true }
)

CollegeStudentSchema.index({ collegeId: 1 })
CollegeStudentSchema.index({ collegeId: 1, email: 1 }, { unique: true })

export const CollegeStudent =
  (mongoose.models['CollegeStudent'] as mongoose.Model<ICollegeStudent>) ||
  mongoose.model<ICollegeStudent>('CollegeStudent', CollegeStudentSchema)
