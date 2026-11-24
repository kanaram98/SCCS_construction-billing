import { buildRecord, recordOf } from '../../src/domain/bill-record.js';
import { submitBill, reopenSubmitted } from '../../src/domain/bill-guard.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBill, createMeasurement, createSheet } from '../../src/domain/factories.js';
import { MAX_DRAFTS_PER_SHEET, draftBillsFromSheet, inUseBills, measurementIdsIn, addFromSheet, billedIndex, sheetsForBill } from '../../src/domain/sheet-billing.js';
import { billKind, billLabel, isSheet, nextNumberFor } from '../../src/domain/bill-kinds.js';
import { getBillTotals } from '../../src/domain/calculations.js';

const works = [
  { id: 'g', name: 'Granite door fitting', unit: 'sqft', type: 'area', rate: 50 },
  { id: 'c', name: 'Chipping', unit: 'sqft', type: 'area', rate: 10 }
];
const door = (name, length, width) => createMeasurement({ name, type: 'area', unit: 'sqft' }, { count: '1', length, width });
const makeSheet = () => {
  const sheet = createSheet('1');
  const d1 = door('Door 1', '10.0', '5.0');
  const d2 = door('Door 2', '10.0', '4.0');
  return { ...sheet, projectId: 'p1', sections: [{ id: 's', name: 'Floor 1', areas: [{ id: 'a', name: 'Bedroom 1', items: [d1, d2] }] }] };
};

test('a sheet is its own kind: numbered apart from bills and labelled as a measurement sheet', () => {
  const sheet = makeSheet();
  assert.equal(isSheet(sheet), true);
  assert.equal(billKind(sheet), 'measurement');
  assert.equal(nextNumberFor([sheet, createBill('7')], 'measurement', 'p1'), '2');
  assert.equal(nextNumberFor([sheet, createBill('7')], 'bill', 'p1'), '1');
  assert.equal(billLabel({ ...sheet, projectId: '', number: '4' }, (text, params) => text.replace('{number}', params?.number)), 'Measurement sheet 4');
  assert.equal(billLabel({ ...sheet, projectName: 'Lake View Villa' }, (text) => text), 'LVV/MS-001');
});

test('works assigned to chosen measurements become bill entries on the sheet numbers, in floors and rooms named like the sheet', () => {
  const sheet = makeSheet();
  const [d1] = sheet.sections[0].areas[0].items;
  const bill = addFromSheet(createBill('1'), sheet, [d1.id], works);
  const [section] = bill.sections;
  assert.equal(section.name, 'Floor 1');
  assert.equal(section.sourceId, 's');
  assert.equal(section.areas[0].name, 'Bedroom 1');
  const entries = section.areas[0].items;
  assert.deepEqual(entries.map((entry) => [entry.name, entry.note, entry.measurementId, entry.sheetId]), [
    ['Granite door fitting', 'Door 1', d1.id, sheet.id],
    ['Chipping', 'Door 1', d1.id, sheet.id]
  ]);
  assert.equal(getBillTotals(bill, works).total, 50 * 50 + 50 * 10); // 10 × 5 sqft
});

test('a second batch lands in the same floor and room, so a running bill adds the rest of the sheet', () => {
  const sheet = makeSheet();
  const [d1, d2] = sheet.sections[0].areas[0].items;
  const first = addFromSheet(createBill('1'), sheet, [d1.id], [works[0]]);
  const second = addFromSheet(first, sheet, [d2.id], [works[0]]);
  assert.equal(second.sections.length, 1);
  assert.equal(second.sections[0].areas.length, 1);
  assert.deepEqual(second.sections[0].areas[0].items.map((entry) => entry.note), ['Door 1', 'Door 2']);
});

