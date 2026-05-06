import { UserStreak, IUserStreak } from '../models/UserStreak'

function isYesterday(date: Date): boolean {
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  return date.toDateString() === yesterday.toDateString()
}

function isToday(date: Date): boolean {
  return date.toDateString() === new Date().toDateString()
}

export async function getOrCreateStreak(userId: string): Promise<IUserStreak> {
  return UserStreak.findOneAndUpdate(
    { userId },
    { $setOnInsert: { userId, currentStreak: 0, longestStreak: 0, totalDays: 0 } },
    { upsert: true, returnDocument: 'after' }
  ) as Promise<IUserStreak>
}

export async function recordActivity(userId: string): Promise<IUserStreak> {
  const streak = await getOrCreateStreak(userId)

  if (streak.lastActiveDate && isToday(streak.lastActiveDate)) {
    return streak
  }

  const newCurrent = streak.lastActiveDate && isYesterday(streak.lastActiveDate)
    ? streak.currentStreak + 1
    : 1

  const newLongest = Math.max(streak.longestStreak, newCurrent)

  return UserStreak.findOneAndUpdate(
    { userId },
    {
      $set: {
        currentStreak: newCurrent,
        longestStreak: newLongest,
        lastActiveDate: new Date(),
      },
      $inc: { totalDays: 1 },
    },
    { returnDocument: 'after' }
  ) as Promise<IUserStreak>
}
