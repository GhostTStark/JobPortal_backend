import { env } from './config/env'
import app from './app'
import { connectDB } from './db/mongoose'

async function main() {
  await connectDB()
  console.log('✅ MongoDB connected')

  const server = app.listen(env.PORT, () => {
    console.log(`🚀 RozgarAI backend running at http://localhost:${env.PORT}`)
    console.log(`   ENV: ${env.NODE_ENV}`)
  })

  // Graceful shutdown
  const shutdown = (signal: string) => {
    console.log(`\n${signal} received — shutting down gracefully`)
    server.close(() => {
      console.log('HTTP server closed')
      process.exit(0)
    })
    setTimeout(() => process.exit(1), 10_000)
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

main().catch((err) => {
  console.error('❌ Failed to start server:', err)
  process.exit(1)
})
