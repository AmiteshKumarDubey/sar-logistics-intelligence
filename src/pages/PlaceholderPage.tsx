import { ArrowLeft, ClipboardList, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { AppPage } from '@/types/shipment';

interface PlaceholderPageProps {
  page: Exclude<AppPage, 'overview'>;
  onBackToOverview: () => void;
}

export function PlaceholderPage({ page, onBackToOverview }: PlaceholderPageProps) {
  const isDq = page === 'data-quality';
  const Icon = isDq ? ShieldCheck : ClipboardList;

  return (
    <Card className="mx-auto max-w-2xl p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0f2942]/8 text-[#0f2942]">
        <Icon className="h-6 w-6" />
      </div>
      <div className="mt-4 flex justify-center">
        <Badge variant="navy">{isDq ? 'Scheduled · Phase 4' : 'Scheduled · Phase 5'}</Badge>
      </div>
      <h2 className="mt-3 text-lg font-semibold tracking-tight text-slate-900">
        {isDq ? 'Data Quality Report' : 'Enquiry Tracker (CRM Slice)'}
      </h2>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
        {isDq
          ? 'This page is intentionally not implemented yet in Phase 3. Full audit findings are already available in docs/data-audit.md and src/data/audit_summary.json, and will be rendered interactively in Phase 4.'
          : 'This CRM page is intentionally not implemented yet in Phase 3. It will add persistent LocalStorage enquiry logging, stage workflow (New → Quoted → Won / Lost), and Due Today / Overdue follow-up queues in Phase 5.'}
      </p>

      <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50/80 p-4 text-left text-xs text-slate-600">
        <div className="font-semibold text-slate-800">Planned scope</div>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          {isDq ? (
            <>
              <li>All 11 audited issue categories with real example job numbers</li>
              <li>Before-vs-after INR, USD, and AED reconciliation waterfall</li>
              <li>Date-swap evidence and ambiguous Excel serial date breakdown</li>
              <li>Branch source-remediation checklist by owner</li>
            </>
          ) : (
            <>
              <li>Validated enquiry entry form (customer, contact, mode, lane, volume, follow-up)</li>
              <li>Inline stage transitions: New → Quoted → Won / Lost</li>
              <li>Due Today &amp; Overdue follow-up alerts (excluding closed Won/Lost)</li>
              <li>Browser LocalStorage persistence with schema versioning</li>
            </>
          )}
        </ul>
      </div>

      <div className="mt-6">
        <Button onClick={onBackToOverview}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Overview Dashboard
        </Button>
      </div>
    </Card>
  );
}
