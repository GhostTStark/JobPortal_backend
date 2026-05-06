import mongoose from 'mongoose'
import { env } from '../config/env'

let connected = false

export async function connectDB(): Promise<void> {
  if (connected) return
  await mongoose.connect(env.MONGODB_URI)
  connected = true
}
