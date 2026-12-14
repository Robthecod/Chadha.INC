import { useState } from 'react';
import { Building2, Pencil, Plus, Star } from 'lucide-react';
import type { Company, CompanyInput } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { PageHeader, Card, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/errors';

const blank: CompanyInput = {
  name: '',
  address: '',
  gstin: '',
  phone: '',
  email: '',
  website: '',
  logoUrl: '',
  isDefault: false,
};

function CompanyFormModal({
  open,
  company,
  onClose,
  onSaved,
}: {
  open: boolean;
  company: Company | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { db } = useAppData();
  const toast = useToast();
  const [form, setForm] = useState<CompanyInput>(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  // Load the record once per opening, without an effect round-trip.
  if (open && loadedId !== (company?.id ?? 'new')) {
    setLoadedId(company?.id ?? 'new');
    setForm(
      company
        ? {
            name: company.name,
            address: company.address ?? '',
            gstin: company.gstin ?? '',
            phone: company.phone ?? '',
            email: company.email ?? '',
            website: company.website ?? '',
            logoUrl: company.logoUrl ?? '',
            isDefault: company.isDefault,
          }
        : blank,
    );
    setError(null);
  }

  const update = (key: keyof CompanyInput, value: string | boolean) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      await db.saveCompany(form, company?.id);
      toast.success(company ? 'Company updated' : 'Company added', 'Documents can use it right away.');
      onSaved();
      onClose();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={company ? `Edit ${company.name}` : 'New company'}
      description="These details print as the letterhead on exported documents."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={busy}>
            {company ? 'Save changes' : 'Add company'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-800">
            {error}
          </div>
        ) : null}

        <Field label="Company name" required htmlFor="companyName">
          <Input
            id="companyName"
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="Chadha INC"
          />
        </Field>

        <Field label="Registered address" htmlFor="companyAddress">
          <Textarea
            id="companyAddress"
            rows={3}
            value={form.address ?? ''}
            onChange={(event) => update('address', event.target.value)}
            placeholder="Street, city, state, PIN, country"
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="GSTIN" htmlFor="companyGstin">
            <Input
              id="companyGstin"
              value={form.gstin ?? ''}
              onChange={(event) => update('gstin', event.target.value)}
              placeholder="27ABCDE1234F1Z5"
            />
          </Field>
          <Field label="Phone" htmlFor="companyPhone">
            <Input
              id="companyPhone"
              value={form.phone ?? ''}
              onChange={(event) => update('phone', event.target.value)}
            />
          </Field>
          <Field label="Email" htmlFor="companyEmail">
            <Input
              id="companyEmail"
              type="email"
              value={form.email ?? ''}
              onChange={(event) => update('email', event.target.value)}
            />
          </Field>
          <Field label="Website" htmlFor="companyWebsite">
            <Input
              id="companyWebsite"
              value={form.website ?? ''}
              onChange={(event) => update('website', event.target.value)}
            />
          </Field>
        </div>

        <Field label="Logo URL" htmlFor="companyLogo" hint="Paste a link to the logo image used on exports.">
          <Input
            id="companyLogo"
            value={form.logoUrl ?? ''}
            onChange={(event) => update('logoUrl', event.target.value)}
            placeholder="/__local-data/photos/logo.png"
          />
        </Field>

        <label className="flex items-center gap-2 text-[13px] text-slate-700">
          <input
            type="checkbox"
            className="h-3.5 w-3.5 rounded border-slate-300"
            checked={Boolean(form.isDefault)}
            onChange={(event) => update('isDefault', event.target.checked)}
          />
          Use this company by default on new documents
        </label>
      </div>
    </Modal>
  );
}

export function CompaniesPage() {
  const { db, version } = useAppData();
  const { data, loading, error, reload } = useAsync(() => db.listCompanies(), [version]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);

  const companies = data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Companies"
        description="The businesses you trade as. Each document uses the company it belongs to for its header, footer and GSTIN."
        actions={
          <Button
            variant="primary"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            Add company
          </Button>
        }
      />

      {error ? <InlineError message={error} onRetry={reload} /> : null}

      {loading ? (
        <LoadingState label="Loading companies…" />
      ) : companies.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title="No companies yet"
          description="Add the business details once, then every order and invoice can use them."
        />
      ) : (
        <Card padded={false}>
          <ul className="divide-y divide-slate-100">
            {companies.map((company) => (
              <li key={company.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[14px] font-semibold text-slate-900">
                    {company.name}
                    {company.isDefault ? (
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-accent-700">
                        <Star className="h-3 w-3" /> Default
                      </span>
                    ) : null}
                  </p>
                  {company.address ? (
                    <p className="mt-0.5 whitespace-pre-line text-[13px] leading-relaxed text-slate-600">
                      {company.address}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[13px] text-slate-500">No address recorded.</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {company.gstin ? <Badge tone="outline">GSTIN {company.gstin}</Badge> : null}
                    {company.phone ? <Badge tone="neutral">{company.phone}</Badge> : null}
                    {company.email ? <Badge tone="neutral">{company.email}</Badge> : null}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Pencil className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setEditing(company);
                    setFormOpen(true);
                  }}
                >
                  Edit
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <CompanyFormModal
        open={formOpen}
        company={editing}
        onClose={() => setFormOpen(false)}
        onSaved={reload}
      />
    </div>
  );
}
