import mongoose, { Schema, Document, Types } from 'mongoose'

export type PipelineStage = 'screening' | 'interview' | 'offer' | 'hired' | 'rejected'

export interface IRecruiterPipeline extends Document {
  recruiterId: Types.ObjectId
  candidateId: Types.ObjectId
  candidateName?: string
  jobId?: Types.ObjectId
  jobTitle?: string
  stage: PipelineStage
  notes?: string
  createdAt: Date
  updatedAt: Date
}

const RecruiterPipelineSchema = new Schema<IRecruiterPipeline>(
  {
    recruiterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    candidateId: { type: Schema.Types.ObjectId, ref: 'CandidateProfile', required: true },
    candidateName: String,
    jobId: { type: Schema.Types.ObjectId, ref: 'Job' },
    jobTitle: String,
    stage: {
      type: String,
      enum: ['screening', 'interview', 'offer', 'hired', 'rejected'],
      default: 'screening',
    },
    notes: String,
  },
  { timestamps: true }
)

RecruiterPipelineSchema.index({ recruiterId: 1, stage: 1 })
RecruiterPipelineSchema.index({ recruiterId: 1, candidateId: 1 }, { unique: true })

export const RecruiterPipeline =
  (mongoose.models['RecruiterPipeline'] as mongoose.Model<IRecruiterPipeline>) ||
  mongoose.model<IRecruiterPipeline>('RecruiterPipeline', RecruiterPipelineSchema)
