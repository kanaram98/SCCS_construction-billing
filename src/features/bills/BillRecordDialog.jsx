import { useState } from 'react';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import { EmptyState, ResponsiveDialog } from '../../components/ui';
import { getItemQuantity } from '../../domain/calculations.js';
import { formatCurrency } from '../../domain/formatters.js';
import { describeMeasurement } from '../../domain/rates.js';
import { billLabel } from '../../domain/bill-kinds.js';
import { tr as t } from '../../i18n/translate.js';

/** Rows grouped by floor, then room, in the order saved. */
function groupRows(rows) {
  const floors = [];
  for (const row of rows) {
    let floor = floors.find((entry) => entry.name === row.floor);
    if (!floor) floors.push((floor = { name: row.floor, rooms: [] }));
    let room = floor.rooms.find((entry) => entry.name === row.room);
    if (!room) floor.rooms.push((room = { name: row.room, rows: [] }));
    room.rows.push(row);
  }
  return floors;
}

function MeasurementRow({ row }) {
  const rate = { type: row.type, unit: row.unit };
  const quantity = getItemQuantity(row, rate);
  return (
    <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', py: 0.5 }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{row.name || t('Measurement')}</Typography>
        <Typography variant="caption" color="text.secondary">{[row.count > 1 ? `${row.count} ×` : '', describeMeasurement(row, rate)].filter(Boolean).join(' ')}</Typography>
      </Box>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', flexShrink: 0 }}>
        {row.used && <Chip size="small" color="success" variant="outlined" label={t('In this bill')} />}
        <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>{quantity} {row.unit}</Typography>
      </Stack>
    </Stack>
  );
}

function Measurements({ record }) {
  if (!record.sheets.length) return <EmptyState title={t('No measurement sheet')} description={t('This bill was entered directly, not from a measurement sheet.')} />;
  return (
    <Stack spacing={2}>
      {record.sheets.map((sheet) => (
        <Box key={sheet.id}>
          <Typography variant="subtitle2">{sheet.label}{sheet.date ? ` · ${sheet.date}` : ''}</Typography>
          {groupRows(sheet.rows).map((floor) => (
            <Box key={floor.name} sx={{ mt: 1 }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>{floor.name}</Typography>
              {floor.rooms.map((room) => (
                <Box key={room.name} sx={{ pl: 1, borderLeft: 2, borderColor: 'divider', mb: 0.5 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>{room.name}</Typography>
                  {room.rows.map((row) => <MeasurementRow key={row.id} row={row} />)}
                </Box>
              ))}
            </Box>
          ))}
        </Box>
      ))}
    </Stack>
  );
}

function Prices({ record }) {
  const { pricing } = record;
  return (
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        {pricing.kind === 'quotation' ? `${t('Quotation')} ${pricing.label}${pricing.name ? ` · ${pricing.name}` : ''}` : t('Standard rates (the works used in this bill)')}
      </Typography>
      {pricing.lines.map((line) => (
        <Stack key={line.rateId} direction="row" spacing={1} sx={{ justifyContent: 'space-between', py: 0.5, borderBottom: 1, borderColor: 'divider' }}>
          <Typography variant="body2">{line.name}</Typography>
          <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>{formatCurrency(line.rate)} / {line.unit}</Typography>
        </Stack>
      ))}
    </Box>
  );
}

/** What was saved with a submitted bill: the measurement sheets it was made from, and the prices it used. */
export default function BillRecordDialog({ bill, record, onClose }) {
  const [tab, setTab] = useState('measurements');
  return (
    <ResponsiveDialog open={Boolean(bill)} title={bill ? `${t('Saved with this bill')} · ${billLabel(bill, t)}` : ''} onClose={onClose} maxWidth="sm">
      {bill && record && (
        <>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1 }}>
            {record.rebuilt
              ? t('This bill was submitted before records were saved, so this is put together from its entries.')
              : t('Saved when the bill was submitted. It does not change if the measurement sheet or rates change later.')}
          </Typography>
          <Tabs value={tab} onChange={(_event, value) => setTab(value)} variant="fullWidth" sx={{ mb: 1.5 }}>
            <Tab value="measurements" label={t('Measurements')} />
            <Tab value="prices" label={t('Rates')} />
          </Tabs>
          {tab === 'measurements' ? <Measurements record={record} /> : <Prices record={record} />}
        </>
      )}
    </ResponsiveDialog>
  );
}
