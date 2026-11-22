import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdfOutlined';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLongOutlined';
import StraightenIcon from '@mui/icons-material/Straighten';
import { EmptyState, PageHeading, useConfirm, useNotify } from '../../components/ui';
import { useBilling } from '../../state/BillingContext.jsx';
import { billLabel } from '../../domain/bill-kinds.js';
import { MAX_DRAFTS_PER_SHEET, billedIndex, draftBillsFromSheet, measurementIdsIn, sheetMeasurements, sheetsForBill } from '../../domain/sheet-billing.js';
import { useMeasurementGuard } from './useMeasurementGuard.js';
import { VIEWS } from '../../config/app.js';
import { tr as t, trn } from '../../i18n/translate.js';
import NewBillDialog from '../bills/NewBillDialog.jsx';
import AssignRatesPage from './AssignRatesPage.jsx';

/**
 * Measurement sheets. The contractor measures the work (floor → room → measurements) here, with no prices, and later
 * makes a bill from the sheet by assigning works to the measurements. A project can have several sheets, one for each
 * stretch of work, the way running bills follow each other.
 */
export default function MeasurementsPage({ onNavigate }) {
  const { data, bill: activeBill, actions } = useBilling();
  const confirm = useConfirm();
  const guard = useMeasurementGuard();
  const notify = useNotify();
  const [creating, setCreating] = useState(false);
  const [assigning, setAssigning] = useState(null); // the sheet a new bill is being made from (no bill exists until it is created)
  const sheets = data.sheets;

  const cards = useMemo(() => sheets.map((sheet) => {
    const measurements = sheetMeasurements(sheet);
    const billed = billedIndex(data.bills, sheet.id);
    return {
      sheet,
      rooms: (sheet.sections || []).reduce((count, section) => count + (section.areas || []).length, 0),
      total: measurements.length,
      billed: measurements.filter(({ item }) => billed.has(item.id)).length,
      billCount: new Set([...billed.values()].flat()).size
    };
  }), [sheets, data.bills]);

  function create({ project, newProject } = {}) {
    const target = newProject ? actions.projects.add(newProject) : project;
    actions.bills.createSheet({ project: target });
    setCreating(false);
    onNavigate(VIEWS.entry);
  }

  function open(sheet, view = VIEWS.entry) {
    actions.bills.open(sheet.id);
    onNavigate(view);
  }

  /** Opens the list of the sheet's measurements to tag works to. The bill itself is made only when it is confirmed there. */
  function makeBill(sheet) {
    const drafts = draftBillsFromSheet(data.bills, sheet.id);
    if (drafts.length >= MAX_DRAFTS_PER_SHEET) {
      notify(t('This sheet already has {count} draft bills ({bills}). Finish or delete one to make a new bill.', { count: drafts.length, bills: drafts.map((entry) => billLabel(entry, t)).join(', ') }), 'warning');
      return;
    }
    setAssigning(sheet);
  }

  async function remove(sheet) {
    if (guard(measurementIdsIn(sheet), sheet)) return;
    const ok = await confirm({
      title: t('Delete this measurement sheet?'),
      message: t('Bills already made from it keep their own entries. You can bring it back from the recycle bin.'),
      confirmLabel: t('Delete'),
      danger: true
    });
    if (!ok) return;
    actions.bills.removeSheet(sheet.id);
    notify(t('{name} deleted.', { name: billLabel(sheet, t) }));
  }

  if (assigning) {
    const project = data.projects.find((entry) => entry.id === assigning.projectId);
    return (
      <AssignRatesPage
        draft
        project={project}
        sheets={sheetsForBill(data.sheets, assigning)}
        initialSheetId={assigning.id}
        onBack={() => setAssigning(null)}
        onCreated={() => { setAssigning(null); onNavigate(VIEWS.entry); }}
      />
    );
  }

  return (
    <section>
      <PageHeading
        title={t('Measurements')}
        description={t('Measure the work here first, with no prices. Then make a bill from a sheet by assigning the quotation works to its measurements.')}
        action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)}>{t('New sheet')}</Button>}
      />

      {cards.map(({ sheet, rooms, total, billed, billCount }) => (
        <Paper key={sheet.id} variant="outlined" sx={{ p: 1.5, mb: 1.25, borderColor: sheet.id === activeBill.id ? 'primary.main' : 'divider' }}>
          <Stack direction="row" sx={{ alignItems: 'flex-start', gap: 1 }}>
            <StraightenIcon color="primary" sx={{ mt: 0.25 }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle1" noWrap sx={{ fontWeight: 700 }}>{billLabel(sheet, t)}{sheet.name ? ` · ${sheet.name}` : ''}</Typography>
              <Typography variant="body2" color="text.secondary" noWrap>{[sheet.projectName, sheet.client].filter(Boolean).join(' · ') || t('No project')}</Typography>
              <Stack direction="row" sx={{ gap: 0.75, flexWrap: 'wrap', mt: 0.75 }}>
                <Chip size="small" variant="outlined" label={trn(rooms, '{count} room', '{count} rooms')} />
                <Chip size="small" variant="outlined" label={trn(total, '{count} measurement', '{count} measurements')} />
                {total > 0 && <Chip size="small" color={billed === total ? 'success' : billed ? 'warning' : 'default'} variant={billed ? 'filled' : 'outlined'} label={billed ? t('{billed} of {total} billed', { billed, total }) : t('Not billed yet')} />}
                {billCount > 0 && <Chip size="small" variant="outlined" label={trn(billCount, 'In {count} bill', 'In {count} bills')} />}
              </Stack>
            </Box>
            <IconButton aria-label={t('Delete {name}', { name: billLabel(sheet, t) })} onClick={() => remove(sheet)} color="error" size="small"><DeleteIcon fontSize="small" /></IconButton>
          </Stack>
          <Stack direction="row" sx={{ gap: 1, mt: 1.25, flexWrap: 'wrap' }}>
            <Button size="small" variant="contained" startIcon={<StraightenIcon />} onClick={() => open(sheet)}>{t('Open')}</Button>
            <Button size="small" variant="outlined" startIcon={<ReceiptLongIcon />} disabled={!total} onClick={() => makeBill(sheet)}>{t('Make a bill')}</Button>
            <Button size="small" variant="text" startIcon={<PictureAsPdfIcon />} disabled={!total} onClick={() => open(sheet, VIEWS.print)}>{t('Print')}</Button>
          </Stack>
        </Paper>
      ))}

      {cards.length === 0 && (
        <EmptyState
          icon={<StraightenIcon />}
          title={t('No measurement sheets yet')}
          description={t('Start a sheet for a project, measure the rooms, and make the first bill from it.')}
          action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)}>{t('New sheet')}</Button>}
        />
      )}

      <NewBillDialog open={creating} kind="measurement" projects={data.projects} defaultProjectId={activeBill.projectId || ''} onCreate={create} onClose={() => setCreating(false)} />
    </section>
  );
}
