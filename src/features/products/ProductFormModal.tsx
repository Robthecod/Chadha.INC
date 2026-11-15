import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import type { ZodIssue } from 'zod';
import type { IdentifierType, ProductRecord, ProductInput, Supplier } from '@/types/domain';
import { productSchema } from '@/lib/validation';
import { errorMessage } from '@/lib/errors';
import { useAppData } from '@/state/AppDataContext';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea, Checkbox } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { deleteProductPhoto, isLocalProductPhoto, uploadProductPhoto } from './productPhoto';

interface IdentifierRow {
  typeKey: string;
  value: string;
}

interface SupplierRow {
  supplierId: string;
  supplierPartNo: string;
  isPreferred: boolean;
}

interface FormState {
  code: string;
  descriptionEnglish: string;
  descriptionSpanish: string;
  descriptionFrench: string;
  applicationBrand: string;
  applicationModel: string;
  remarks: string;
  photoUrl: string;
  unit: string;
  brand: string;
  vendor: string;
  lowStockThreshold: string;
  identifiers: IdentifierRow[];
  suppliers: SupplierRow[];
}

const units = ['PCS', 'SET', 'PAIR', 'KIT', 'BOX', 'LTR', 'MTR'];

function blankForm(identifierTypes: IdentifierType[]): FormState {
  return {
    code: '',
    descriptionEnglish: '',
    descriptionSpanish: '',
    descriptionFrench: '',
    applicationBrand: '',
    applicationModel: '',
    remarks: '',
    photoUrl: '',
    unit: 'PCS',
    brand: '',
    vendor: '',
    lowStockThreshold: '10',
    identifiers: identifierTypes.length
      ? [{ typeKey: identifierTypes[0].key, value: '' }]
      : [],
    suppliers: [],
  };
}

function fromProduct(product: ProductRecord): FormState {
  return {
    code: product.code,
    descriptionEnglish: product.descriptionEnglish,
    descriptionSpanish: product.descriptionSpanish ?? '',
    descriptionFrench: product.descriptionFrench ?? '',
    applicationBrand: product.applicationBrand ?? '',
    applicationModel: product.applicationModel ?? '',
    remarks: product.remarks ?? '',
    photoUrl: product.photoUrl ?? '',
    unit: product.unit,
    brand: product.brand ?? '',
    vendor: product.vendor ?? '',
    lowStockThreshold: String(product.lowStockThreshold),
    identifiers: product.identifiers.map((identifier) => ({
      typeKey: identifier.typeKey,
      value: identifier.value,
    })),
    suppliers: product.suppliers.map((link) => ({
      supplierId: link.supplierId,
      supplierPartNo: link.supplierPartNo,
      isPreferred: link.isPreferred,
    })),
  };
}

function toErrorMap(issues: ZodIssue[]): Record<string, string> {
  const map: Record<string, string> = {};
  issues.forEach((issue) => {
    const key = issue.path.join('.');
    if (key && !map[key]) map[key] = issue.message;
  });
  return map;
}

