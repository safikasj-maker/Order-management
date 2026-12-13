// English message catalogue. All user-facing text should come from here via t(), so a translation
// is just another catalogue file with the same keys.
export const en = {
  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'common.confirm': 'Confirm',
  'common.edit': 'Edit',
  'common.search': 'Search',
  'common.loading': 'Loading…',
  'common.offlineWaiting': "You're offline. This will load when the connection is back.",
  'common.retry': 'Try again',
  'common.required': 'This field is required',
  'common.error': 'Something went wrong. Please try again.',
  'common.unsavedChanges': 'You have unsaved changes. Leave without saving?',
  'common.empty': 'Nothing here yet.',
  'error.forbidden': "You don't have permission to do that.",
  'error.network': 'Network problem. Check your connection and try again.',
  'error.notFound': 'That record no longer exists.',
  'error.duplicate': 'That already exists.',
  'phone.invalid': 'Enter a valid phone number',
  'money.invalid': 'Enter a valid amount',
} as const

export type MessageKey = keyof typeof en
