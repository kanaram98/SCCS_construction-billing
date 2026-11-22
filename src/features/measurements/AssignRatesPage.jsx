import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { BottomActionBar, SelectField, useNotify } from '../../components/ui';
import { useBilling } from '../../state/BillingContext.jsx';
import { isDraft } from '../../domain/bill-guard.js';
import { billLabel } from '../../domain/bill-kinds.js';
import { getItemQuantity, getLineAmount } from '../../domain/calculations.js';
import { createBill } from '../../domain/factories.js';
import { formatCurrency, formatQuantity } from '../../domain/formatters.js';
import { describeMeasurement, resolveRate } from '../../domain/rates.js';
import { MAX_DRAFTS_PER_SHEET, addFromSheet } from '../../domain/sheet-billing.js';
import { isQuotationFinal, quotationLabel, quotationsOfProject, quotedRates } from '../../domain/quotations.js';
import { tr as t, trn } from '../../i18n/translate.js';
import AddWorksDialog from '../entry/AddWorksDialog.jsx';

const STANDARD = 'standard';

/**
 * The measurements of a sheet as a list, to tag quotation works to them (the "Rate" button on a row; "Rate for all" on a
 * room). It works in two ways:
 * - `draft`: a NEW bill is being made from the sheet. The picks are kept here and nothing exists until "Create bill"; leaving
 *   with Back makes no bill. Every "Create bill" makes a separate bill, so one sheet can make many.
 * - otherwise: works are tagged straight into the open bill `bill` (to change its rate mapping later).
 */
