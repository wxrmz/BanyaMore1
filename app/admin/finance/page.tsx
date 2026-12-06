import FinanceReport from '@/components/FinanceReport';
import FinanceShell from '@/components/FinanceShell';

export default function FinancePage() {
  return (
    <FinanceShell title="Финансовый отчёт">
      <FinanceReport />
    </FinanceShell>
  );
}
