import { newId } from './ids.js';
import { todayIso } from './formatters.js';
import { tr } from '../i18n/translate.js';

/** @param {{ gstEnabled?: boolean }} [options] new bills follow the firm's GST registration */
export function createBill(number = '1', { gstEnabled = false } = {}) {
  return {
    id: newId(),
    number,
    date: todayIso(),
    projectName: '',
    clientId: '',
    projectId: '',
    client: '',
    clientPhone: '',
    clientAddress: '',
    clientGstin: '',
    firstLevelName: 'Section',
    secondLevelName: 'Area',
    discount: '',
    taxRate: '',
    gstEnabled,
    gstType: 'intra',
    advance: '',
    payments: [],
    footer: '',
    // New bills add up room by room (see billStyleOf in calculations.js); a bill with no style is an older one.
    billStyle: 'room',
    sections: []
  };
}

/** A measurement sheet (a sheet of the project's work as measured, with no prices). */
export function createSheet(number = '1') {
  return { ...createBill(number), kind: 'measurement', billStyle: 'entry' };
}

export function createSection(name, areas = []) {
  return { id: newId(), name, areas };
}

export function createArea(name, items = []) {
  return { id: newId(), name, items };
}

/** New bill item that snapshots the rate's name, unit, type and price. */
export function createItem(rate, values = {}) {
  return {
    count: 1,
    length: '',
    width: '',
    height: '',
    quantity: 0,
    note: '',
    ...values,
    id: newId(),
    rateId: rate.id,
    name: rate.name,
    unit: rate.unit,
    type: rate.type,
    rate: rate.rate
  };
}

/** Copies items with fresh ids. */
/**
 * A measurement with no work item yet. `type` is how it is measured (area, length, perimeter ...), `name` what it is
 * ("Door 1"). It has no price (rate 0) and carries `measureOnly` until a work is assigned to it.
 */
export function createMeasurement({ name, type, unit }, values = {}) {
  return createItem({ id: '', name, unit, type, rate: 0 }, { ...values, measureOnly: true });
}

export function cloneItems(items = []) {
  // An item of a final bill is detached from its rate; the copy follows the live rate again.
  const fresh = new Map(items.map((item) => [item.id, newId()]));
  return items.map(({ sourceRateId, linkedTo, ...item }) => ({
    ...item,
    id: fresh.get(item.id),
    // An entry that shares another entry's measurement keeps sharing it in the copy, when that entry is copied too.
    ...(linkedTo && fresh.has(linkedTo) ? { linkedTo: fresh.get(linkedTo) } : {}),
    ...(sourceRateId && !item.rateId ? { rateId: sourceRateId } : {})
  }));
}

/** Deep-copies a section/area tree with fresh ids at every level. */
export function cloneSections(sections = []) {
  return sections.map((section) => ({
    ...section,
    id: newId(),
    areas: (section.areas || []).map((area) => ({ ...area, id: newId(), items: cloneItems(area.items) }))
  }));
}

/** Next numeric bill number after the highest existing one. */
export function getNextBillNumber(bills) {
  return String(Math.max(0, ...bills.map((entry) => Number.parseInt(entry.number, 10) || 0)) + 1);
}

export function duplicateBill(source, number) {
  const copy = structuredCloneSafe(source);
  return {
    ...copy,
    id: newId(),
    number,
    projectName: tr('{name} (copy)', { name: source.projectName || tr('Untitled') }),
    payments: [],
    advanceAdjustments: [],
    status: 'draft',
    readyAt: undefined,
    submittedAt: undefined,
    settledOn: undefined,
    settlement: undefined,
    firmSnapshot: undefined,
    record: undefined,
    cancelled: undefined,
    cancelledAt: undefined,
    cancelReason: undefined,
    audit: undefined,
    sections: cloneSections(copy.sections)
  };
}

function structuredCloneSafe(value) {
  return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}

/** Default label for the next section/area, e.g. "Floor 3". */
export function nextLevelName(levelName, fallback, existingCount) {
  return `${tr(levelName || fallback)} ${existingCount + 1}`;
}
