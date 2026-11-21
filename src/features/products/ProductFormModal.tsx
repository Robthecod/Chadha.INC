import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Plus, Star, Trash2 } from 'lucide-react';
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

interface ImageRow {
  url: string;
  isMaster: boolean;
}

interface FormState {
  code: string;
  descriptionEnglish: string;
  descriptionSpanish: string;
  descriptionFrench: string;
  applicationBrand: string;
  applicationModel: string;
  remarks: string;
  category: string;
  unit: string;
  brand: string;
  vendor: string;
  lowStockThreshold: string;
  length: string;
  breadth: string;
  height: string;
  dimensionUnit: 'in' | 'cm';
  weight: string;
  weightUnit: 'kg' | 'lb' | 't';
  images: ImageRow[];
  identifiers: IdentifierRow[];
  suppliers: SupplierRow[];
}

const units = ['PCS', 'SET', 'PAIR', 'KIT', 'BOX', 'LTR', 'MTR'];
const dimensionUnits: { value: 'in' | 'cm'; label: string }[] = [
  { value: 'cm', label: 'Centimetres (cm)' },
  { value: 'in', label: 'Inches' },
];
const weightUnits: { value: 'kg' | 'lb' | 't'; label: string }[] = [
  { value: 'kg', label: 'Kilograms (kg)' },
  { value: 'lb', label: 'Pounds (lbs)' },
  { value: 't', label: 'Tonnes (t)' },
];

const measure = (value: number | null): string => (value === null ? '' : String(value));
const numberOrNull = (value: string): number | null =>
  value.trim() === '' ? null : Number(value);

