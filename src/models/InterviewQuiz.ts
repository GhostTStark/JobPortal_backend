import mongoose, { Schema, Document } from 'mongoose'

export interface IInterviewQuiz extends Document {
  domain: string
  difficulty: 'easy' | 'medium' | 'hard'
  question: string
  options: string[]
  correctAnswer: number
  explanation: string
  dateKey: string
  createdAt: Date
}

const InterviewQuizSchema = new Schema<IInterviewQuiz>(
  {
    domain: { type: String, required: true },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
    question: { type: String, required: true },
    options: [String],
    correctAnswer: { type: Number, required: true },
    explanation: { type: String, required: true },
    dateKey: { type: String, required: true },
  },
  { timestamps: true }
)

InterviewQuizSchema.index({ domain: 1, dateKey: 1 }, { unique: true })

export const InterviewQuiz = (mongoose.models['InterviewQuiz'] as mongoose.Model<IInterviewQuiz>) ||
  mongoose.model<IInterviewQuiz>('InterviewQuiz', InterviewQuizSchema)
