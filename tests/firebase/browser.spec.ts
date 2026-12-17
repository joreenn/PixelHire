import { randomUUID } from 'node:crypto'
import { test, expect, type APIRequestContext } from '@playwright/test'
import { firebaseServices } from '../../server/config.ts'
import { seedFirestore } from '../../scripts/seed-firestore.ts'

const projectId = 'demo-pixelhire'
const authHost = '127.0.0.1:9099'
const firestoreHost = '127.0.0.1:8080'
const email = `browser-${randomUUID()}@example.test`
const initialPassword = 'Emulator-Browser-Password-74!'
const resetPassword = 'Emulator-Browser-Password-85!'

async function readCode(request: APIRequestContext, type: string) {
  let code: string | undefined
  await expect.poll(async () => {
    const response = await request.get(`http://${authHost}/emulator/v1/projects/${projectId}/oobCodes`)
    if (!response.ok()) return false
    const { oobCodes } = await response.json() as { oobCodes: { email: string; requestType: string; oobCode: string }[] }
    code = oobCodes.reverse().find(item => item.email === email && item.requestType === type)?.oobCode
    return Boolean(code)
  }).toBe(true)
  return encodeURIComponent(code!)
}

test.beforeAll(async () => {
  expect(process.env.FIREBASE_PROJECT_ID).toBe(projectId)
  expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBe(authHost)
  expect(process.env.FIRESTORE_EMULATOR_HOST).toBe(firestoreHost)
  await seedFirestore(firebaseServices().db)
})

test.afterAll(async () => {
  if (process.env.FIREBASE_PROJECT_ID !== projectId || process.env.FIREBASE_AUTH_EMULATOR_HOST !== authHost || process.env.FIRESTORE_EMULATOR_HOST !== firestoreHost) return
  const { auth, db } = firebaseServices()
  const account = await auth.getUserByEmail(email).catch(() => null)
  if (account) await Promise.allSettled([auth.deleteUser(account.uid), db.recursiveDelete(db.doc(`users/${account.uid}`))])
  await db.terminate()
})

test('register, verify, update a profile, reset password, and delete a Firebase account', async ({ page, request }) => {
  await page.goto('/register')
  await page.getByLabel('Full name').fill('Browser Friend')
  await page.getByLabel('Email address').fill(email)
  await page.locator('input[name="password"]').fill(initialPassword)
  await page.getByLabel('Confirm password').fill(initialPassword)
  await page.getByRole('button', { name: 'Create Account' }).click()
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toContainText('Check your inbox for a verification link')

  await page.goto(`/auth/action?mode=verifyEmail&oobCode=${await readCode(request, 'VERIFY_EMAIL')}`)
  await page.getByRole('button', { name: 'Verify email', exact: true }).click()
  await expect(page).toHaveURL('/login')
  await page.getByLabel('Email address').fill(email)
  await page.locator('input[name="password"]').fill(initialPassword)
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page).toHaveURL('/dashboard')
  await page.getByRole('link', { name: 'Profile', exact: true }).click()
  await expect(page.getByLabel('Full name')).toHaveValue('Browser Friend')
  await page.getByLabel('Full name').fill('Updated Friend')
  await page.getByRole('button', { name: 'Save profile' }).click()
  await expect(page.getByRole('status')).toContainText('Profile saved')
  await page.reload()
  await expect(page.getByLabel('Full name')).toHaveValue('Updated Friend')

  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('link', { name: 'Forgot your password?' }).click()
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Send Reset Link' }).click()
  await expect(page.getByRole('status')).toContainText('password reset link')
  await page.goto(`/auth/action?mode=resetPassword&oobCode=${await readCode(request, 'PASSWORD_RESET')}`)
  await page.locator('input[name="password"]').fill(resetPassword)
  await page.getByLabel('Confirm password').fill(resetPassword)
  await page.getByRole('button', { name: 'Update Password' }).click()
  await expect(page).toHaveURL('/login')
  await page.getByLabel('Email address').fill(email)
  await page.locator('input[name="password"]').fill(resetPassword)
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page).toHaveURL('/dashboard')

  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Delete account', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' })
  await dialog.getByLabel('Current password').fill(resetPassword)
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE')
  await dialog.getByRole('button', { name: 'Delete account', exact: true }).click()
  await expect(page).toHaveURL('/login')
  await expect(firebaseServices().auth.getUserByEmail(email)).rejects.toMatchObject({ code: 'auth/user-not-found' })
})
