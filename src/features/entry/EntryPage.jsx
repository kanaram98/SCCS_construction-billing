import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLongOutlined';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import BookmarksIcon from '@mui/icons-material/BookmarksOutlined';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdfOutlined';
import SearchIcon from '@mui/icons-material/Search';
import StraightenIcon from '@mui/icons-material/Straighten';
import { useBilling } from '../../state/BillingContext.jsx';
import { BottomActionBar, EmptyState, IssuesAlert, TextField, useNotify } from '../../components/ui';
import { countSearchResults, searchEntries } from '../../domain/entry-search.js';
import { countBillContents, countUnpriced, getBillTotals } from '../../domain/calculations.js';
import { getBillValidation } from '../../domain/validation.js';
import { formatCurrency } from '../../domain/formatters.js';
import { billLabel, isEstimate, isSheet } from '../../domain/bill-kinds.js';
import { sheetsForBill } from '../../domain/sheet-billing.js';
import { VIEWS } from '../../config/app.js';
import { tr as t, trn } from '../../i18n/translate.js';
import { useEntryDisclosure } from './useEntryDisclosure.js';
import FloorBar from './FloorBar.jsx';
import AssignRatesPage from '../measurements/AssignRatesPage.jsx';
import FloorPanel from './FloorPanel.jsx';
import AreaPanel from './AreaPanel.jsx';
import TemplatesDialog from './TemplatesDialog.jsx';
import AmountsCard from '../project/AmountsCard.jsx';
import { lockState } from '../../domain/bill-guard.js';
import BillStatusBar from './BillStatusBar.jsx';
import { useBillOperations } from '../bills/useBillOperations.jsx';
import { isEntryLocked } from '../../domain/bill-guard.js';
import PaymentsCard from '../project/PaymentsCard.jsx';

const TABS = { measure: 'measure', amounts: 'amounts' };

/** What a locked bill says when someone tries to change it. */
function lockMessage(state) {
  if (state === 'submitted') return t('This bill is submitted. Only the admin can reopen it.');
  if (state === 'cancelled') return t('This bill is cancelled and cannot be changed.');
  return t('This bill is ready. Use Back to draft to change it.');
}

