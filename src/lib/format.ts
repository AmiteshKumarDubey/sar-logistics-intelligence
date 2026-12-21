import type { Currency } from '@/types/shipment';

const INR_FULL = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const INR_WHOLE = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const INT_IN = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

export function formatInrExact(value: number): string {
  return INR_FULL.format(value);
}

export function formatInrWhole(value: number): string {
  return INR_WHOLE.format(value);
}

/** Compact Indian currency format (Cr = 10^7, L = 10^5, K = 10^3). */
export function formatInrCompact(value: number): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)} K`;
  return `${sign}₹${abs.toFixed(0)}`;
}

/** Single-line compact axis tick label (no spaces so Recharts ticks never wrap). */
export function formatInrAxis(value: number): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs === 0) return '0';
  if (abs >= 1e7) {
    const cr = abs / 1e7;
    return `${sign}${cr >= 10 ? cr.toFixed(0) : cr.toFixed(1)}Cr`;
  }
  if (abs >= 1e5) {
    const lk = abs / 1e5;
    return `${sign}${lk >= 10 ? lk.toFixed(0) : lk.toFixed(1)}L`;
  }
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(0)}K`;
  return `${sign}${abs.toFixed(0)}`;
}

export function formatNativeCurrency(value: number, currency: Currency): string {
  if (currency === 'INR') return INR_WHOLE.format(value);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(value: number): string {
  return INT_IN.format(value);
}

export function formatPercent(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function formatDays(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)} d`;
}

export function formatIsoDate(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
