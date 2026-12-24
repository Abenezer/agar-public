export interface ScenarioChip {
  id?: string
  label: string
  prompt: string
  followUps?: string[]
}

export const DEFAULT_SCENARIOS: ScenarioChip[] = [
  {
    id: 'severance',
    label: 'Severance & final pay',
    prompt:
      'An employee earns 12,000 ETB per month, started 2020-07-01 and was terminated 2025-07-01. What is their severance and net pay?',
    followUps: [
      'What if the termination was due to redundancy?',
      'How is severance tax calculated?',
    ],
  },
  {
    id: 'payroll',
    label: 'Monthly payroll',
    prompt:
      'Calculate one month of payroll for an employee with a 12,000 ETB gross monthly salary. Show deductions and net pay.',
    followUps: [
      'How would a 2,000 ETB overtime payment change net pay?',
      'Which pension contribution applies?',
    ],
  },
  {
    id: 'tax-class',
    label: 'Tax class comparison',
    prompt:
      'Compare the net pay for tax class 1 and tax class 2 on a 12,000 ETB monthly salary.',
    followUps: [
      'Which tax class saves more?',
      'How does the comparison change at 30,000 ETB?',
    ],
  },
]

export const DEFAULT_FOOTER_TEXT =
  'Public scenario estimator — no personal data saved'