export default function EntryPage({ onNavigate, focus = {} }) {
  const { data, bill, actions } = useBilling();
  /** A measurement sheet: floors, rooms and measurements, with no prices. */
  const sheet = isSheet(bill);
  const sheetsOfProject = useMemo(() => (sheet ? [] : sheetsForBill(data.sheets, bill)), [sheet, data.sheets, bill]);
  const [fromSheetOpen, setFromSheetOpen] = useState(Boolean(focus.fromSheet));
  const notify = useNotify();
  const operations = useBillOperations({ onNavigate });
  const readOnly = isEntryLocked(bill);
  const sections = bill.sections || [];
  const disclosure = useEntryDisclosure(sections);
  const [tab, setTab] = useState(TABS.measure);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  useEffect(() => {
    const inform = () => notify(lockMessage(lockState(bill)), 'info');
    window.addEventListener('bill-locked', inform);
    return () => window.removeEventListener('bill-locked', inform);
  }, [notify, bill]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchEntries(sections, data.rates, query), [sections, data.rates, query]);

  const totals = useMemo(() => getBillTotals(bill, data.rates), [bill, data.rates]);
  const errors = useMemo(() => getBillValidation(bill, data.rates), [bill, data.rates]);
  const counts = countBillContents(bill);
  /** Level names are user-editable; common defaults (Section, Floor…) are translated. */
  const sectionLabel = t(bill.firstLevelName || 'Section');
  const areaLabel = t(bill.secondLevelName || 'Area');

  function showResult(result) {
    disclosure.reveal(result.sectionId, result.areaIds);
    notify(result.message);
  }

  function addSection() {
    const section = actions.entry.addSection();
    disclosure.reveal(section.id);
  }

  function addArea(sectionId, name = '') {
    const area = actions.entry.addArea(sectionId, name);
    if (area) disclosure.reveal(sectionId, [area.id]);
  }

  function toggleSearch() {
    if (searchOpen) setQuery('');
    setSearchOpen((open) => !open);
  }

  // Nothing but the blank starter bill: there is no bill to enter measurements in yet.
  if (!sheet && data.bills.length === 0) {
    return (
      <EmptyState
        icon={<ReceiptLongIcon />}
        title={t('No bill yet')}
        description={t('Create a bill from the Bills page, or measure the work first in Measurements and make a bill from it.')}
        action={<Button variant="contained" onClick={() => onNavigate(VIEWS.bills)}>{t('Go to Bills')}</Button>}
      />
    );
  }

  if (fromSheetOpen && sheetsOfProject.length > 0) {
    return <AssignRatesPage sheets={sheetsOfProject} initialSheetId={focus.fromSheet} onBack={() => setFromSheetOpen(false)} />;
  }

  return (
    <section>
      {/* Compact header: which bill, and its total */}
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 650 }} noWrap component="div">
            {billLabel(bill, t)}{bill.projectName ? ` · ${bill.projectName}` : ''}
          </Typography>
          <Typography variant="h6" component="h1" noWrap>{bill.client || t('No client')}</Typography>
        </Box>
        {!sheet && <Box sx={{ textAlign: 'right' }}>
          <Typography variant="caption" color="text.secondary" component="div">{t('Total')}</Typography>
          <Typography variant="h6" color="primary" sx={{ whiteSpace: 'nowrap' }}>{formatCurrency(totals.total)}</Typography>
        </Box>}
      </Stack>

      {!sheet && <BillStatusBar onNavigate={onNavigate} ops={operations.cardProps(bill)} />}
      {operations.dialogs}

      {!sheet && <Paper variant="outlined" sx={{ mb: 1.5 }}>
        <Tabs value={tab} onChange={(_event, value) => setTab(value)} variant="fullWidth">
          <Tab value={TABS.measure} label={t('Measurements')} sx={{ minHeight: 44 }} />
          <Tab value={TABS.amounts} label={isEstimate(bill) ? t('Amounts') : t('Amounts & payments')} sx={{ minHeight: 44 }} />
        </Tabs>
      </Paper>}

      {bill.isSample && (
        <Alert severity="info" sx={{ mb: 1.5 }}>{t('This is a sample bill to explore. Delete it from Bills when you are done.')}</Alert>
      )}

      {!sheet && tab === TABS.amounts ? (
        <>
          <IssuesAlert issues={errors} suffix={t('to fix before export')} />
          <AmountsCard />
          {!isEstimate(bill) && <PaymentsCard />}
        </>
      ) : (
        <>

          <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', mb: 0.5 }}>
            <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }} noWrap>
              {trn(counts.areas, '{count} area', '{count} areas')} · {trn(counts.items, '{count} entry', '{count} entries')}
            </Typography>
            {counts.items > 0 && (
              <Tooltip title={t('Search entries')}>
                <IconButton aria-label={t('Search entries')} onClick={toggleSearch} color={searchOpen ? 'primary' : 'default'}><SearchIcon /></IconButton>
              </Tooltip>
            )}
            {!readOnly && (
              <Tooltip title={t('Templates')}>
                <IconButton aria-label={t('Templates')} onClick={() => setTemplatesOpen(true)}><BookmarksIcon /></IconButton>
              </Tooltip>
            )}
          </Stack>

          <Collapse in={searchOpen} unmountOnExit>
            <TextField
              type="search"
              value={query}
              autoFocus
              placeholder={t('Search entries, notes or rooms')}
              onChange={setQuery}
              helperText={results ? trn(countSearchResults(results), '{count} matching entry', '{count} matching entries') : undefined}
              slotProps={{
                input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> },
                htmlInput: { 'aria-label': t('Search entries') }
              }}
              sx={{ mb: 1.5, bgcolor: 'background.paper' }}
            />
          </Collapse>

          {counts.items > 0 && <IssuesAlert issues={errors} suffix={t('to fix before export')} />}
          {!sheet && countUnpriced(bill) > 0 && (
            <Alert severity="warning" sx={{ mb: 1.5 }}>{trn(countUnpriced(bill), '{count} measurement has no work item yet. It is on the measurement sheet but not on the bill. Open a room and assign a work to it.', '{count} measurements have no work item yet. They are on the measurement sheet but not on the bill. Open a room and assign a work to them.')}</Alert>
          )}

          {!readOnly && sheetsOfProject.length > 0 && (
            <Button fullWidth variant="outlined" startIcon={<StraightenIcon />} onClick={() => setFromSheetOpen(true)} sx={{ mb: 1.5 }}>{t('Add from a measurement sheet')}</Button>
          )}

          {results ? (
            <SearchResults results={results} sections={sections} onCopied={showResult} onClear={() => setQuery('')} query={query} />
          ) : (
            <>
              <FloorBar
                sections={sections}
                activeId={disclosure.activeSection?.id}
                addLabel={sectionLabel}
                onSelect={disclosure.selectSection}
                onAdd={readOnly ? undefined : addSection}
              />
              {disclosure.activeSection ? (
                <FloorPanel
                  key={disclosure.activeSection.id}
                  section={disclosure.activeSection}
                  sections={sections}
                  disclosure={disclosure}
                  levelName={sectionLabel}
                  sublevelName={areaLabel.toLowerCase()}
                  onAddArea={addArea}
                  onCopied={showResult}
                />
              ) : (
                <EmptyState
                  icon={<StraightenIcon />}
                  title={t('Start with a {level}', { level: sectionLabel.toLowerCase() })}
                  description={t('Add a {level} (e.g. a floor), then its {sublevel}s and their measurements.', { level: sectionLabel.toLowerCase(), sublevel: areaLabel.toLowerCase() })}
                  action={readOnly ? undefined : <Button variant="contained" startIcon={<AddIcon />} onClick={addSection}>{t('Add first {level}', { level: sectionLabel.toLowerCase() })}</Button>}
                />
              )}
            </>
          )}
        </>
      )}

      {sections.length > 0 && (
        <BottomActionBar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="caption" color="text.secondary" component="div" noWrap>{sheet ? t('Measurements') : t('Grand total')}</Typography>
            <Typography variant="h6" color="primary" noWrap>{sheet ? counts.items : formatCurrency(totals.total)}</Typography>
          </Box>
          <Button variant="contained" startIcon={<PictureAsPdfIcon />} onClick={() => onNavigate(VIEWS.print)}>{t('Review PDF')}</Button>
        </BottomActionBar>
      )}

      <TemplatesDialog open={templatesOpen} onClose={() => setTemplatesOpen(false)} onApplied={showResult} />
    </section>
  );
}

/** Matching entries across all floors, grouped by floor and room. */
function SearchResults({ results, sections, onCopied, onClear, query }) {
  if (!results.length) {
    return (
      <EmptyState
        compact
        title={t('No matching entries')}
        description={t('Nothing matches “{query}”.', { query: query.trim() })}
        action={<Button onClick={onClear}>{t('Clear search')}</Button>}
      />
    );
  }
  return (
    <Stack spacing={1.5}>
      {results.map(({ section, areas }) => (
        <Box key={section.id}>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.75 }}>{section.name}</Typography>
          <Stack spacing={1}>
            {areas.map(({ area, items }) => (
              <AreaPanel
                key={area.id}
                section={section}
                area={area}
                index={section.areas.indexOf(area)}
                sections={sections}
                open
                visibleItems={items}
                onToggle={() => {}}
                onCopied={onCopied}
              />
            ))}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}
