import test from 'node:test';
import assert from 'node:assert/strict';
import { assignWorks } from '../../src/domain/bill-tree.js';
import { createBill, createMeasurement } from '../../src/domain/factories.js';
import { countUnpriced, getBillTotals, groupItemLines, aggregateItemTotals } from '../../src/domain/calculations.js';
import { readyBlockers } from '../../src/domain/bill-guard.js';
import { normalizePrintSettings } from '../../src/domain/print-settings.js';
import { buildDocument } from '../../src/documents/document-model.js';

const rates = [
  { id: 'g', name: 'Granite door fitting', unit: 'sqft', type: 'area', rate: 50 },
  { id: 'p', name: 'Dhar polish', unit: 'rft', type: 'lenw', rate: 35 }
];
const measurement = (name, length, width) => createMeasurement({ name, type: 'area', unit: 'sqft' }, { count: '1', length, width });
const makeBill = (items) => ({ ...createBill('1'), number: '1', sections: [{ id: 's', name: 'Floor 1', areas: [{ id: 'a', name: 'Hall', items }] }] });
const itemsOf = (bill) => bill.sections[0].areas[0].items;
const money = (value) => `R${Math.round(value)}`;
const build = (type, bill, layouts) => buildDocument(type, bill, rates, { ...normalizePrintSettings({ pageBreak: 'none' }), layouts }, { money });

test('a measurement with no work has no price and is on no bill line', () => {
  const door = measurement('Door 1', '10.0', '5.0');
  const bill = makeBill([door]);
  assert.equal(door.measureOnly, true);
  assert.equal(door.rate, 0);
  assert.equal(countUnpriced(bill), 1);
  assert.equal(getBillTotals(bill, rates).total, 0);
  assert.deepEqual(groupItemLines([door], rates), []);
  assert.deepEqual(aggregateItemTotals(bill, rates), []);
  assert.deepEqual(readyBlockers(bill), ['unpriced']);
});

test('assigning one work turns the measurement into that work, keeping the description as its note', () => {
  const door = measurement('Door 1', '10.0', '5.0');
  const next = assignWorks(makeBill([door]), 's', 'a', door.id, [rates[0]]);
  const [item] = itemsOf(next);
  assert.equal(itemsOf(next).length, 1);
  assert.equal(item.id, door.id);
  assert.equal(item.measureOnly, undefined);
  assert.deepEqual([item.rateId, item.name, item.rate, item.note], ['g', 'Granite door fitting', 50, 'Door 1']);
  assert.equal(getBillTotals(next, rates).total, 2500); // 10 × 5 sqft × 50
  assert.deepEqual(readyBlockers(next), []);
});

test('assigning several works gives each its own entry on the same numbers, linked to the first', () => {
  const door = measurement('Door 1', '10.0', '5.0');
  const next = assignWorks(makeBill([door]), 's', 'a', door.id, rates);
  const [first, second] = itemsOf(next);
  assert.equal(itemsOf(next).length, 2);
  assert.equal(first.rateId, 'g');
  assert.deepEqual([second.rateId, second.length, second.width, second.linkedTo, second.note], ['p', '10.0', '5.0', door.id, 'Door 1']);
  assert.equal(getBillTotals(next, rates).total, 2500 + 350); // granite 50 sqft ×50, polish 10 ft ×35
});

test('works can also be added to an entry that already has a work', () => {
  const door = measurement('Door 1', '10.0', '5.0');
  const priced = assignWorks(makeBill([door]), 's', 'a', door.id, [rates[0]]);
  const next = assignWorks(priced, 's', 'a', door.id, [rates[1]]);
  assert.deepEqual(itemsOf(next).map((item) => item.rateId), ['g', 'p']);
  assert.equal(itemsOf(next)[1].linkedTo, door.id);
});

test('a waiting measurement is on the measurement sheet, never on the bill', () => {
  const door = measurement('Door 1', '10.0', '5.0');
  const bill = makeBill([door]);
  const measurementNames = (layout) => build('measurement', bill, { measurement: layout }).chunks.flat().map((row) => row.cells[0]);
  for (const layout of ['entry', 'room', 'floor']) {
    assert.ok(measurementNames(layout).some((name) => name.includes('Door 1')), layout);
  }
  const billRows = build('bill', bill, {}).chunks.flat().map((row) => row.cells[0]);
  assert.ok(!billRows.some((name) => name.includes('Door 1')));
});
