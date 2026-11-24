/**
 * Making a bill from a measurement sheet: the measurements are taken once, in the sheet; a bill picks measurements
 * and assigns works (with their quotation prices) to them. Every bill entry made this way remembers its measurement
 * (`measurementId`) and sheet (`sheetId`), so the sheet can show which measurements are already billed.
 */
import { createArea, createItem, createSection } from './factories.js';
import { MEASUREMENT_KEYS } from './bill-tree.js';
import { isCancelled, isDraft, isSubmitted } from './bill-guard.js';
import { isSheet } from './bill-kinds.js';

/** The sheets of a project (all sheets when the bill has no project). */
export function sheetsForBill(bills, bill) {
  return bills.filter((entry) => isSheet(entry) && !entry.deletedAt && (entry.projectId || '') === (bill.projectId || ''));
}

/**
 * Where each measurement of a sheet has been billed: measurement id → ids of the bills with an entry made from it.
 * Cancelled and deleted bills do not count.
 */
export function billedIndex(bills, sheetId) {
  const index = new Map();
  for (const bill of bills) {
    if (isSheet(bill) || bill.deletedAt || isCancelled(bill)) continue;
    for (const section of bill.sections || []) {
      for (const area of section.areas || []) {
        for (const item of area.items || []) {
          if (item.sheetId !== sheetId || !item.measurementId) continue;
          const list = index.get(item.measurementId) || [];
          if (!list.includes(bill.id)) list.push(bill.id);
          index.set(item.measurementId, list);
        }
      }
    }
  }
  return index;
}

/** Every measurement of a sheet with where it is: [{ section, area, item }] in sheet order. */
export function sheetMeasurements(sheet) {
  return (sheet.sections || []).flatMap((section) => (section.areas || []).flatMap((area) => (area.items || []).map((item) => ({ section, area, item }))));
}

/**
 * Adds the chosen works for the chosen measurements to a bill. The bill gets a floor and a room for each
 * measurement's own (named like the sheet's, found again by `sourceId` the next time), and one entry per
 * measurement and work, on the measurement's numbers.
 * @param {object} bill the bill to add to
 * @param {object} sheet the measurement sheet
 * @param {string[]} measurementIds measurements of the sheet
 * @param {object[]} works priced work items (rates) to assign to each of them
 * @param {string} [group] an optional group name: entries with different group names are not added into one bill line
 */
export function addFromSheet(bill, sheet, measurementIds, works, group = '') {
  const label = String(group || '').trim().slice(0, 60);
  const chosen = new Set(measurementIds);
  let sections = bill.sections || [];
  for (const { section, area, item } of sheetMeasurements(sheet)) {
    if (!chosen.has(item.id)) continue;
    let target = sections.find((entry) => entry.sourceId === section.id);
    if (!target) {
      target = { ...createSection(section.name), sourceId: section.id };
      sections = [...sections, target];
    }
    let targetArea = target.areas.find((entry) => entry.sourceId === area.id);
    if (!targetArea) {
      targetArea = { ...createArea(area.name), sourceId: area.id };
      target = { ...target, areas: [...target.areas, targetArea] };
      sections = sections.map((entry) => (entry.sourceId === section.id ? target : entry));
    }
    const numbers = Object.fromEntries(MEASUREMENT_KEYS.map((key) => [key, item[key]]));
    const entries = works.map((work) => createItem(work, {
      ...numbers,
      // The quantity is the measured one, whatever the work's own way of measuring (a typed quantity keeps its unit).
      calc: item.type !== work.type ? item.type : '',
      calcUnit: item.type === 'direct' && item.unit !== work.unit ? item.unit : '',
      note: item.name,
      measurementId: item.id,
      sheetId: sheet.id,
      ...(label ? { group: label } : {})
    }));
    targetArea = { ...targetArea, items: [...targetArea.items, ...entries] };
    target = { ...target, areas: target.areas.map((entry) => (entry.id === targetArea.id ? targetArea : entry)) };
    sections = sections.map((entry) => (entry.sourceId === section.id ? target : entry));
  }
  return { ...bill, sections };
}

/** The ids of the measurements inside a floor, a room or one measurement of a sheet (give only what is being removed). */
export function measurementIdsIn(sheet, { sectionId, areaId, itemId } = {}) {
  return sheetMeasurements(sheet)
    .filter(({ section, area, item }) => (!sectionId || section.id === sectionId) && (!areaId || area.id === areaId) && (!itemId || item.id === itemId))
    .map(({ item }) => item.id);
}

/**
 * The bills that still use these measurements, so they cannot be deleted from the sheet: any bill with an entry made
 * from one of them, unless that bill is settled (submitted), cancelled or deleted.
 */
export function inUseBills(bills, sheet, measurementIds) {
  const ids = new Set(measurementIds);
  return bills.filter((bill) => !isSheet(bill) && !bill.deletedAt && !isCancelled(bill) && !isSubmitted(bill)
    && (bill.sections || []).some((section) => (section.areas || []).some((area) => (area.items || []).some((item) => item.sheetId === sheet.id && ids.has(item.measurementId)))));
}

/** At most this many draft bills can be open from one measurement sheet; a new one needs a draft finished or deleted. */
export const MAX_DRAFTS_PER_SHEET = 3;

/** The draft bills made from a sheet (a bill counts when any entry of it came from the sheet). Ready, submitted, cancelled and deleted bills do not count. */
export function draftBillsFromSheet(bills, sheetId) {
  return bills.filter((bill) => !isSheet(bill) && !bill.deletedAt && !isCancelled(bill) && isDraft(bill)
    && (bill.sections || []).some((section) => (section.areas || []).some((area) => (area.items || []).some((item) => item.sheetId === sheetId))));
}
