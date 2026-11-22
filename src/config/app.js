/** Application-wide configuration constants. */

export const APP_NAME = 'Construction Billing';

/** 'test' in the test copy of the app (built with .env.staging); anything else is the real app. */
export const APP_ENV = import.meta.env?.VITE_APP_ENV || 'live';

/**
 * "Delete everything" is a testing tool: it is offered in the test copy only, never in the real app.
 * (Tests of the screen switch it on with VITE_ENABLE_WIPE.)
 */
export const WIPE_ENABLED = APP_ENV !== 'live' || import.meta.env?.VITE_ENABLE_WIPE === 'true';

export const STORAGE_KEYS = Object.freeze({
  state: 'construction_billing_react_v1'
});

export const IMAGE_UPLOAD = Object.freeze({
  acceptedTypes: ['image/png', 'image/jpeg'],
  maxFileBytes: 5 * 1024 * 1024,
  maxDataUrlLength: 512 * 1024,
  maxWidth: 1200,
  maxHeight: 900,
  jpegQuality: 0.84
});

export const VIEWS = Object.freeze({
  home: 'home',
  projects: 'projects',
  expenses: 'expenses',
  firm: 'firm',
  reports: 'reports',
  bills: 'bills',
  measurements: 'measurements',
  entry: 'entry',
  rates: 'rates',
  history: 'history',
  print: 'print',
  labour: 'labour',
  settings: 'settings'
});

/** Main tabs (bottom bar on phones). Settings opens from the header ⚙ and the desktop sidebar. */
export const NAVIGATION = Object.freeze([
  { id: VIEWS.home, label: 'Home' },
  { id: VIEWS.projects, label: 'Projects' },
  { id: VIEWS.bills, label: 'Bills' },
  { id: VIEWS.measurements, label: 'Measurements' },
  { id: VIEWS.entry, label: 'Entry' },
  { id: VIEWS.labour, label: 'Labour' },
  { id: VIEWS.expenses, label: 'Expenses' },
  { id: VIEWS.reports, label: 'Reports' },
  { id: VIEWS.rates, label: 'Quotation' },
  { id: VIEWS.firm, label: 'Firm' },
  { id: VIEWS.history, label: 'Find a bill' },
  { id: VIEWS.print, label: 'PDF / Print', shortLabel: 'PDF' }
]);
