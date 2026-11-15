import { useEffect, useState } from 'react';
import type { ZodIssue } from 'zod';
import type { Buyer, Supplier } from '@/types/domain';
import { supplierSchema } from '@/lib/validation';
import { errorMessage } from '@/lib/errors';
import { useAppData } from '@/state/AppDataContext';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';

interface PartnerFormState {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  country: string;
  address: string;
  notes: string;
}

function toErrorMap(issues: ZodIssue[]): Record<string, string> {
  const map: Record<string, string> = {};
  issues.forEach((issue) => {
    const key = issue.path.join('.');
    if (key && !map[key]) map[key] = issue.message;
  });
  return map;
}

export function PartnerFormModal({
  open,
  onClose,
  kind,
  partner,
}: {
  open: boolean;
  onClose: () => void;
  kind: 'supplier' | 'buyer';
  partner: Supplier | Buyer | null;
}) {
  const { db, refresh } = useAppData();
  const toast = useToast();
  const [form, setForm] = useState<PartnerFormState>({
    name: '',
    contactName: '',
    email: '',
    phone: '',
    country: kind === 'supplier' ? 'India' : '',
    address: '',
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      partner
        ? {
            name: partner.name,
            contactName: partner.contactName ?? '',
            email: partner.email ?? '',
            phone: partner.phone ?? '',
            country: partner.country,
            address: partner.address ?? '',
            notes: partner.notes ?? '',
          }
        : {
            name: '',
            contactName: '',
            email: '',
            phone: '',
            country: kind === 'supplier' ? 'India' : '',
            address: '',
            notes: '',
          },
    );
    setErrors({});
    setFormError(null);
  }, [open, partner, kind]);

  const update = <K extends keyof PartnerFormState>(key: K, value: PartnerFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async () => {
    setFormError(null);
    const payload = {
      name: form.name,
      contactName: form.contactName || null,
      email: form.email || null,
      phone: form.phone || null,
      country: form.country,
      address: form.address || null,
      notes: form.notes || null,
    };

    const parsed = supplierSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(toErrorMap(parsed.error.issues));
      setFormError('Check the highlighted fields before saving.');
      return;
    }

    setErrors({});
    setBusy(true);
    try {
      if (kind === 'supplier') {
        await db.saveSupplier(parsed.data, partner?.id);
      } else {
        await db.saveBuyer(parsed.data, partner?.id);
      }
      toast.success(
        `${kind === 'supplier' ? 'Supplier' : 'Buyer'} ${partner ? 'updated' : 'created'}`,
        parsed.data.name,
      );
      refresh();
      onClose();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const label = kind === 'supplier' ? 'Supplier' : 'Buyer';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={partner ? `Edit ${partner.name}` : `New ${kind}`}
      description={`Contact and commercial details for this ${kind}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={busy}>
            {partner ? 'Save changes' : `Create ${kind}`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {formError ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-800">
            {formError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={`${label} name`} required htmlFor="partner-name" error={errors.name} className="sm:col-span-2">
            <Input
              id="partner-name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder={kind === 'supplier' ? 'Shakti Brake Systems Pvt. Ltd.' : 'Drakensberg Motor Spares (Pty) Ltd'}
              invalid={Boolean(errors.name)}
            />
          </Field>
          <Field label="Contact person" htmlFor="partner-contact" error={errors.contactName}>
            <Input
              id="partner-contact"
              value={form.contactName}
              onChange={(event) => update('contactName', event.target.value)}
            />
          </Field>
          <Field label="Country" required htmlFor="partner-country" error={errors.country}>
            <Input
              id="partner-country"
              value={form.country}
              onChange={(event) => update('country', event.target.value)}
              invalid={Boolean(errors.country)}
              placeholder="India"
            />
          </Field>
          <Field label="Email" htmlFor="partner-email" error={errors.email}>
            <Input
              id="partner-email"
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              invalid={Boolean(errors.email)}
            />
          </Field>
          <Field label="Phone" htmlFor="partner-phone" error={errors.phone}>
            <Input
              id="partner-phone"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
            />
          </Field>
          <Field label="Address" htmlFor="partner-address" error={errors.address} className="sm:col-span-2">
            <Textarea
              id="partner-address"
              value={form.address}
              onChange={(event) => update('address', event.target.value)}
              rows={2}
            />
          </Field>
          <Field label="Notes" htmlFor="partner-notes" error={errors.notes} className="sm:col-span-2">
            <Textarea
              id="partner-notes"
              value={form.notes}
              onChange={(event) => update('notes', event.target.value)}
              rows={3}
            />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
