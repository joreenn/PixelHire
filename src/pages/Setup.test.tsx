// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { defaultProfile, defaultSettings } from '../../shared/account'
import { careerFields, jobPositions } from '../../shared/catalog'
import { interviewConfigSchema } from '../../shared/contracts'
import Setup from './Setup'

const { request, loadPreferences } = vi.hoisted(() => ({ request: vi.fn(), loadPreferences: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({ ...await importOriginal<typeof import('../lib/api')>(), api: request }))
vi.mock('../lib/session', () => ({ useSession: () => ({ aiAvailable: false, preview: false }) }))
vi.mock('../lib/preferences', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/preferences')>(), loadAccountPreferences: loadPreferences,
}))
vi.mock('../interview/DeviceTest', () => ({ DeviceTest: () => null }))

const engineering = careerFields.find(field => field.name === 'Engineering')!
const nursing = jobPositions.find(position => position.name === 'Registered Nurse')!
const civilEngineer = jobPositions.find(position => position.name === 'Civil Engineer')!

function openSetup() {
  request.mockImplementation(async (path: string) =>
    path === '/careers' ? [engineering] : jobPositions.filter(position => path.includes(position.careerFieldId)))
  const account = {
    profile: { ...defaultProfile('Candidate'), preferred_career_field_id: nursing.careerFieldId,
      preferred_job_position_id: nursing.id, preferred_specialization: 'Pediatrics' },
    settings: { ...defaultSettings, preferred_difficulty: 'beginner' as const, voice_enabled: false, camera_enabled: true },
  }
  let finish!: (value: typeof account) => void
  loadPreferences.mockReturnValue(new Promise<typeof account>(resolve => { finish = resolve }))
  render(<MemoryRouter><Setup/></MemoryRouter>)
  return () => act(async () => { finish(account) })
}

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.resetAllMocks()
})

it('keeps the selected career and does not copy an unrelated saved position into it', async () => {
  const finish = openSetup()
  fireEvent.click(await screen.findByRole('button', { name: /^Engineering/ }))
  await screen.findByRole('option', { name: 'Civil Engineer' })
  await finish()
  expect(loadPreferences).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: /^Engineering/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByLabelText(/^Job position/)).toHaveValue('')
})

it('applies late preferences only to untouched format and device fields', async () => {
  const finish = openSetup()
  fireEvent.click(await screen.findByRole('button', { name: /^Engineering/ }))
  await screen.findByRole('option', { name: 'Civil Engineer' })
  fireEvent.change(screen.getByLabelText(/^Job position/), { target: { value: civilEngineer.id } })
  const next = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  next()
  fireEvent.change(screen.getByLabelText('Difficulty'), { target: { value: 'advanced' } })
  next()
  next()
  const voice = screen.getByRole('checkbox', { name: 'Voice playback' })
  fireEvent.click(voice)
  fireEvent.click(voice)
  await finish()
  expect(voice).toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'Start with a camera preview' })).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Format' }))
  await waitFor(() => expect(screen.getByLabelText('Difficulty')).toHaveValue('advanced'))
})

it('loads suggested practice from the saved report with fresh consent and basic mode', async () => {
  const sourceId = 'ff74250c-8b2e-4714-b801-a72f9a77e228'
  const config = interviewConfigSchema.parse({
    customCareer: 'Museum', customPosition: 'Exhibit Registrar', interviewType: 'mixed', mode: 'ai', consent: true,
  })
  request.mockImplementation(async (path: string) => {
    if (path === '/careers') return [engineering]
    if (path === '/interviews/start') return { session: { id: sourceId } }
    return {
      session: { id: sourceId, config },
      evaluation: { status: 'completed', coverage: ['communication', 'knowledge'], categoryScores: { communication: 90, knowledge: 60 } },
    }
  })
  render(<MemoryRouter initialEntries={[`/interview/setup?from=${sourceId}&suggested=1`]}><Setup/></MemoryRouter>)

  expect(await screen.findByLabelText('Custom job position')).toHaveValue(config.customPosition)
  const next = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  next()
  expect(screen.getByLabelText('Interview type')).toHaveValue('technical')
  next()
  next()
  next()
  fireEvent.click(screen.getByRole('button', { name: 'Start Interview' }))
  expect(request).toHaveBeenCalledWith('/interviews/start', expect.objectContaining({
    body: expect.objectContaining({ interviewType: 'technical', mode: 'basic', consent: false }),
  }))
})
