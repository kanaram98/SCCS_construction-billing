/**
 * What a submitted bill keeps with it ("Saved with this bill"): a frozen copy of the measurement sheets it was
 * made from and of the prices it was made with, so they can still be seen after the sheet or the rate list change
 * or are deleted. It is plain data, not a picture.
 *
 *   record = {
 *     savedAt,                       when the bill was submitted ('' for a rebuilt record)
 *     rebuilt?,                      true when an older bill had none and this was put together from its entries
 *     sheets:  [{ id, label, date, rows: [{ id, floor, room, name, type, unit, count, length, width, height, quantity, used }] }],
 *     pricing: { kind: 'quotation' | 'standard', label, name, lines: [{ rateId, name, unit, type, rate }] }
 *   }
 *
 * `used` says whether this bill took that measurement. A quotation's whole list is kept; with the standard
 * rates, the prices of the works the bill actually used.
 */
import { MEASUREMENT_KEYS } from './bill-tree.js';
import { isSheet, billLabel } from './bill-kinds.js';
import { quotationLabel } from './quotations.js';
import { sheetMeasurements } from './sheet-billing.js';
import { tr } from '../i18n/translate.js';

/** Keeps a record well inside a document's size limit. */
const MAX_ROWS = 1500;
const MAX_LINES = 300;

const billItems = (bill) => (bill.sections || []).flatMap((section) => (section.areas || []).flatMap((area) => (area.items || []).map((item) => ({ section, area, item }))));
const numbers = (item) => Object.fromEntries(MEASUREMENT_KEYS.map((key) => [key, item[key] ?? '']));
const row = ({ section, area, item }, used) => ({ id: item.id, floor: section.name || '', room: area.name || '', name: item.name || '', type: item.type || '', unit: item.unit || '', ...numbers(item), used });

/** The measurements of one sheet, from the sheet itself when it still exists, otherwise from the bill's own entries. */
function sheetRecord(sheetId, sheet, entries) {
  const usedIds = new Set(entries.filter(({ item }) => item.sheetId === sheetId).map(({ item }) => item.measurementId));
  if (sheet) {
    return {
      id: sheetId,
      label: billLabel(sheet, tr),
      date: sheet.date || '',
      rows: sheetMeasurements(sheet).map((found) => row(found, usedIds.has(found.item.id)))
    };
  }
  // The sheet is gone: its measurements still live in the entries made from it.
  const seen = new Set();
  const rows = [];
  for (const found of entries) {
    const { item } = found;
    if (item.sheetId !== sheetId || seen.has(item.measurementId)) continue;
    seen.add(item.measurementId);
    rows.push({ ...row(found, true), id: item.measurementId || item.id, name: item.note || item.name || '', type: item.calc || item.type || '', unit: item.calcUnit || item.unit || '' });
  }
  return { id: sheetId, label: tr('Measurement sheet (deleted)'), date: '', rows };
}

/** The record for a bill, from the current sheets and quotations. */
export function buildRecord(bill, { bills = [], quotations = [] } = {}, now = new Date()) {
  const entries = billItems(bill);
  const sheetIds = [...new Set(entries.map(({ item }) => item.sheetId).filter(Boolean))];
  const sheets = sheetIds.map((id) => sheetRecord(id, bills.find((entry) => isSheet(entry) && entry.id === id), entries));
  let budget = MAX_ROWS;
  for (const sheet of sheets) { sheet.rows = sheet.rows.slice(0, Math.max(budget, 0)); budget -= sheet.rows.length; }

  const quotation = quotations.find((entry) => entry.id === bill.quotationId);
  const lines = quotation
    ? quotation.lines
    : [...new Map(entries.map(({ item }) => [item.rateId, { rateId: item.rateId, name: item.name, unit: item.unit, type: item.type, rate: item.rate }])).values()];
  return {
    savedAt: now.toISOString(),
    sheets,
    pricing: {
      kind: quotation ? 'quotation' : 'standard',
      label: quotation ? quotationLabel(quotation) : bill.quotationLabel || '',
      name: quotation?.name || '',
      lines: lines.slice(0, MAX_LINES).map((entry) => ({ rateId: entry.rateId, name: entry.name, unit: entry.unit, type: entry.type, rate: Number(entry.rate) || 0 }))
    }
  };
}

/** The record saved with a submitted bill, or one put together now for a bill submitted before records existed. */
export function recordOf(bill, context) {
  return bill.record || { ...buildRecord(bill, context, new Date(0)), savedAt: '', rebuilt: true };
}
