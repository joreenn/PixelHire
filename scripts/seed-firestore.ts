import { pathToFileURL } from 'node:url'
import type { Firestore } from 'firebase-admin/firestore'
import { firebaseServices } from '../server/config.ts'
import { careerFields, jobPositions } from '../shared/catalog.ts'
import type { BankQuestion } from '../shared/contracts.ts'
import { questionBank } from '../shared/questionBank.ts'

export async function seedFirestore(db: Firestore) {
  const documents = new Map<string, object>([['catalog', { careerFields, jobPositions }]])
  const groups = new Map<string, BankQuestion[]>()
  for (const question of questionBank) {
    const key = `bank-${question.careerFieldId ?? 'general'}`
    const questions = groups.get(key) ?? []
    questions.push({ ...question, expectedAnswerPoints: question.expectedAnswerPoints ?? null })
    groups.set(key, questions)
  }
  for (const [key, questions] of groups) documents.set(key, { questions })

  const batch = db.batch()
  for (const [key, document] of documents) {
    if (Buffer.byteLength(JSON.stringify(document)) > 900_000) {
      throw new Error(`Reference document ${key} exceeds the seed size budget.`)
    }
    batch.set(db.collection('referenceData').doc(key), document)
  }
  await batch.commit()
  return { fields: careerFields.length, positions: jobPositions.length, questions: questionBank.length }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { db } = firebaseServices()
    const counts = await seedFirestore(db)
    console.log(`Seeded ${counts.fields} career fields, ${counts.positions} positions, and ${counts.questions} questions.`)
    await db.terminate()
  } catch {
    console.error('Could not seed Firestore. Check the project, database, and server configuration.')
    process.exitCode = 1
  }
}
