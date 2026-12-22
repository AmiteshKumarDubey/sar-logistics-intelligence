import { useEffect, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/controls';
import { ENQUIRY_MODES, validateEnquiryInput, VOLUME_UNITS } from '@/lib/enquiry';
import type {
  Enquiry,
  EnquiryFormInput,
  EnquiryMode,
  EnquiryValidationErrors,
  VolumeUnit,
} from '@/types/enquiry';

interface EnquiryFormModalProps {
  open: boolean;
  editing: Enquiry | null;
  defaultFollowUpDate: string;
  onClose: () => void;
  onSubmit: (input: EnquiryFormInput, editingId: string | null) => void;
}

const EMPTY_FORM = (defaultDate: string): EnquiryFormInput => ({
  customerName: '',
  contact: '',
  mode: 'Sea',
  origin: '',
  destination: '',
  expectedVolume: '',
  volumeUnit: 'TEU',
  followUpDate: defaultDate,
});

export function EnquiryFormModal({
  open,
  editing,
  defaultFollowUpDate,
  onClose,
  onSubmit,
}: EnquiryFormModalProps) {
  const [form, setForm] = useState<EnquiryFormInput>(EMPTY_FORM(defaultFollowUpDate));
  const [errors, setErrors] = useState<EnquiryValidationErrors>({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSubmitted(false);
    setErrors({});
    if (editing) {
      setForm({
        customerName: editing.customerName,
        contact: editing.contact,
        mode: editing.mode,
        origin: editing.origin,
        destination: editing.destination,
        expectedVolume: String(editing.expectedVolume),
        volumeUnit: editing.volumeUnit,
        followUpDate: editing.followUpDate,
      });
    } else {
      setForm(EMPTY_FORM(defaultFollowUpDate));
    }
  }, [open, editing, defaultFollowUpDate]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const updateField = <K extends keyof EnquiryFormInput>(
    key: K,
    value: EnquiryFormInput[K]
  ) => {
    const next = { ...form, [key]: value };
    // Helpful default unit swap when creating a new enquiry and switching Air <-> Sea
    if (!editing && key === 'mode') {
      if (value === 'Air' && (form.volumeUnit === 'TEU' || form.volumeUnit === 'CBM')) {
        next.volumeUnit = 'kg';
      } else if (value === 'Sea' && form.volumeUnit === 'kg') {
        next.volumeUnit = 'TEU';
      }
    }
    setForm(next);
    if (submitted) {
      setErrors(validateEnquiryInput(next));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const nextErrors = validateEnquiryInput(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    onSubmit(form, editing ? editing.id : null);
  };

  const fieldError = (key: keyof EnquiryFormInput) =>
    errors[key] ? (
      <p
        id={`err-${key}`}
        role="alert"
        className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-700"
      >
        <AlertCircle className="h-3 w-3 shrink-0" />
        {errors[key]}
      </p>
    ) : null;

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
        aria-labelledby="enquiry-form-title"
        className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="enquiry-form-title" className="text-sm font-semibold text-slate-900">
              {editing ? `Edit Enquiry (${editing.id})` : 'Add New Enquiry'}
            </h2>
            <p className="text-[11px] text-slate-500">
              {editing
                ? 'Update shipment details or follow-up schedule.'
                : 'Initial stage is set to New automatically with a unique ID.'}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close form">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
          <div>
            <label htmlFor="enq-customer" className="mb-1 block text-[11px] font-semibold text-slate-700">
              Customer Name <span className="text-rose-600">*</span>
            </label>
            <Input
              id="enq-customer"
              placeholder="e.g., Sunrise Textiles Pvt Ltd"
              value={form.customerName}
              onChange={(e) => updateField('customerName', e.target.value)}
              aria-invalid={Boolean(errors.customerName)}
              aria-describedby={errors.customerName ? 'err-customerName' : undefined}
            />
            {fieldError('customerName')}
          </div>

          <div>
            <label htmlFor="enq-contact" className="mb-1 block text-[11px] font-semibold text-slate-700">
              Contact Information <span className="text-rose-600">*</span>
            </label>
            <Input
              id="enq-contact"
              placeholder="Name, email, or phone number"
              value={form.contact}
              onChange={(e) => updateField('contact', e.target.value)}
              aria-invalid={Boolean(errors.contact)}
              aria-describedby={errors.contact ? 'err-contact' : undefined}
            />
            {fieldError('contact')}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="enq-mode" className="mb-1 block text-[11px] font-semibold text-slate-700">
                Mode <span className="text-rose-600">*</span>
              </label>
              <Select
                id="enq-mode"
                value={form.mode}
                onChange={(e) => updateField('mode', e.target.value as EnquiryMode)}
              >
                {ENQUIRY_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m} Freight
                  </option>
                ))}
              </Select>
              {fieldError('mode')}
            </div>

            <div>
              <label htmlFor="enq-origin" className="mb-1 block text-[11px] font-semibold text-slate-700">
                Origin <span className="text-rose-600">*</span>
              </label>
              <Input
                id="enq-origin"
                placeholder={form.mode === 'Air' ? 'e.g., BOM' : 'e.g., INNSA'}
                value={form.origin}
                onChange={(e) => updateField('origin', e.target.value)}
                aria-invalid={Boolean(errors.origin)}
                aria-describedby={errors.origin ? 'err-origin' : undefined}
              />
              {fieldError('origin')}
            </div>

            <div>
              <label htmlFor="enq-destination" className="mb-1 block text-[11px] font-semibold text-slate-700">
                Destination <span className="text-rose-600">*</span>
              </label>
              <Input
                id="enq-destination"
                placeholder={form.mode === 'Air' ? 'e.g., FRA' : 'e.g., NLRTM'}
                value={form.destination}
                onChange={(e) => updateField('destination', e.target.value)}
                aria-invalid={Boolean(errors.destination)}
                aria-describedby={errors.destination ? 'err-destination' : undefined}
              />
              {fieldError('destination')}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="enq-volume" className="mb-1 block text-[11px] font-semibold text-slate-700">
                Expected Volume <span className="text-rose-600">*</span>
              </label>
              <Input
                id="enq-volume"
                type="number"
                step="any"
                min="0.01"
                placeholder={form.mode === 'Air' ? 'e.g., 500' : 'e.g., 2'}
                value={form.expectedVolume}
                onChange={(e) => updateField('expectedVolume', e.target.value)}
                aria-invalid={Boolean(errors.expectedVolume)}
                aria-describedby={errors.expectedVolume ? 'err-expectedVolume' : undefined}
              />
              {fieldError('expectedVolume')}
            </div>

            <div>
              <label htmlFor="enq-unit" className="mb-1 block text-[11px] font-semibold text-slate-700">
                Unit <span className="text-rose-600">*</span>
              </label>
              <Select
                id="enq-unit"
                value={form.volumeUnit}
                onChange={(e) => updateField('volumeUnit', e.target.value as VolumeUnit)}
              >
                {VOLUME_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Select>
              {fieldError('volumeUnit')}
            </div>

            <div>
              <label htmlFor="enq-followup" className="mb-1 block text-[11px] font-semibold text-slate-700">
                Follow-up Date <span className="text-rose-600">*</span>
              </label>
              <Input
                id="enq-followup"
                type="date"
                value={form.followUpDate}
                onChange={(e) => updateField('followUpDate', e.target.value)}
                aria-invalid={Boolean(errors.followUpDate)}
                aria-describedby={errors.followUpDate ? 'err-followUpDate' : undefined}
              />
              {fieldError('followUpDate')}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">
              {editing ? 'Save Changes' : 'Create Enquiry'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
