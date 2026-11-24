import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { SAMPLE_STATE, renderApp } from './render-app.jsx';

let captured = null;
vi.mock('../../src/documents/pdf-file.js', () => ({ deliverPdf: vi.fn(async (doc) => { captured = doc; }) }));

const goTo = async (user, name) => {
  await user.click(screen.getByRole('button', { name: 'Menu' }));
  await user.click(within(await screen.findByRole('navigation', { name: 'Main navigation' })).getByRole('button', { name }));
  await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Main navigation' })).toBeNull()); // the menu has closed
};

/** The sample bill, made a new-style bill (adds up room by room) with two entries of the same work item in the Hall. */
const roomBill = (extra = {}) => ({
  ...SAMPLE_STATE,
  bills: SAMPLE_STATE.bills.map((bill, index) => (index === 0 ? {
    ...bill,
    billStyle: 'room',
    sections: bill.sections.map((section, sectionIndex) => (sectionIndex === 0 ? {
      ...section,
      areas: section.areas.map((area, areaIndex) => (areaIndex === 0 ? {
        ...area,
        items: [...area.items, { id: 'i9', rateId: 'floor-tiles', name: 'Floor tiles', unit: 'sqft', type: 'area', rate: 85, count: 1, length: '10.0', width: '10.0', note: 'second' }]
      } : area))
    } : section))
  } : bill)),
  ...extra
});

