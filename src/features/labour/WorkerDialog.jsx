import { useState } from 'react';
import Button from '@mui/material/Button';
import Grid from '@mui/material/Grid';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import FormControlLabel from '@mui/material/FormControlLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import { ResponsiveDialog, TextField } from '../../components/ui';
import { formatCurrency } from '../../domain/formatters.js';
import { getWorkerErrors, localToday } from '../../domain/labour.js';
import { tr as t } from '../../i18n/translate.js';

/** Add or edit a worker. `marks` is the worker's filled days ({ date, wage, closed }), used when the wage changes. */
export default function WorkerDialog({ open, worker, marks = [], projects = [], defaultProjectId = '', onSave, onClose }) {
  return (
    <ResponsiveDialog open={open} title={worker ? t('Edit worker') : t('Add worker')} onClose={onClose} maxWidth="xs">
      {open && <WorkerForm key={worker?.id || 'new'} initial={worker} marks={marks} projects={projects} defaultProjectId={defaultProjectId} onSave={onSave} onClose={onClose} />}
    </ResponsiveDialog>
  );
}

function WorkerForm({ initial, marks, projects, defaultProjectId, onSave, onClose }) {
  const [values, setValues] = useState(() => ({ name: '', role: '', phone: '', joinedOn: localToday(), ...initial, dailyWage: String(initial?.dailyWage ?? ''), projectIds: initial ? (initial.projectIds || []) : (defaultProjectId ? [defaultProjectId] : []) }));
  const [submitted, setSubmitted] = useState(false);
  const [askWage, setAskWage] = useState(false);
  const [updateFilled, setUpdateFilled] = useState(false);
  const firstMark = marks[0]?.date || '';
  const today = localToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [range, setRange] = useState({ from: firstMark > monthStart ? firstMark : monthStart, to: today });
  const errors = getWorkerErrors(values, { requireProject: !initial });
  if (!errors.joinedOn && firstMark && values.joinedOn > firstMark) errors.joinedOn = t('Attendance is filled from {date}, so the joining date cannot be later.', { date: firstMark });
  const update = (field) => (value) => setValues((current) => ({ ...current, [field]: value }));

  function save(event) {
    event.preventDefault();
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return;
    // A changed wage with days already filled: ask whether those days should take the new wage too.
    if (initial && Number(values.dailyWage) !== Number(initial.dailyWage) && marks.some((mark) => !mark.closed)) { setAskWage(true); return; }
    finish(null);
  }

  function finish(reprice) {
    onSave({ name: values.name.trim(), role: values.role.trim(), phone: values.phone.trim(), dailyWage: Number(values.dailyWage), joinedOn: values.joinedOn || '', projectIds: values.projectIds }, reprice);
  }

  const newWage = Number(values.dailyWage) || 0;
  const inRange = marks.filter((mark) => !mark.closed && mark.date >= range.from && mark.date <= range.to && mark.wage !== newWage);
  const rangeOk = Boolean(range.from) && Boolean(range.to) && range.from <= range.to;

  if (askWage) {
    return (
      <Grid container spacing={2} sx={{ pt: 1 }}>
        <Grid size={12}>
          <Typography sx={{ fontWeight: 600 }}>{t('Wage changes from {from} to {to} a day.', { from: formatCurrency(initial.dailyWage), to: formatCurrency(newWage) })}</Typography>
          <Typography variant="body2" color="text.secondary">{t('What about the days already filled in the timesheet?')}</Typography>
        </Grid>
        <Grid size={12}>
          <RadioGroup value={updateFilled ? 'filled' : 'new'} onChange={(event) => setUpdateFilled(event.target.value === 'filled')}>
            <FormControlLabel value="new" control={<Radio />} label={t('Only new entries from now on')} />
            <FormControlLabel value="filled" control={<Radio />} label={t('Also update the filled days')} />
          </RadioGroup>
        </Grid>
        {updateFilled && (
          <>
            <Grid size={6}>
              <TextField label={t('From date')} type="date" value={range.from} onChange={(value) => setRange((current) => ({ ...current, from: value }))} slotProps={{ htmlInput: { min: firstMark, max: range.to || today } }} />
            </Grid>
            <Grid size={6}>
              <TextField label={t('To date')} type="date" value={range.to} onChange={(value) => setRange((current) => ({ ...current, to: value }))} slotProps={{ htmlInput: { min: range.from || firstMark, max: today } }} />
            </Grid>
            <Grid size={12} sx={{ color: 'text.secondary', typography: 'caption' }}>
              {rangeOk ? t('{count} filled days will change to {wage} a day. Closed months are not changed.', { count: inRange.length, wage: formatCurrency(newWage) }) : t('Choose a valid date range.')}
            </Grid>
          </>
        )}
        <Grid size={12} sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
          <Button onClick={() => setAskWage(false)}>{t('Back')}</Button>
          <Button variant="contained" disabled={updateFilled && !rangeOk} onClick={() => finish(updateFilled ? range : null)}>{t('Save')}</Button>
        </Grid>
      </Grid>
    );
  }

  return (
    <Grid container spacing={2} component="form" onSubmit={save} noValidate sx={{ pt: 1 }}>
      <Grid size={12}>
        <TextField label={t('Name')} required value={values.name} error={submitted ? errors.name : ''} onChange={update('name')} autoFocus />
      </Grid>
      <Grid size={6}>
        <TextField label={t('Daily wage (₹)')} required type="number" min="0" step="any" value={values.dailyWage} error={submitted ? errors.dailyWage : ''} onChange={update('dailyWage')} />
      </Grid>
      <Grid size={6}>
        <TextField label={t('Work (optional)')} placeholder={t('e.g. Mason, Helper')} value={values.role} onChange={update('role')} />
      </Grid>
      <Grid size={12}>
        <TextField label={t('Mobile (optional)')} type="tel" value={values.phone} onChange={update('phone')} />
      </Grid>
      <Grid size={12}>
        <TextField label={t('Joining date')} type="date" value={values.joinedOn} error={submitted ? errors.joinedOn : ''} onChange={update('joinedOn')} slotProps={{ htmlInput: { max: today } }} helperText={t('The day the worker really started. Choose an earlier date if the site was already running, then fill the timesheet for those days.')} />
      </Grid>
      {!initial && projects.length === 0 && (
        <Grid size={12}>
          <Typography variant="body2" color={submitted ? 'error' : 'text.secondary'}>{t('Create a project first, then add workers to it.')}</Typography>
        </Grid>
      )}
      {projects.length > 0 && (
        <Grid size={12}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.75 }}>{t('Works on')}</Typography>
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
            {projects.map((project) => {
              const on = values.projectIds.includes(project.id);
              return (
                <Chip
                  key={project.id}
                  label={project.name}
                  color={on ? 'primary' : 'default'}
                  variant={on ? 'filled' : 'outlined'}
                  aria-pressed={on}
                  onClick={() => setValues((current) => ({ ...current, projectIds: on ? current.projectIds.filter((id) => id !== project.id) : [...current.projectIds, project.id] }))}
                />
              );
            })}
          </Stack>
          {submitted && errors.projectIds && <Typography variant="caption" color="error" component="p" sx={{ mt: 0.5 }}>{errors.projectIds}</Typography>}
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>{t('The worker shows only on the projects ticked here. Tick more than one if they move between sites.')}</Typography>
        </Grid>
      )}
      {initial && (
        <Grid size={12} sx={{ color: 'text.secondary', typography: 'caption' }}>
          {t('If you change the wage, you will be asked whether the days already filled should take the new wage too.')}
        </Grid>
      )}
      <Grid size={12} sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
        <Button onClick={onClose}>{t('Cancel')}</Button>
        <Button type="submit" variant="contained">{t('Save')}</Button>
      </Grid>
    </Grid>
  );
}
