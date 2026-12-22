import React, { useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  Menu,
  ShieldCheck,
  Ship,
  X,
  SlidersHorizontal,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { AppPage, FxRates } from '@/types/shipment';

interface AppShellProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  fxRates: FxRates;
  asOfDate: string;
  onOpenAssumptions: () => void;
  children: React.ReactNode;
}

interface NavItem {
  id: AppPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'data-quality', label: 'Data Quality', icon: ShieldCheck },
  { id: 'enquiries', label: 'Enquiry Tracker', icon: ClipboardList },
];

export function AppShell({
  activePage,
  onNavigate,
  fxRates,
  asOfDate,
  onOpenAssumptions,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const isCrm = activePage === 'enquiries';

  const pageTitle =
    activePage === 'overview'
      ? 'Sales & Operations Overview'
      : activePage === 'data-quality'
        ? 'Data Quality Report'
        : 'Enquiry Tracker';

  const pageSubtitle =
    activePage === 'overview'
      ? 'Executive snapshot on audited shipment records (Sep–Nov 2026)'
      : activePage === 'data-quality'
        ? 'Audit findings, reconciliation & branch remediation'
        : 'Manage new freight enquiries, stages & daily follow-ups';

  const handleSelect = (page: AppPage) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Deep Navy Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col bg-[#0f2942] text-slate-100 transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="flex h-8.5 w-8.5 items-center justify-center rounded-lg bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/30">
              <Ship className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-[13px] font-semibold tracking-tight text-white">
                SAR Logistics
              </div>
              <div className="text-[10px] font-medium tracking-[0.08em] text-slate-300/80 uppercase">
                Intelligence
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary navigation">
          <div className="px-3 pb-2 text-[10px] font-semibold tracking-[0.08em] text-slate-400 uppercase">
            Workspace
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={cn(
                  'flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors cursor-pointer',
                  isActive
                    ? 'bg-white/14 text-white shadow-xs ring-1 ring-white/10'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={cn(
                      'h-4 w-4',
                      isActive ? 'text-teal-300' : 'text-slate-400'
                    )}
                  />
                  {item.label}
                </span>
                {item.badge && (
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-slate-300 uppercase">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          {isCrm ? (
            <div className="rounded-lg bg-white/6 p-3 text-[11px] leading-relaxed text-slate-300 ring-1 ring-white/8">
              <div className="font-semibold text-white">CRM Storage Notice</div>
              <p className="mt-1 text-slate-300/85">
                Enquiries persist in this browser via LocalStorage. Follow-ups use your local calendar date.
              </p>
              <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2 text-[10px] text-slate-300">
                <span>Prototype</span>
                <span className="text-teal-300">No backend auth</span>
              </div>
            </div>
          ) : (
            <div className="rounded-lg bg-white/6 p-3 text-[11px] leading-relaxed text-slate-300 ring-1 ring-white/8">
              <div className="font-semibold text-white">Source Governance</div>
              <p className="mt-1 text-slate-300/85">
                1,500 unique jobs derived from raw workbook via Python ETL. Customer names pseudonymized (CUST-001–CUST-080).
              </p>
              <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2 text-[10px] text-slate-300">
                <span>As of {asOfDate}</span>
                <span className="text-teal-300">Sep–Nov 2026</span>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-200/90 bg-white/95 px-4 py-2.5 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
                {pageTitle}
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block">{pageSubtitle}</p>
            </div>
          </div>

          {!isCrm && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="navy" className="hidden sm:inline-flex">
                As of {asOfDate}
              </Badge>
              <Badge variant="outline" className="hidden md:inline-flex tabular-nums">
                USD ₹{fxRates.USD.toFixed(2)} · AED ₹{fxRates.AED.toFixed(2)}
              </Badge>
              <Button variant="outline" size="sm" onClick={onOpenAssumptions}>
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Assumptions &amp; FX
              </Button>
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