function blankForm(identifierTypes: IdentifierType[]): FormState {
  return {
    code: '',
    descriptionEnglish: '',
    descriptionSpanish: '',
    descriptionFrench: '',
    applicationBrand: '',
    applicationModel: '',
    remarks: '',
    category: '',
    unit: 'PCS',
    brand: '',
    vendor: '',
    lowStockThreshold: '0',
    length: '',
    breadth: '',
    height: '',
    dimensionUnit: 'cm',
    weight: '',
    weightUnit: 'kg',
    images: [],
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
    category: product.category ?? '',
    unit: product.unit,
    brand: product.brand ?? '',
    vendor: product.vendor ?? '',
    lowStockThreshold: String(product.lowStockThreshold),
    length: measure(product.lengthValue),
    breadth: measure(product.breadthValue),
    height: measure(product.heightValue),
    dimensionUnit: product.dimensionUnit,
    weight: measure(product.weightValue),
    weightUnit: product.weightUnit,
    images:
      product.images.length > 0
        ? product.images.map((image) => ({ url: image.url, isMaster: image.isMaster }))
        : product.photoUrl
          ? [{ url: product.photoUrl, isMaster: true }]
          : [],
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
  const [imageUrlDraft, setImageUrlDraft] = useState('');
  const photoInputRef = useRef<HTMLInputElement>(null);
  const pendingPhotos = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setForm(product ? fromProduct(product) : blankForm(identifierTypes));
    setErrors({});
    setFormError(null);
    setPhotoError(null);
    setPhotoBusy(false);
    setImageUrlDraft('');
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
      setForm((current) => ({
        ...current,
        images: [...current.images, { url, isMaster: current.images.length === 0 }],
      }));
      setErrors((current) => ({ ...current, images: '' }));
    } catch (error) {
      setPhotoError(errorMessage(error));
    } finally {
      input.value = '';
      setPhotoBusy(false);
    }
  };

  const removeImage = (url: string) => {
    setForm((current) => {
      const remaining = current.images.filter((image) => image.url !== url);
      const hadMaster = current.images.some((image) => image.url === url && image.isMaster);
      const images = remaining.map((image, index) => ({
        ...image,
        isMaster: hadMaster ? index === 0 : image.isMaster,
      }));
      return { ...current, images };
    });
    if (isLocalProductPhoto(url)) void deleteProductPhoto(url);
    pendingPhotos.current.delete(url);
    setPhotoError(null);
  };

  const addImageUrl = () => {
    const url = imageUrlDraft.trim();
    if (!/^https?:\/\//i.test(url) && !url.startsWith('data:image/')) {
      setPhotoError('Enter an http(s) image URL, or upload a file instead.');
      return;
    }
    if (form.images.some((image) => image.url === url)) {
      setPhotoError('That image is already attached to this product.');
      return;
    }
    setForm((current) => ({
      ...current,
      images: [...current.images, { url, isMaster: current.images.length === 0 }],
    }));
    setImageUrlDraft('');
    setPhotoError(null);
  };

  const setMasterImage = (url: string) => {
    setForm((current) => ({
      ...current,
      images: current.images.map((image) => ({ ...image, isMaster: image.url === url })),
    }));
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
      category: form.category || null,
      photoUrl: form.images.find((image) => image.isMaster)?.url ?? form.images[0]?.url ?? null,
      unit: form.unit,
      brand: form.brand || null,
      vendor: form.vendor || null,
      lowStockThreshold:
        form.lowStockThreshold.trim() === '' ? 0 : Number(form.lowStockThreshold),
      lengthValue: numberOrNull(form.length),
      breadthValue: numberOrNull(form.breadth),
      heightValue: numberOrNull(form.height),
      dimensionUnit: form.dimensionUnit,
      weightValue: numberOrNull(form.weight),
      weightUnit: form.weightUnit,
      images: form.images.map((image) => ({ url: image.url, isMaster: image.isMaster })),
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
      const keptUrls = new Set(saved.images.map((image) => image.url));
      const droppedUrls = (product?.images ?? [])
        .map((image) => image.url)
        .filter((url) => !keptUrls.has(url) && isLocalProductPhoto(url));
      droppedUrls.forEach((url) => void deleteProductPhoto(url));
      saved.images.forEach((image) => pendingPhotos.current.delete(image.url));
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
              label="Category"
              htmlFor="category"
              error={errors.category}
              hint="Groups the product for the transactions filter and the PDF catalogue."
            >
              <Input
                id="category"
                value={form.category}
                onChange={(event) => update('category', event.target.value)}
                placeholder="Brakes"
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
              label="Product images"
              htmlFor="photoFile"
              error={photoError ?? errors.images}
              hint="Add as many pictures as you need. The starred image is the master shown everywhere in the ERP and in PDF exports."
              className="sm:col-span-2"
            >
              <div className="space-y-3 rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="secondary"
                    icon={<ImagePlus className="h-3.5 w-3.5" />}
                    loading={photoBusy}
                    onClick={() => photoInputRef.current?.click()}
                  >
                    Add image
                  </Button>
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
                  <p className="text-[13px] text-slate-500">
                    {form.images.length === 0
                      ? 'No images yet'
                      : `${form.images.length} image${form.images.length === 1 ? '' : 's'}`}
                  </p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    aria-label="Image URL"
                    value={imageUrlDraft}
                    onChange={(event) => setImageUrlDraft(event.target.value)}
                    placeholder="…or add an existing image URL"
                  />
                  <Button variant="secondary" onClick={addImageUrl} disabled={!imageUrlDraft.trim()}>
                    Add URL
                  </Button>
                </div>

                {form.images.length === 0 ? (
                  <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-slate-300 text-slate-500">
                    <ImagePlus className="h-6 w-6" aria-hidden />
                  </div>
                ) : (
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {form.images.map((image) => (
                      <li
                        key={image.url}
                        className={
                          image.isMaster
                            ? 'overflow-hidden rounded-lg border border-accent-500'
                            : 'overflow-hidden rounded-lg border border-slate-200'
                        }
                      >
                        <div className="relative aspect-square bg-slate-50">
                          <img src={image.url} alt="" className="h-full w-full object-cover" />
                          {image.isMaster ? (
                            <span className="absolute left-2 top-2 rounded border border-accent-200 bg-accent-50 px-1.5 py-0.5 text-[13px] font-medium text-accent-800">
                              Master
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center justify-between gap-1 p-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={image.isMaster}
                            icon={<Star className="h-3.5 w-3.5" />}
                            onClick={() => setMasterImage(image.url)}
                          >
                            {image.isMaster ? 'Master image' : 'Set master'}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label="Remove image"
                            onClick={() => removeImage(image.url)}
                          >
                            <Trash2 className="h-4 w-4 text-slate-500" />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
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
          <h3 className="mb-1 text-[13px] font-semibold text-slate-500">Dimensions & weight</h3>
          <p className="mb-3 text-[13px] text-slate-500">
            Optional. Values are stored exactly with the unit you choose and shown in the PDF
            catalogue.
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Length" htmlFor="lengthValue" error={errors.lengthValue}>
              <Input
                id="lengthValue"
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                value={form.length}
                onChange={(event) => update('length', event.target.value)}
                invalid={Boolean(errors.lengthValue)}
              />
            </Field>
            <Field label="Breadth" htmlFor="breadthValue" error={errors.breadthValue}>
              <Input
                id="breadthValue"
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                value={form.breadth}
                onChange={(event) => update('breadth', event.target.value)}
                invalid={Boolean(errors.breadthValue)}
              />
            </Field>
            <Field label="Height" htmlFor="heightValue" error={errors.heightValue}>
              <Input
                id="heightValue"
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                value={form.height}
                onChange={(event) => update('height', event.target.value)}
                invalid={Boolean(errors.heightValue)}
              />
            </Field>
            <Field label="Dimension unit" htmlFor="dimensionUnit" error={errors.dimensionUnit}>
              <Select
                id="dimensionUnit"
                value={form.dimensionUnit}
                onChange={(event) =>
                  update('dimensionUnit', event.target.value as FormState['dimensionUnit'])
                }
              >
                {dimensionUnits.map((unit) => (
                  <option key={unit.value} value={unit.value}>
                    {unit.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Weight" htmlFor="weightValue" error={errors.weightValue}>
              <Input
                id="weightValue"
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                value={form.weight}
                onChange={(event) => update('weight', event.target.value)}
                invalid={Boolean(errors.weightValue)}
              />
            </Field>
            <Field label="Weight unit" htmlFor="weightUnit" error={errors.weightUnit}>
              <Select
                id="weightUnit"
                value={form.weightUnit}
                onChange={(event) =>
                  update('weightUnit', event.target.value as FormState['weightUnit'])
                }
              >
                {weightUnits.map((unit) => (
                  <option key={unit.value} value={unit.value}>
                    {unit.label}
                  </option>
                ))}
              </Select>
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
