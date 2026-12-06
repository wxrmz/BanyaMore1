import FinanceMapping from '@/components/FinanceMapping';
import FinanceShell from '@/components/FinanceShell';

export default function FinanceMappingPage() {
  return (
    <FinanceShell title="Сопоставление статей">
      <FinanceMapping />
    </FinanceShell>
  );
}