test('which measurements are billed: every non-cancelled bill with an entry made from them counts', () => {
  const sheet = makeSheet();
  const [d1, d2] = sheet.sections[0].areas[0].items;
  const billOne = { ...addFromSheet(createBill('1'), sheet, [d1.id], [works[0]]), id: 'b1' };
  const cancelled = { ...addFromSheet(createBill('2'), sheet, [d2.id], [works[0]]), id: 'b2', cancelled: true };
  const index = billedIndex([sheet, billOne, cancelled], sheet.id);
  assert.deepEqual([...index.keys()], [d1.id]);
  assert.deepEqual(index.get(d1.id), ['b1']);
  assert.deepEqual(sheetsForBill([sheet], { projectId: 'p1' }).map((entry) => entry.id), [sheet.id]);
  assert.deepEqual(sheetsForBill([sheet], { projectId: 'other' }), []);
});

test('a running-feet measurement (length × nos, width noted) and a typed quantity carry their quantity and unit into the bill', () => {
  const sheet = createSheet('1');
  const run = createMeasurement({ name: 'Door 1 edge', type: 'lenw', unit: 'rft' }, { count: '2', length: '9.0', width: '0.4.5' });
  const typed = createMeasurement({ name: 'Flooring total', type: 'direct', unit: 'sqft' }, { quantity: '200' });
  const withSections = { ...sheet, sections: [{ id: 's', name: 'Floor 1', areas: [{ id: 'a', name: 'Hall', items: [run, typed] }] }] };
  const bill = addFromSheet(createBill('1'), withSections, [run.id, typed.id], [works[0]]);
  const [byRun, byTyped] = bill.sections[0].areas[0].items;
  // granite fitting is an area work, but the measurement says running feet: 9 ft × 2 nos = 18 rft
  assert.equal(getBillTotals({ ...bill, sections: [{ ...bill.sections[0], areas: [{ ...bill.sections[0].areas[0], items: [byRun] }] }] }, works).subtotal, 18 * 50);
  assert.equal(byTyped.calc, 'direct');
  assert.equal(byTyped.calcUnit, ''); // sqft is the work's unit already
  assert.equal(getBillTotals({ ...bill, sections: [{ ...bill.sections[0], areas: [{ ...bill.sections[0].areas[0], items: [byTyped] }] }] }, works).subtotal, 200 * 50);
});

test('a measurement a bill uses cannot be deleted, until that bill is settled, cancelled or deleted', () => {
  const sheet = makeSheet();
  const [d1, d2] = sheet.sections[0].areas[0].items;
  const bill = addFromSheet({ ...createBill('1'), projectId: 'p1' }, sheet, [d1.id], works);
  assert.deepEqual(measurementIdsIn(sheet, { sectionId: 's' }), [d1.id, d2.id]);
  assert.deepEqual(measurementIdsIn(sheet, { areaId: 'a', itemId: d2.id }), [d2.id]);
  assert.equal(inUseBills([sheet, bill], sheet, [d1.id]).length, 1); // a draft bill uses it
  assert.equal(inUseBills([sheet, bill], sheet, [d2.id]).length, 0); // not used: can go
  assert.equal(inUseBills([sheet, { ...bill, status: 'ready' }], sheet, [d1.id]).length, 1); // ready is not settled
  assert.equal(inUseBills([sheet, { ...bill, status: 'submitted' }], sheet, [d1.id]).length, 0); // settled
  assert.equal(inUseBills([sheet, { ...bill, cancelled: true }], sheet, [d1.id]).length, 0);
  assert.equal(inUseBills([sheet, { ...bill, deletedAt: '2026-11-23' }], sheet, [d1.id]).length, 0);
});

test('only three draft bills can be open from one sheet; ready, cancelled and deleted ones do not count', () => {
  const sheet = makeSheet();
  const [d1] = sheet.sections[0].areas[0].items;
  const make = (extra = {}) => ({ ...addFromSheet({ ...createBill(String(Math.random())), projectId: 'p1' }, sheet, [d1.id], works), ...extra });
  const bills = [sheet, make(), make(), make()];
  assert.equal(MAX_DRAFTS_PER_SHEET, 3);
  assert.equal(draftBillsFromSheet(bills, sheet.id).length, 3);
  assert.equal(draftBillsFromSheet([sheet, make(), make({ status: 'ready' }), make({ cancelled: true }), make({ deletedAt: 'x' })], sheet.id).length, 1);
  assert.equal(draftBillsFromSheet([sheet, { ...createBill('9'), projectId: 'p1' }], sheet.id).length, 0); // a bill not made from the sheet
});