describe('Layout of the printed bill', () => {
  it('an older bill offers every entry, by room and by floor, and opens as it always printed', async () => {
    const { user } = renderApp(SAMPLE_STATE);
    await goTo(user, 'PDF / Print');
    const group = await screen.findByRole('group', { name: 'Layout' });
    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual(['Every entry', 'By room', 'By floor']);
    expect(within(group).getByRole('button', { name: 'Every entry' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('a new bill opens by room, and one tap switches the preview to by floor without changing the total', async () => {
    const { user } = renderApp(roomBill());
    await goTo(user, 'PDF / Print');
    const group = await screen.findByRole('group', { name: 'Layout' });
    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual(['By room', 'By floor']);
    const preview = document.querySelector('.print-preview');
    expect(within(preview).getByText('Hall')).toBeTruthy(); // the room heading
    const totalBefore = preview.querySelector('.grand-row')?.textContent;
    await user.click(within(group).getByRole('button', { name: 'By floor' }));
    await waitFor(() => expect(document.querySelector('.print-preview .area-band')).toBeNull()); // no rooms on a floor-layout bill
    expect(document.querySelector('.print-preview .grand-row')?.textContent).toBe(totalBefore);
    await user.click(within(group).getByRole('button', { name: 'By room' }));
    await waitFor(() => expect(document.querySelector('.print-preview .area-band')).toBeTruthy());
  });

  it('the PDF is made in both layouts, with the measurement sheet', async () => {
    const { exportBillPdf } = await import('../../src/documents/pdf-export.js');
    const state = roomBill();
    const bill = state.bills[0];
    const settings = { documents: { bill: true, measurement: true, summary: true, items: false } };
    for (const layout of ['room', 'floor']) {
      captured = null;
      await exportBillPdf(bill, state.rates, { name: 'Acme' }, { ...settings, layouts: { bill: layout, measurement: layout } });
      expect(captured.getNumberOfPages()).toBeGreaterThan(0);
    }
  });
});

describe('Entering the room of a new bill', () => {
  it('lists entries of the same work item together under the line the bill shows, and keeps the floor lines folded away', async () => {
    const { user } = renderApp(roomBill());
    await goTo(user, 'Entry');
    await user.click((await screen.findAllByRole('button', { name: 'Add or edit entries' }))[0]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/on the bill/)).toBeTruthy(); // Floor tiles: two entries, one bill line
    const toggle = within(dialog).getByRole('button', { name: /what the bill shows by floor/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(within(dialog).getAllByText(/Floor tiles/).length).toBeGreaterThan(1); // now also as a floor line
  });

  it('an older bill keeps its plain list, with no floor panel', async () => {
    const { user } = renderApp(SAMPLE_STATE);
    await goTo(user, 'Entry');
    await user.click((await screen.findAllByRole('button', { name: 'Add or edit entries' }))[0]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('button', { name: /what the bill shows by floor/ })).toBeNull();
    expect(within(dialog).queryByText(/on the bill/)).toBeNull();
  });
  it('the small button on an entry opens a pop-up where several works are chosen for that measurement in one go', async () => {
    const { user } = renderApp(roomBill());
    await goTo(user, 'Entry');
    await user.click((await screen.findAllByRole('button', { name: 'Add or edit entries' }))[0]);
    const dialog = await screen.findByRole('dialog');
    const before = within(dialog).getAllByRole('button', { name: /^Change entry/ }).length;
    await user.click(within(dialog).getByRole('button', { name: 'Add another work on the measurement of entry 1' }));
    const popup = (await screen.findAllByRole('dialog')).find((entry) => within(entry).queryByText('Add works on this measurement'));
    expect(within(popup).getByRole('button', { name: 'Choose works' }).hasAttribute('disabled')).toBe(true);
    const chips = within(popup).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'));
    await user.click(chips[0]);
    await user.click(chips[1]);
    await user.click(within(popup).getByRole('button', { name: 'Add 2 works' }));
    await waitFor(() => expect(within(screen.getByRole('dialog')).getAllByRole('button', { name: /^Change entry/ }).length).toBe(before + 2));
  });

  it('the total of a work item in the room can carry other works as one entry each', async () => {
    const { user } = renderApp(roomBill());
    await goTo(user, 'Entry');
    await user.click((await screen.findAllByRole('button', { name: 'Add or edit entries' }))[0]);
    const dialog = await screen.findByRole('dialog');
    const before = within(dialog).getAllByRole('button', { name: /^Change entry/ }).length;
    await user.click(within(dialog).getByRole('button', { name: /^Add works on the total of Floor tiles/ }));
    const popup = (await screen.findAllByRole('dialog')).find((entry) => within(entry).queryByText('Add works on this measurement'));
    const chips = within(popup).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'));
    await user.click(chips[0]);
    await user.click(within(popup).getByRole('button', { name: 'Add 1 work' }));
    await waitFor(() => expect(within(screen.getByRole('dialog')).getAllByRole('button', { name: /^Change entry/ }).length).toBe(before + 1));
  });
});

const measurementOf = (id, name, length, width) => ({ id, measureOnly: true, rateId: '', name, unit: 'sqft', type: 'area', rate: 0, count: '1', length, width, note: '' });
const withSheet = () => ({
  ...SAMPLE_STATE,
  quotations: [{ id: 'q1', projectId: '', number: 'Q-0001', rev: 1, name: 'Villa rates', status: 'final', lines: SAMPLE_STATE.rates.map((rate) => ({ rateId: rate.id, name: rate.name, unit: rate.unit, type: rate.type, rate: rate.rate })) }],
  bills: [...SAMPLE_STATE.bills, {
    id: 'ms1', kind: 'measurement', billStyle: 'entry', number: '1', date: '2026-11-02', projectName: 'Lake View Villa', client: 'Sample Client', projectId: '',
    firstLevelName: 'Floor', secondLevelName: 'Room', discount: '', taxRate: '', advance: '', footer: '', payments: [],
    sections: [{ id: 'ss1', name: 'First floor', areas: [{ id: 'sa1', name: 'Bedroom', items: [measurementOf('m1', 'Door 1', '7.0', '3.0'), measurementOf('m2', 'Door 2', '7.0', '3.5')] }] }]
  }]
});

async function chooseQuotation(user) {
  await user.click(screen.getByRole('combobox', { name: /Quotation of this bill/ }));
  await user.click(await screen.findByRole('option', { name: /Q-0001/ }));
}

describe('Measurement sheets', () => {
  it('are kept apart from the bills, listed under Measurements, and a bill is made from one by assigning works', async () => {
    const { user } = renderApp(withSheet());
    await goTo(user, 'Bills');
    expect(screen.queryByText(/Measurement sheet 1/)).toBeNull(); // not in the list of bills
    await goTo(user, 'Measurements');
    expect(await screen.findByText('2 measurements')).toBeTruthy();
    expect(screen.getByText('Not billed yet')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Make a bill' }));
    expect(await screen.findByText('New bill from this sheet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add rate to Door 1' }).disabled).toBe(true); // a final quotation first
    expect(screen.getByRole('button', { name: 'Rate for all' }).disabled).toBe(true);
    await chooseQuotation(user);
    expect(screen.getByRole('button', { name: 'Add rate to Door 1' }).disabled).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Add rate to Door 1' }));
    const dialog = await screen.findByRole('dialog');
    const chips = within(dialog).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'));
    await user.click(chips[0]);
    await user.click(within(dialog).getByRole('button', { name: 'Add 1 work' }));
    await user.click(screen.getByRole('button', { name: 'Rate for all' }));
    const all = await screen.findByRole('dialog');
    await user.click(within(all).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'))[0]);
    await user.click(within(all).getByRole('button', { name: 'Add 1 work' }));
    expect(screen.getByRole('combobox', { name: /Quotation of this bill/ }).getAttribute('aria-disabled')).toBe('true'); // one quotation for the bill
    await user.click(screen.getByRole('button', { name: 'Back to measurements' })); // leaving makes no bill
    expect(await screen.findByText('Not billed yet')).toBeTruthy();
    await goTo(user, 'Bills');
    expect(screen.queryByText(/Bill 3/)).toBeNull(); // no extra bill was made
    await goTo(user, 'Measurements');
    await user.click(screen.getByRole('button', { name: 'Make a bill' }));
    await chooseQuotation(user);
    await user.click(await screen.findByRole('button', { name: 'Add rate to Door 1' }));
    const again = await screen.findByRole('dialog');
    await user.click(within(again).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'))[0]);
    await user.click(within(again).getByRole('button', { name: 'Add 1 work' }));
    await user.click(screen.getByRole('button', { name: 'Create bill' }));
    await goTo(user, 'Measurements');
    expect(await screen.findByText('1 of 2 billed')).toBeTruthy();
    expect(screen.getByText('In 1 bill')).toBeTruthy();
    // another bill from the same sheet starts fresh: every measurement is offered and none is marked as in the earlier bill
    await user.click(screen.getByRole('button', { name: 'Make a bill' }));
    expect(await screen.findByRole('button', { name: 'Add rate to Door 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add rate to Door 2' })).toBeTruthy();
    expect(screen.queryByText(/^In /)).toBeNull();
  });

  it('a bill made from some measurements can take the rest later, in the same bill', async () => {
    const { user } = renderApp(withSheet());
    await goTo(user, 'Measurements');
    await user.click(screen.getByRole('button', { name: 'Make a bill' }));
    await chooseQuotation(user);
    await user.click(await screen.findByRole('button', { name: 'Add rate to Door 1' }));
    const first = await screen.findByRole('dialog');
    await user.click(within(first).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'))[0]);
    await user.click(within(first).getByRole('button', { name: 'Add 1 work' }));
    await user.click(screen.getByRole('button', { name: 'Create bill' }));
    // in the new bill: the sheet again, with Door 1 already tagged and Door 2 still open
    await user.click(await screen.findByRole('button', { name: 'Add from a measurement sheet' }));
    expect(await screen.findByText('Assign rates to measurements')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: /Quotation of this bill/ }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getAllByRole('button', { name: /^Add rate to Door/ }).length).toBe(2);
    await user.click(screen.getByRole('button', { name: 'Add rate to Door 2' }));
    const second = await screen.findByRole('dialog');
    await user.click(within(second).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'))[0]);
    await user.click(within(second).getByRole('button', { name: 'Add 1 work' }));
    expect(await screen.findByText('2')).toBeTruthy(); // two entries in this one bill
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await goTo(user, 'Measurements');
    expect(await screen.findByText('2 of 2 billed')).toBeTruthy();
    expect(screen.getByText('In 1 bill')).toBeTruthy(); // still the one bill
  });

  it('a sheet whose measurements a bill uses cannot be deleted', async () => {
    const { user } = renderApp(withSheet());
    await goTo(user, 'Measurements');
    await user.click(screen.getByRole('button', { name: 'Make a bill' }));
    await chooseQuotation(user);
    await user.click(await screen.findByRole('button', { name: 'Add rate to Door 1' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'))[0]);
    await user.click(within(dialog).getByRole('button', { name: 'Add 1 work' }));
    await user.click(screen.getByRole('button', { name: 'Create bill' }));
    await goTo(user, 'Measurements');
    await user.click(await screen.findByRole('button', { name: /^Delete Measurement sheet/ }));
    expect(await screen.findByText(/^Used in .* It can be deleted once those bills are settled/)).toBeTruthy();
    expect(screen.queryByText('Delete this measurement sheet?')).toBeNull(); // no confirm, nothing deleted
    expect(screen.getByText('2 measurements')).toBeTruthy();
  });

  it('a fourth draft bill cannot be made from one sheet', async () => {
    const state = withSheet();
    const draftFrom = (index) => ({ ...SAMPLE_STATE.bills[0], id: 'draft' + index, number: String(10 + index), status: 'draft', sections: [{ id: 'x' + index, name: 'Floor', areas: [{ id: 'y' + index, name: 'Room', items: [{ ...measurementOf('e' + index, 'Door 1', '7.0', '3.0'), measureOnly: false, rateId: 'floor-tiles', sheetId: 'ms1', measurementId: 'm1' }] }] }] });
    const { user } = renderApp({ ...state, bills: [...state.bills, draftFrom(1), draftFrom(2), draftFrom(3)] });
    await goTo(user, 'Measurements');
    await user.click(screen.getByRole('button', { name: 'Make a bill' }));
    expect(await screen.findByText(/already has 3 draft bills/)).toBeTruthy();
    expect(screen.queryByText('New bill from this sheet')).toBeNull();
  });

  it('with no quotation for the project, a new bill starts on the standard rates, already selected', async () => {
    const { user } = renderApp({ ...withSheet(), quotations: [] });
    await goTo(user, 'Measurements');
    await user.click(screen.getByRole('button', { name: 'Make a bill' }));
    expect((await screen.findByRole('combobox', { name: /Quotation of this bill/ })).textContent).toContain('Standard rates (no quotation)');
    expect(screen.getByRole('button', { name: 'Add rate to Door 1' }).disabled).toBe(false);
  });

  it('open with a measurement form only: no work items, no prices', async () => {
    const { user } = renderApp(withSheet());
    await goTo(user, 'Measurements');
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click((await screen.findAllByRole('button', { name: 'Add or edit entries' }))[0]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('What is measured (e.g. Door 1)')).toBeTruthy();
    expect(within(dialog).queryByText(/Room total/)).toBeNull();
    expect(within(dialog).getAllByText('Not billed').length).toBe(2);
  });

  it('a measurement can be running feet or a typed quantity in any unit', async () => {
    const { user } = renderApp(withSheet());
    await goTo(user, 'Measurements');
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click((await screen.findAllByRole('button', { name: 'Add or edit entries' }))[0]);
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('What is measured (e.g. Door 1)'), 'Flooring total');
    expect(within(dialog).getByRole('button', { name: 'Running feet (width noted)' })).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Enter quantity' }));
    const unit = within(dialog).getByLabelText('Unit');
    await user.clear(unit);
    await user.type(unit, 'sqm');
    await user.type(within(dialog).getByLabelText('Qty (sqm)'), '200');
    await user.click(within(dialog).getByRole('button', { name: 'Add measurement' }));
    expect(await within(dialog).findByText(/200.00 sqm/)).toBeTruthy();
  });
});

describe('Tagging works to several measurements', () => {
  const chipsOf = (dialog) => within(dialog).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'));

  it('Choose several ticks measurements (also by tap and hold) and rates them together; Reset all rates takes every work off', async () => {
    const { user } = renderApp(withSheet());
    await goTo(user, 'Measurements');
    await user.click(await screen.findByRole('button', { name: 'Make a bill' }));
    await chooseQuotation(user);
    // Choosing several: tick both doors, rate them in one go.
    await user.click(screen.getByRole('button', { name: 'Choose several' }));
    expect(screen.queryByRole('button', { name: 'Add rate to Door 1' })).toBeNull(); // the per-row buttons step aside
    await user.click(screen.getByText('Door 1')); // a tap on the row ticks it
    await user.click(screen.getByText('Door 2'));
    expect(screen.getByRole('checkbox', { name: 'Choose Door 1' }).checked).toBe(true);
    expect(screen.getByText('2 selected')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Rate selected' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(chipsOf(dialog)[0]);
    await user.click(within(dialog).getByRole('button', { name: 'Add 1 work' }));
    expect(await screen.findByText('Entries for the new bill')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Add rate to Door/ }).length).toBe(2); // back to normal, both rated
    expect(screen.getByText('2')).toBeTruthy();
    // Reset all rates asks first, then clears every tag.
    await user.click(screen.getByRole('button', { name: 'Reset all rates' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reset all rates' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reset all rates' }).disabled).toBe(true));
    expect(screen.getByText('0')).toBeTruthy();
  });

  it('tap and hold on a measurement starts choosing', async () => {
    const { user } = renderApp(withSheet());
    await goTo(user, 'Measurements');
    await user.click(await screen.findByRole('button', { name: 'Make a bill' }));
    await chooseQuotation(user);
    const row = screen.getByText('Door 2').closest('div[class*=MuiBox]');
    fireEvent.pointerDown(row);
    await new Promise((resolve) => setTimeout(resolve, 600));
    fireEvent.pointerUp(row);
    expect(await screen.findByText('1 selected')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Choose Door 2' }).checked).toBe(true);
    expect(screen.getByRole('checkbox', { name: 'Choose Door 1' }).checked).toBe(false);
  });

  it('a group name given while rating shows on the measurement and stays with the entry', async () => {
    const { user } = renderApp(withSheet());
    await goTo(user, 'Measurements');
    await user.click(await screen.findByRole('button', { name: 'Make a bill' }));
    await chooseQuotation(user);
    await user.click(screen.getByRole('button', { name: 'Add rate to Door 1' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(chipsOf(dialog)[0]);
    await user.type(within(dialog).getByLabelText('Group name (optional)'), 'Door frames');
    await user.click(within(dialog).getByRole('button', { name: 'Add 1 work' }));
    expect(await screen.findByText(/(Door frames)/)).toBeTruthy();
  });
});