export default function AssignRatesPage({ sheets, initialSheetId = '', draft = false, project = null, onBack, onCreated }) {
  const { data, bill: openBill, actions } = useBilling();
  const notify = useNotify();
  const [sheetId, setSheetId] = useState(sheets.some((entry) => entry.id === initialSheetId) ? initialSheetId : sheets[0].id);
  const sheet = sheets.find((entry) => entry.id === sheetId);
  const [target, setTarget] = useState(null); // { title, detail, ids, taken }
  const [draftQuotation, setDraftQuotation] = useState('');
  const [picks, setPicks] = useState({}); // draft only: measurement id → ids of the works tagged

  const projectId = draft ? (project?.id || sheet.projectId || '') : openBill.projectId;
  const projectQuotations = useMemo(() => quotationsOfProject(data.quotations, projectId), [data.quotations, projectId]);
  const finalQuotations = useMemo(() => projectQuotations.filter(isQuotationFinal), [projectQuotations]);
  /** With no final quotation for the project, a new bill is priced from the standard rates, already selected. */
  const draftChoice = finalQuotations.length ? draftQuotation : STANDARD;
  const quotationId = draft ? (draftChoice && draftChoice !== STANDARD ? draftChoice : undefined) : openBill.quotationId;
  const quoted = useMemo(() => quotedRates(data.rates, data.quotations.find((entry) => entry.id === quotationId)).filter((rate) => !rate.archived), [data.rates, data.quotations, quotationId]);

  /** The entries each measurement has (or will have, when making a new bill): measurement id → [{ sectionId, areaId, item }]. */
  const here = useMemo(() => {
    const map = new Map();
    const collect = (sections) => {
      for (const section of sections || []) {
        for (const area of section.areas || []) {
          for (const item of area.items || []) {
            if (item.sheetId !== sheetId || !item.measurementId) continue;
            map.set(item.measurementId, [...(map.get(item.measurementId) || []), { sectionId: section.id, areaId: area.id, item }]);
          }
        }
      }
    };
    if (!draft) {
      collect(openBill.sections);
      return map;
    }
    // A preview of the entries, made the same way the bill will make them.
    for (const section of sheet.sections || []) {
      for (const area of section.areas || []) {
        for (const measurement of area.items || []) {
          const works = (picks[measurement.id] || []).map((id) => quoted.find((rate) => rate.id === id)).filter(Boolean);
          if (works.length) collect(addFromSheet(createBill('0'), sheet, [measurement.id], works).sections);
        }
      }
    }
    return map;
  }, [draft, openBill.sections, sheet, sheetId, picks, quoted]);

  const groups = useMemo(() => (sheet.sections || []).map((section) => ({
    section,
    areas: (section.areas || []).map((area) => ({ area, items: area.items || [] })).filter((entry) => entry.items.length)
  })).filter((entry) => entry.areas.length), [sheet]);

  const editable = draft || isDraft(openBill);
  const total = [...here.values()].flat().length;
  /** A new bill can tag works only once a final quotation is chosen; after the first work the quotation cannot change. */
  const ready = !draft || Boolean(draftChoice);
  const locked = total > 0;

  function assign(rateIds) {
    let count = 0;
    const next = { ...picks };
    for (const id of target.ids) {
      // A work already tagged to a measurement is not added to it twice.
      const have = (here.get(id) || []).map((entry) => entry.item.rateId);
      const missing = rateIds.filter((rateId) => !have.includes(rateId));
      if (!missing.length) continue;
      count += missing.length;
      if (draft) next[id] = [...(next[id] || []), ...missing];
      else actions.entry.addFromSheet(sheetId, [id], missing);
    }
    if (draft) setPicks(next);
    notify(count ? t('{count} entries added from {sheet}.', { count, sheet: billLabel(sheet, t) }) : t('Those works are already on these measurements.'), count ? 'success' : 'info');
    setTarget(null);
  }

  function untag({ sectionId, areaId, item }) {
    if (draft) setPicks((current) => ({ ...current, [item.measurementId]: (current[item.measurementId] || []).filter((id) => id !== item.rateId) }));
    else actions.entry.removeItem(sectionId, areaId, item.id);
  }

  function create() {
    const list = Object.entries(picks).filter(([, rateIds]) => rateIds.length).map(([measurementId, rateIds]) => ({ measurementId, rateIds }));
    const made = actions.bills.createFromSheet({ project, sheetId, quotationId, picks: list });
    if (!made) {
      notify(t('This sheet already has {count} draft bills. Finish or delete one to make a new bill.', { count: MAX_DRAFTS_PER_SHEET }), 'warning');
      return;
    }
    notify(t('{bill} created from {sheet}.', { bill: billLabel(made, t), sheet: billLabel(sheet, t) }), 'success');
    onCreated(made);
  }

  const rowTarget = (item, detail) => ({ title: item.name, detail, ids: [item.id], taken: (here.get(item.id) || []).map((entry) => entry.item.rateId) });

  return (
    <section>
      <Stack direction="row" sx={{ alignItems: 'center', gap: 1, mb: 1 }}>
        <Button size="small" startIcon={<ArrowBackIcon />} onClick={onBack}>{draft ? t('Back to measurements') : t('Back to bill')}</Button>
      </Stack>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ fontWeight: 650 }} noWrap>
        {draft ? `${billLabel(sheet, t)}${sheet.projectName ? ` · ${sheet.projectName}` : ''}` : `${billLabel(openBill, t)}${openBill.projectName ? ` · ${openBill.projectName}` : ''}`}
      </Typography>
      <Typography variant="h6" component="h1" sx={{ mb: 0.5 }}>{draft ? t('New bill from this sheet') : t('Assign rates to measurements')}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {draft
          ? t('Tap Rate on a measurement to choose the works done on it. The bill is made only when you tap Create bill; you can then make another bill from this sheet.')
          : t('Tap Rate on a measurement to choose the works done on it. Each work becomes an entry in this bill, at the quotation price.')}
      </Typography>

      {sheets.length > 1 && (
        <Stack direction="row" sx={{ gap: 0.75, flexWrap: 'wrap', mb: 1.5 }}>
          {sheets.map((entry) => (
            <Chip key={entry.id} label={billLabel(entry, t)} color={entry.id === sheetId ? 'primary' : 'default'} variant={entry.id === sheetId ? 'filled' : 'outlined'} onClick={() => { setSheetId(entry.id); setPicks({}); }} />
          ))}
        </Stack>
      )}

      <SelectField
        label={t('Quotation of this bill')}
        value={draft ? draftChoice : openBill.quotationId || STANDARD}
        disabled={!editable || locked}
        options={draft && finalQuotations.length
          ? [{ value: '', label: t('Choose a final quotation') }, ...finalQuotations.map((entry) => ({ value: entry.id, label: `${quotationLabel(entry)} · ${entry.name}` }))]
          : [{ value: STANDARD, label: t('Standard rates (no quotation)') }, ...projectQuotations.map((entry) => ({ value: entry.id, label: `${quotationLabel(entry)} · ${entry.name}${isQuotationFinal(entry) ? '' : ` (${t('draft')})`}` }))]}
        helperText={locked ? t('A bill keeps one quotation. Take off its works to change it.') : !projectQuotations.length ? t('No quotation for this project yet. Make one in the Quotation tab.') : draft && !finalQuotations.length ? t('No final quotation for this project, so the standard rates are used.') : draft && !draftQuotation ? t('Choose a final quotation to start tagging works.') : t('Each bill has its own quotation. Its works and prices are used below.')}
        onChange={(value) => (draft ? setDraftQuotation(value) : actions.bills.attachQuotation(openBill.id, value === STANDARD ? undefined : value, { reprice: true }))}
      />

      
      {groups.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ my: 2 }}>{t('This sheet has no measurements yet.')}</Typography>}
      {groups.map(({ section, areas }) => (
        <Box key={section.id} sx={{ mb: 1.5 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>{section.name}</Typography>
          {areas.map(({ area, items }) => (
            <Paper key={area.id} variant="outlined" sx={{ mb: 1, overflow: 'hidden' }}>
              <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, px: 1.25, py: 0.5, bgcolor: 'action.hover' }}>
                <Typography variant="body2" sx={{ fontWeight: 650 }}>{area.name}</Typography>
                {editable && <Button size="small" startIcon={<AddIcon />} disabled={!ready} onClick={() => setTarget({ title: area.name, detail: trn(items.length, '{count} measurement', '{count} measurements'), ids: items.map((item) => item.id), taken: [] })}>{t('Rate for all')}</Button>}
              </Stack>
              {items.map((item) => {
                const rate = resolveRate(item, []);
                const detail = `${describeMeasurement(item, rate)} → ${formatQuantity(getItemQuantity(item, rate), rate.type)} ${rate.unit}`;
                const entries = here.get(item.id) || [];
                return (
                  <Box key={item.id} sx={{ px: 1.25, py: 0.75, borderTop: 1, borderColor: 'divider' }}>
                    <Stack direction="row" sx={{ alignItems: 'center', gap: 1 }}>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>{item.name}</Typography>
                        <Typography variant="caption" color="text.secondary" noWrap component="div">{detail}</Typography>
                      </Box>
                      {editable && <Button size="small" variant="contained" startIcon={<AddIcon />} disabled={!ready} onClick={() => setTarget(rowTarget(item, detail))} aria-label={t('Add rate to {name}', { name: item.name })}>{t('Rate')}</Button>}
                    </Stack>
                    {entries.length > 0 && (
                      <Stack direction="row" sx={{ gap: 0.5, flexWrap: 'wrap', mt: 0.5 }}>
                        {entries.map((entry) => {
                          const entryRate = resolveRate(entry.item, []);
                          return (
                            <Chip key={entry.item.id} size="small" color="primary" variant="outlined"
                              label={`${entry.item.name} · ${formatQuantity(getItemQuantity(entry.item, entryRate), entryRate.type)} ${entryRate.unit} · ${formatCurrency(getLineAmount(entry.item, entryRate))}`}
                              onDelete={editable ? () => untag(entry) : undefined} />
                          );
                        })}
                      </Stack>
                    )}
                  </Box>
                );
              })}
            </Paper>
          ))}
        </Box>
      ))}

      <BottomActionBar>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div" noWrap>{draft ? t('Entries for the new bill') : t('Entries in this bill')}</Typography>
          <Typography variant="h6" color="primary" noWrap>{total}</Typography>
        </Box>
        {draft
          ? <Button variant="contained" disabled={!total} onClick={create}>{t('Create bill')}</Button>
          : <Button variant="contained" onClick={onBack}>{t('Done')}</Button>}
      </BottomActionBar>

      {target && (
        <AddWorksDialog title={target.title} measurement={target.detail} rates={quoted.filter((rate) => !target.taken.includes(rate.id))} onAdd={assign} onClose={() => setTarget(null)} />
      )}
    </section>
  );
}