test('a submitted bill keeps its sheets and prices, and they survive the sheet being deleted', () => {
  const sheet = makeSheet();
  const [d1] = sheet.sections[0].areas[0].items;
  let bill = { ...addFromSheet(createBill('1'), sheet, [d1.id], works), status: 'ready' };
  const quotation = { id: 'q1', number: 'Q-0001', rev: 2, name: 'Villa', lines: works.map((work) => ({ rateId: work.id, name: work.name, unit: work.unit, type: work.type, rate: work.rate })) };
  bill = { ...bill, quotationId: 'q1', quotationLabel: 'Q-0001 v2' };
  const record = buildRecord(bill, { bills: [sheet, bill], quotations: [quotation] });
  assert.equal(record.sheets.length, 1);
  assert.deepEqual(record.sheets[0].rows.map((row) => [row.name, row.floor, row.room, row.used]), [['Door 1', 'Floor 1', 'Bedroom 1', true], ['Door 2', 'Floor 1', 'Bedroom 1', false]]);
  assert.deepEqual([record.pricing.kind, record.pricing.label, record.pricing.lines.length], ['quotation', 'Q-0001 v2', 2]);
  const submitted = submitBill(bill, { record });
  assert.equal(submitted.record.sheets[0].rows.length, 2);
  // The sheet and quotation are gone: the saved record is still there, unchanged.
  assert.equal(recordOf(submitted, { bills: [submitted], quotations: [] }), submitted.record);
  // An older bill with no record is put together from its entries.
  const older = recordOf(bill, { bills: [bill], quotations: [] });
  assert.equal(older.rebuilt, true);
  assert.deepEqual(older.sheets[0].rows.map((row) => row.name), ['Door 1']);
  assert.equal(older.pricing.kind, 'standard');
  // Reopening drops the record; the next submit takes a fresh one.
  assert.equal(reopenSubmitted(submitted, 'fix').record, undefined);
});

test('the same work at the same price stays in separate bill lines when the entries have different group names', async () => {
  const { groupItemLines, aggregateItemTotals } = await import('../../src/domain/calculations.js');
  const sheet = makeSheet();
  const [d1, d2] = sheet.sections[0].areas[0].items;
  let bill = addFromSheet(createBill('1'), sheet, [d1.id], [works[0]], 'Doors');
  bill = addFromSheet(bill, sheet, [d2.id], [works[0]], ' Door frames ');
  const plain = addFromSheet(bill, sheet, [d1.id], [works[1]]);
  const items = bill.sections[0].areas[0].items;
  assert.deepEqual(items.map((entry) => entry.group), ['Doors', 'Door frames']);
  const lines = groupItemLines(items, works);
  assert.deepEqual(lines.map((line) => line.name), ['Granite door fitting – Doors', 'Granite door fitting – Door frames']);
  assert.equal(getBillTotals({ ...bill, billStyle: 'room' }, works).subtotal, 50 * 50 + 40 * 50);
  // Without group names the same work is one line, and an ungrouped entry has no group field.
  const merged = groupItemLines(items.map((entry) => ({ ...entry, group: undefined })), works);
  assert.equal(merged.length, 1);
  assert.equal('group' in plain.sections[0].areas[0].items[2], false);
  // The bill's item totals still name the work, not the group.
  const totals = aggregateItemTotals({ ...bill, billStyle: 'room' }, works);
  assert.deepEqual(totals.map((entry) => [entry.name, entry.amount]), [['Granite door fitting', 4500]]);
});
