import { useEffect, useState } from 'react';
import { Calendar, Edit3, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/controls';
import { ENQUIRY_STAGES, getFollowUpStatus, isValidIsoDate } from '@/lib/enquiry';
import { formatIsoDate } from '@/lib/format';
import type { Enquiry, EnquiryStage } from '@/types/enquiry';

interface EnquiryDetailModalProps {
  enquiry: Enquiry | null;
  todayIso: string;
  onClose: () => void;
  onEdit: (enquiry: Enquiry) => void;
  onStageChange: (id: string, stage: EnquiryStage) => void;
  onReschedule: (id: string, nextDate: string) => void;
  onDelete: (id: string) => void;
}

const STAGE_BADGE: Record<EnquiryStage, 'navy' | 'sky' | 'emerald' | 'default'> = {
  New: 'navy',
  Quoted: 'sky',
  Won: 'emerald',
  Lost: 'default',
};

export function EnquiryDetailModal({
  enquiry,
  todayIso,
  onClose,
  onEdit,
  onStageChange,
  onReschedule,
  onDelete,
}: EnquiryDetailModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dateInput, setDateInput] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmDelete(false);
    setDateError(null);
    setDateInput(enquiry?.followUpDate ?? '');
  }, [enquiry]);

  useEffect(() => {
    if (!enquiry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enquiry, onClose]);

  if (!enquiry) return null;

  const fuStatus = getFollowUpStatus(enquiry, todayIso);

  const handleSaveDate = () => {
    if (!isValidIsoDate(dateInput)) {
      setDateError('Enter a valid date (YYYY-MM-DD).');
      return;
    }
    setDateError(null);
    onReschedule(enquiry.id, dateInput);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="enquiry-detail-title"
        className="relative z-10 w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="enquiry-detail-title" className="text-sm font-semibold text-slate-900">
                {enquiry.customerName}
              </h2>
              <Badge variant={STAGE_BADGE[enquiry.stage]}>{enquiry.stage}</Badge>
              {enquiry.isDemo && <Badge variant="amber">Demo</Badge>}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {enquiry.id} · Created {new Date(enquiry.createdAt).toLocaleString()}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close details">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-4 px-5 py-4 text-xs">
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200/80 bg-slate-50/60 p-3">
            <div>
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Contact</div>
              <div className="mt-0.5 text-slate-800">{enquiry.contact}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Mode &amp; Lane</div>
              <div className="mt-0.5 font-medium text-slate-800">
                {enquiry.mode} · {enquiry.origin} → {enquiry.destination}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Expected Volume</div>
              <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                {enquiry.expectedVolume} {enquiry.volumeUnit}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Follow-up Status</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="text-slate-800">{formatIsoDate(enquiry.followUpDate)}</span>
                {fuStatus === 'overdue' && <Badge variant="rose">Overdue</Badge>}
                {fuStatus === 'due_today' && <Badge variant="amber">Due Today</Badge>}
                {fuStatus === 'upcoming' && <Badge variant="sky">Upcoming</Badge>}
                {fuStatus === 'closed' && <Badge variant="default">Closed</Badge>}
              </div>
            </div>
          </div>

          {/* Stage controls */}
          <div>
            <div className="mb-1.5 text-[10px] font-semibold text-slate-500 uppercase">
              Move Stage
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ENQUIRY_STAGES.map((stage) => {
                const active = enquiry.stage === stage;
                return (
                  <button
                    key={stage}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onStageChange(enquiry.id, stage)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2942]/30 cursor-pointer ${
                      active
                        ? 'border-[#0f2942] bg-[#0f2942] text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {stage}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reschedule follow-up */}
          <div className="rounded-lg border border-slate-200/80 p-3">
            <label htmlFor="detail-reschedule" className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold text-slate-500 uppercase">
              <Calendar className="h-3 w-3" />
              Reschedule Follow-up Date
            </label>
            <div className="flex gap-2">
              <Input
                id="detail-reschedule"
                type="date"
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                className="flex-1"
              />
              <Button type="button" variant="outline" size="sm" onClick={handleSaveDate}>
                Update Date
              </Button>
            </div>
            {dateError && (
              <p role="alert" className="mt-1 text-[11px] font-medium text-rose-700">
                {dateError}
              </p>
            )}
          </div>

          {/* Delete with confirmation */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            {confirmDelete ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-rose-700">
                  Delete {enquiry.id} permanently?
                </span>
                <Button
                  type="button"
                  size="sm"
                  className="bg-rose-700 hover:bg-rose-800"
                  onClick={() => {
                    onDelete(enquiry.id);
                    onClose();
                  }}
                >
                  Confirm Delete
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-rose-700 hover:bg-rose-50"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Enquiry
              </Button>
            )}

            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onEdit(enquiry)}>
                <Edit3 className="h-3.5 w-3.5" />
                Edit
              </Button>
              <Button type="button" size="sm" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
