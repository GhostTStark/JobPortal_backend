import mongoose, { Schema, Document, Types } from 'mongoose'

export interface IPayment extends Document {
  userId: Types.ObjectId
  resumeId: Types.ObjectId
  razorpayOrderId?: string
  razorpayPaymentId?: string
  amount: number
  status: string
  feature?: string
  createdAt: Date
}

const PaymentSchema = new Schema<IPayment>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    resumeId: { type: Schema.Types.ObjectId, ref: 'Resume', required: true },
    razorpayOrderId: { type: String, unique: true, sparse: true },
    razorpayPaymentId: String,
    amount: { type: Number, required: true },
    status: { type: String, default: 'pending' },
    feature: String,
  },
  { timestamps: true }
)

export const Payment = (mongoose.models['Payment'] as mongoose.Model<IPayment>) ||
  mongoose.model<IPayment>('Payment', PaymentSchema)
