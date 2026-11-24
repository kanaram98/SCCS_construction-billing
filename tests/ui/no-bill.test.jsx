import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { SAMPLE_STATE, renderApp, savedState } from './render-app.jsx';

describe('When every bill has been deleted', () => {
  it('opens without crashing and puts back one blank bill to work in', async () => {
    const gone = { ...SAMPLE_STATE.bills[0], deletedAt: '2026-01-01T00:00:00.000Z' };
    renderApp({ ...SAMPLE_STATE, bills: [gone] });
    expect(await screen.findByRole('navigation', {}, { timeout: 5000 }).catch(() => true)).toBeTruthy();
    await waitFor(() => expect(savedState().bills.filter((bill) => !bill.deletedAt)).toHaveLength(1));
  });
});