export function ProductFormModal({
  open,
  onClose,
  product,
  identifierTypes,
  suppliers,
}: {
  open: boolean;
  onClose: () => void;
  product: ProductRecord | null;
  identifierTypes: IdentifierType[];
  suppliers: Supplier[];
}) {
  const { db, refresh } = useAppData();
  const toast = useToast();
  const [form, setForm] = useState<FormState>(() => blankForm(identifierTypes));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const pendingPhotos = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setForm(product ? fromProduct(product) : blankForm(identifierTypes));
    setErrors({});
    setFormError(null);
    setPhotoError(null);
    setPhotoBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, product]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const closeModal = () => {
    pendingPhotos.current.forEach((url) => void deleteProductPhoto(url));
    pendingPhotos.current.clear();
    onClose();
  };

  const choosePhoto = async (file: File | undefined, input: HTMLInputElement) => {
    if (!file) return;
    setPhotoError(null);
    setPhotoBusy(true);

    try {
      const url = await uploadProductPhoto(file);
      pendingPhotos.current.add(url);
      update('photoUrl', url);
      setErrors((current) => ({ ...current, photoUrl: '' }));
    } catch (error) {
      setPhotoError(errorMessage(error));
    } finally {
      input.value = '';
      setPhotoBusy(false);
    }
  };

  const removePhoto = () => {
    update('photoUrl', '');
    setPhotoError(null);
    setErrors((current) => ({ ...current, photoUrl: '' }));
  };

  const submit = async () => {
    setFormError(null);

    const payload: ProductInput = {
      code: form.code,
      descriptionEnglish: form.descriptionEnglish,
      descriptionSpanish: form.descriptionSpanish || null,
      descriptionFrench: form.descriptionFrench || null,
      applicationBrand: form.applicationBrand || null,
      applicationModel: form.applicationModel || null,
      remarks: form.remarks || null,
      photoUrl: form.photoUrl || null,
      unit: form.unit,
      brand: form.brand || null,
      vendor: form.vendor || null,
      lowStockThreshold: Number(form.lowStockThreshold),
      identifiers: form.identifiers
        .filter((row) => row.value.trim().length > 0)
        .map((row) => ({ typeKey: row.typeKey, value: row.value })),
      suppliers: form.suppliers
        .filter((row) => row.supplierId && row.supplierPartNo.trim().length > 0)
        .map((row) => ({
          supplierId: row.supplierId,
          supplierPartNo: row.supplierPartNo,
          isPreferred: row.isPreferred,
        })),
    };

    const parsed = productSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(toErrorMap(parsed.error.issues));
      setFormError('Check the highlighted fields before saving.');
      return;
    }

    setErrors({});
    setBusy(true);
    try {
      const saved = await db.saveProduct(parsed.data, product?.id);
      if (
        product?.photoUrl &&
        product.photoUrl !== saved.photoUrl &&
        isLocalProductPhoto(product.photoUrl)
      ) {
        void deleteProductPhoto(product.photoUrl);
      }
      if (saved.photoUrl) pendingPhotos.current.delete(saved.photoUrl);
      toast.success(
        product ? 'Product updated' : 'Product created',
        `${saved.code} · ${saved.descriptionEnglish}`,
      );
      refresh();
      closeModal();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title={product ? `Edit ${product.code}` : 'New product'}
      description="Identifiers are shared across the catalogue; supplier codes belong to the supplier relationship."
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={closeModal} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={busy}>
            {product ? 'Save changes' : 'Create product'}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {formError ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-800">
            {formError}
          </div>
        ) : null}

        <section>
          <h3 className="mb-3 text-[13px] font-semibold text-slate-500">
            Identity
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Internal code" required htmlFor="code" error={errors.code} hint="Stored in upper case">
              <Input
                id="code"
                value={form.code}
                onChange={(event) => update('code', event.target.value.toUpperCase())}
                placeholder="ACM-BRK-0101"
                invalid={Boolean(errors.code)}
                autoComplete="off"
              />
            </Field>
            <Field label="Unit" required htmlFor="unit" error={errors.unit}>
              <Input
                id="unit"
                list="unit-options"
                value={form.unit}
                onChange={(event) => update('unit', event.target.value.toUpperCase())}
                placeholder="PCS"
                invalid={Boolean(errors.unit)}
              />
              <datalist id="unit-options">
                {units.map((unit) => (
                  <option key={unit} value={unit} />
                ))}
              </datalist>
            </Field>
            <Field
              label="Description — English"
              required
              htmlFor="descriptionEnglish"
              error={errors.descriptionEnglish}
              className="sm:col-span-2"
            >
              <Input
                id="descriptionEnglish"
                value={form.descriptionEnglish}
                onChange={(event) => update('descriptionEnglish', event.target.value)}
                placeholder="Brake Pad Set — Front Axle"
                invalid={Boolean(errors.descriptionEnglish)}
              />
            </Field>
            <Field label="Description — Spanish" htmlFor="descriptionSpanish" error={errors.descriptionSpanish}>
              <Input
                id="descriptionSpanish"
                value={form.descriptionSpanish}
                onChange={(event) => update('descriptionSpanish', event.target.value)}
              />
            </Field>
            <Field label="Description — French" htmlFor="descriptionFrench" error={errors.descriptionFrench}>
              <Input
                id="descriptionFrench"
                value={form.descriptionFrench}
                onChange={(event) => update('descriptionFrench', event.target.value)}
              />
            </Field>
          </div>
        </section>

        <section>
          <h3 className="mb-3 text-[13px] font-semibold text-slate-500">
            Application & sourcing
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Application brand" htmlFor="applicationBrand" error={errors.applicationBrand}>
              <Input
                id="applicationBrand"
                value={form.applicationBrand}
                onChange={(event) => update('applicationBrand', event.target.value)}
                placeholder="Tata Motors"
              />
            </Field>
            <Field label="Application model" htmlFor="applicationModel" error={errors.applicationModel}>
              <Input
                id="applicationModel"
                value={form.applicationModel}
                onChange={(event) => update('applicationModel', event.target.value)}
                placeholder="Ace / Intra"
              />
            </Field>
            <Field label="Brand" htmlFor="brand" error={errors.brand}>
              <Input
                id="brand"
                value={form.brand}
                onChange={(event) => update('brand', event.target.value)}
                placeholder="HERO"
              />
            </Field>
            <Field
              label="Vendor"
              htmlFor="vendor"
              error={errors.vendor}
              hint="Preserved exactly as supplied in the source sheet."
            >
              <Input
                id="vendor"
                value={form.vendor}
                onChange={(event) => update('vendor', event.target.value)}
                placeholder="APA"
              />
            </Field>
            <Field
              label="Low stock threshold"
              required
              htmlFor="lowStockThreshold"
              error={errors.lowStockThreshold}
              hint="Total across warehouses. 0 disables the warning."
            >
              <Input
                id="lowStockThreshold"
                type="number"
                min={0}
                step={1}
                value={form.lowStockThreshold}
                onChange={(event) => update('lowStockThreshold', event.target.value)}
                invalid={Boolean(errors.lowStockThreshold)}
              />
            </Field>
            <Field
              label="Product photo"
              htmlFor="photoUrl"
              error={photoError ?? errors.photoUrl}
              hint="JPG, PNG or WebP. Uploads are resized to 1600px and saved in this workspace."
              className="sm:col-span-2"
            >
              <div className="flex flex-col gap-3 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                  {form.photoUrl ? (
                    <img
                      src={form.photoUrl}
                      alt={form.code ? `${form.code} product` : 'Product photo'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImagePlus className="h-7 w-7 text-slate-300" aria-hidden />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      icon={<ImagePlus className="h-3.5 w-3.5" />}
                      loading={photoBusy}
                      onClick={() => photoInputRef.current?.click()}
                    >
                      {form.photoUrl ? 'Replace photo' : 'Upload photo'}
                    </Button>
                    {form.photoUrl ? (
                      <Button variant="ghost" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={removePhoto}>
                        Remove
                      </Button>
                    ) : null}
                    <input
                      ref={photoInputRef}
                      id="photoFile"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                      className="sr-only"
                      onChange={(event) => {
                        const input = event.currentTarget;
                        void choosePhoto(input.files?.[0], input);
                      }}
                    />
                  </div>
                  <Input
                    id="photoUrl"
                    value={form.photoUrl}
                    onChange={(event) => {
                      update('photoUrl', event.target.value);
                      setPhotoError(null);
                    }}
                    placeholder="https://… or upload a JPG above"
                    disabled={photoBusy}
                  />
                  <p className="text-[13px] leading-snug text-slate-500">
                    You can also paste an existing image URL. Removing a photo also deletes the
                    local upload.
                  </p>
                </div>
              </div>
            </Field>
            <Field label="Remarks" htmlFor="remarks" error={errors.remarks} className="sm:col-span-2">
              <Textarea
                id="remarks"
                value={form.remarks}
                onChange={(event) => update('remarks', event.target.value)}
                rows={3}
              />
            </Field>
          </div>
        </section>

        <section>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[13px] font-semibold text-slate-500">
                Product identifiers
              </h3>
              <p className="mt-1 text-[13px] text-slate-500">
                Labels are preserved as supplied. A value can belong to only one product per type.
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              icon={<Plus className="h-3.5 w-3.5" />}
              onClick={() =>
                update('identifiers', [
                  ...form.identifiers,
                  { typeKey: identifierTypes[0]?.key ?? '', value: '' },
                ])
              }
            >
              Add identifier
            </Button>
          </div>

          {form.identifiers.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-[13px] text-slate-500">
              No identifiers yet. Add an OE number, barcode or other known code.
            </p>
          ) : (
            <div className="space-y-2">
              {form.identifiers.map((row, index) => (
                <div key={index} className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]">
                  <div>
                    <Select
                      aria-label={`Identifier type ${index + 1}`}
                      value={row.typeKey}
                      invalid={Boolean(errors[`identifiers.${index}.typeKey`])}
                      onChange={(event) => {
                        const next = [...form.identifiers];
                        next[index] = { ...next[index], typeKey: event.target.value };
                        update('identifiers', next);
                      }}
                    >
                      {identifierTypes.map((type) => (
                        <option key={type.key} value={type.key}>
                          {type.label}
                        </option>
                      ))}
                    </Select>
                    {errors[`identifiers.${index}.typeKey`] ? (
                      <p className="field-error">{errors[`identifiers.${index}.typeKey`]}</p>
                    ) : null}
                  </div>
                  <div>
                    <Input
                      aria-label={`Identifier value ${index + 1}`}
                      value={row.value}
                      placeholder="OE-12345"
                      invalid={Boolean(errors[`identifiers.${index}.value`])}
                      onChange={(event) => {
                        const next = [...form.identifiers];
                        next[index] = { ...next[index], value: event.target.value };
                        update('identifiers', next);
                      }}
                    />
                    {errors[`identifiers.${index}.value`] ? (
                      <p className="field-error">{errors[`identifiers.${index}.value`]}</p>
                    ) : null}
                  </div>
                  <Button
                    variant="ghost"
                    aria-label="Remove identifier"
                    onClick={() =>
                      update(
                        'identifiers',
                        form.identifiers.filter((_, rowIndex) => rowIndex !== index),
                      )
                    }
                  >
                    <Trash2 className="h-4 w-4 text-slate-500" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[13px] font-semibold text-slate-500">
                Suppliers
              </h3>
              <p className="mt-1 text-[13px] text-slate-500">
                Each supplier may use its own part number for this product.
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              icon={<Plus className="h-3.5 w-3.5" />}
              onClick={() =>
                update('suppliers', [
                  ...form.suppliers,
                  { supplierId: suppliers[0]?.id ?? '', supplierPartNo: '', isPreferred: false },
                ])
              }
              disabled={suppliers.length === 0}
            >
              Add supplier
            </Button>
          </div>

          {form.suppliers.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-[13px] text-slate-500">
              No suppliers linked. Add at least one to make the product purchasable.
            </p>
          ) : (
            <div className="space-y-2">
              {form.suppliers.map((row, index) => (
                <div
                  key={index}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto_auto]"
                >
                  <div>
                    <Select
                      aria-label={`Supplier ${index + 1}`}
                      value={row.supplierId}
                      invalid={Boolean(errors[`suppliers.${index}.supplierId`])}
                      onChange={(event) => {
                        const next = [...form.suppliers];
                        next[index] = { ...next[index], supplierId: event.target.value };
                        update('suppliers', next);
                      }}
                    >
                      <option value="">Select supplier…</option>
                      {suppliers.map((supplier) => (
                        <option key={supplier.id} value={supplier.id}>
                          {supplier.name}
                        </option>
                      ))}
                    </Select>
                    {errors[`suppliers.${index}.supplierId`] ? (
                      <p className="field-error">{errors[`suppliers.${index}.supplierId`]}</p>
                    ) : null}
                  </div>
                  <div>
                    <Input
                      aria-label={`Supplier part number ${index + 1}`}
                      value={row.supplierPartNo}
                      placeholder="Supplier part no."
                      invalid={Boolean(errors[`suppliers.${index}.supplierPartNo`])}
                      onChange={(event) => {
                        const next = [...form.suppliers];
                        next[index] = { ...next[index], supplierPartNo: event.target.value };
                        update('suppliers', next);
                      }}
                    />
                    {errors[`suppliers.${index}.supplierPartNo`] ? (
                      <p className="field-error">{errors[`suppliers.${index}.supplierPartNo`]}</p>
                    ) : null}
                  </div>
                  <div className="flex items-center px-1">
                    <Checkbox
                      label="Preferred"
                      checked={row.isPreferred}
                      onChange={(event) => {
                        const next = form.suppliers.map((item, rowIndex) => ({
                          ...item,
                          isPreferred:
                            rowIndex === index ? event.target.checked : item.isPreferred,
                        }));
                        update('suppliers', next);
                      }}
                    />
                  </div>
                  <Button
                    variant="ghost"
                    aria-label="Remove supplier"
                    onClick={() =>
                      update(
                        'suppliers',
                        form.suppliers.filter((_, rowIndex) => rowIndex !== index),
                      )
                    }
                  >
                    <Trash2 className="h-4 w-4 text-slate-500" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
