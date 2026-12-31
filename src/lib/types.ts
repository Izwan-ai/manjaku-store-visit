export const CATEGORIES = [
  'Sales & Commercial',
  'Store Operations',
  'Manpower & Productivity',
  'Merchandising & Display',
  'Stock & Availability',
  'Pricing & Promotion',
  'Customer Experience',
  'Facilities & Maintenance',
  'Housekeeping & Compliance',
  'Management / Others',
] as const
export const RECORD_TYPES = ['Observation', 'Management Decision', 'Action'] as const
export const DEPARTMENTS = [
  'Store Operations', 'HR', 'IT', 'Facilities', 'Merchandising',
  'Supply Chain', 'Ecommerce', 'Finance', 'Others',
] as const
export const PRIORITIES = ['High', 'Medium', 'Low'] as const
export const ACTION_STATUSES = ['Open', 'In Progress', 'Completed'] as const
export const PARTICIPANTS = ['COO', 'CEO', 'Operations Team', 'Store Manager'] as const
export const PURPOSES = [
  'Store Performance Review', 'Operational Review', 'Follow-up Visit',
  'Project / Facilities Review', 'Other',
] as const

export const RATINGS = ['Good', 'Attention', 'Critical'] as const
export type Rating = (typeof RATINGS)[number]

export type Category = (typeof CATEGORIES)[number]
export type RecordType = (typeof RECORD_TYPES)[number]
export type Department = (typeof DEPARTMENTS)[number]
export type Priority = (typeof PRIORITIES)[number]
export type ActionStatus = (typeof ACTION_STATUSES)[number]
export type VisitStatus = 'In Progress' | 'Completed'

export interface Store {
  id: string
  name: string
  code: string
  region: string
  location: string
  // From the company store list; stores added by hand may not have them.
  manager?: string
  openingDate?: string // YYYY-MM-DD, or just the year
  concept?: string
  storeType?: string
}
export interface Visit {
  id: string
  storeId: string
  date: string // local YYYY-MM-DD
  startTime: string // ISO
  endTime: string // ISO or ''
  participants: string[]
  purpose: string
  status: VisitStatus
  createdAt: string
  // Added later: visits saved by earlier versions do not have these.
  ratings?: Record<string, Rating>
  highlights?: string
  closingComment?: string
  acknowledgedBy?: string
}
export interface Observation {
  id: string
  visitId: string
  category: Category
  type: RecordType
  description: string
  nextStep: string
  createdAt: string
}
export interface Action {
  id: string
  observationId: string
  visitId: string
  storeId: string
  description: string
  owner: string
  department: Department
  priority: Priority
  dueDate: string
  status: ActionStatus
  completionDate: string
  remarks: string
  createdAt: string
}
export interface Photo {
  id: string
  visitId: string
  observationId: string
  actionId: string // set only for completion evidence
  blob: Blob
  fileName: string
  type: string
  capturedAt: string
}
export interface Settings {
  id: 'main'
  visitTarget: number
  reportingYear: number
  lastBackupDate: string
  completedSinceBackup: number
}
export interface ObservationDraft {
  visitId: string
  observationId: string
  isNew: boolean
  category: Category | ''
  type: RecordType
  description: string
  wantsNextStep: boolean
  nextStep: string
  owner: string
  department: Department
  priority: Priority
  dueDate: string
  addedPhotoIds: string[]
  removedPhotoIds: string[]
}
export interface SavedReport {
  id: string
  visitId: string // '' for the overall report
  year: number
  name: string
  createdAt: string
  blob: Blob
  subject: string
  body: string
}
