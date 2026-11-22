import { useBilling } from '../../state/BillingContext.jsx';
import { useNotify } from '../../components/ui';
import { billLabel, isSheet } from '../../domain/bill-kinds.js';
import { inUseBills } from '../../domain/sheet-billing.js';
import { tr as t } from '../../i18n/translate.js';

/**
 * A measurement that a bill uses cannot be deleted from its sheet, until that bill is settled (submitted) or no longer has
 * it. `blocked(ids)` is true (with a message saying which bills) when any of the measurement ids is in use.
 * It looks at the open sheet unless another `sheet` is given.
 */
export function useMeasurementGuard() {
  const { data, bill: open } = useBilling();
  const notify = useNotify();
  return (ids, sheet = open) => {
    if (!isSheet(sheet)) return false;
    const used = inUseBills(data.bills, sheet, ids);
    if (!used.length) return false;
    notify(t('Used in {bills}. It can be deleted once those bills are settled, or after the works are taken off them.', { bills: used.map((entry) => billLabel(entry, t)).join(', ') }), 'warning');
    return true;
  };
}
