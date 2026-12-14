import { z } from 'zod';
import type { BuyerInput, SupplierInput, TransactionType } from '@/types/domain';

/**
 * Validation lives here so forms, adapters and tests share one definition.
 * Database constraints remain the final authority; these schemas exist to give
 * precise, early feedback.
 */

const code = z
  .string()
  .trim()
  .min(2, 'At least 2 characters')
  .max(60, '60 characters maximum')
  .regex(/^[A-Za-z0-9][A-Za-z0-9\-_./ ]*$/, 'Letters, numbers, space, - _ . / only');

/**
 * Optional text accepts undefined (form omits it) and null (a parsed payload
 * being re-validated by the adapter). Both normalise to null.
 */
const optionalText = (max = 500) =>
  z
    .union([z.string().trim().max(max, `${max} characters maximum`), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date')
  .refine((v) => !Number.isNaN(new Date(`${v}T00:00:00`).getTime()), 'Use a valid date');

export const identifierRowSchema = z.object({
  typeKey: z.string().min(1, 'Choose an identifier type'),
  value: z.string().trim().min(1, 'Enter a value').max(80, '80 characters maximum'),
});

export const productSupplierRowSchema = z.object({
  supplierId: z.string().min(1, 'Choose a supplier'),
  supplierPartNo: z.string().trim().min(1, 'Enter the supplier part number').max(80, '80 characters maximum'),
  isPreferred: z.boolean().optional(),
});

/** Product pictures are either uploaded into the workspace or an external URL. */
export const productImageSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'Choose an image')
    .max(500)
    .refine(
      (v) =>
        /^https?:\/\//.test(v) ||
        v.startsWith('data:image/') ||
        /^\/__local-data\/photos\/[A-Za-z0-9-]+\.(jpg|jpeg|png|webp)$/.test(v),
      'Use an http(s) URL or upload an image',
    ),
  isMaster: z.boolean().optional(),
});

const optionalMeasure = z
  .union([z.number(), z.null()])
  .optional()
  .transform((v) => (v === null || v === undefined ? null : v))
  .refine((v) => v === null || (Number.isFinite(v) && v >= 0), 'Enter a positive number')
  .refine((v) => v === null || v <= 1_000_000, 'Value is too large');

export const productSchema = z
  .object({
    code,
    descriptionEnglish: z.string().trim().min(3, 'Enter an English description').max(240),
    descriptionSpanish: optionalText(240),
    descriptionFrench: optionalText(240),
    applicationBrand: optionalText(120),
    applicationModel: optionalText(120),
    remarks: optionalText(1000),
    photoUrl: z
      .union([z.string().trim().max(500), z.null()])
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null))
      .refine(
        (v) =>
          v === null ||
          /^https?:\/\//.test(v) ||
          v.startsWith('data:image/') ||
          /^\/__local-data\/photos\/[A-Za-z0-9-]+\.(jpg|jpeg|png|webp)$/.test(v),
        'Use an http(s) URL or upload a photo',
      ),
    category: optionalText(80),
    unit: z.string().trim().min(1, 'Enter a unit').max(40, '40 characters maximum'),
    brand: optionalText(120),
    vendor: optionalText(120),
    lowStockThreshold: z
      .number({ error: 'Enter a threshold' })
      .int('Whole numbers only')
      .min(0, 'Cannot be negative')
      .max(1_000_000),
    lengthValue: optionalMeasure,
    breadthValue: optionalMeasure,
    heightValue: optionalMeasure,
    dimensionUnit: z.enum(['in', 'cm']).default('in'),
    weightValue: optionalMeasure,
    weightUnit: z.enum(['kg', 'lb', 't']).default('kg'),
    images: z.array(productImageSchema).max(20, 'Too many images').optional(),
    identifiers: z.array(identifierRowSchema).max(40, 'Too many identifiers'),
    suppliers: z.array(productSupplierRowSchema).max(50, 'Too many suppliers'),
  })
  .superRefine((value, ctx) => {
    const seenIdentifiers = new Map<string, number>();
    value.identifiers.forEach((row, index) => {
      const key = `${row.typeKey}::${row.value.toUpperCase()}`;
      if (seenIdentifiers.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['identifiers', index, 'value'],
          message: 'Duplicate identifier on this product',
        });
      } else {
        seenIdentifiers.set(key, index);
      }
    });

    const seenSuppliers = new Set<string>();
    value.suppliers.forEach((row, index) => {
      if (seenSuppliers.has(row.supplierId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['suppliers', index, 'supplierId'],
          message: 'Supplier listed twice',
        });
      }
      seenSuppliers.add(row.supplierId);
    });

    const images = value.images ?? [];
    const masterCount = images.filter((image) => image.isMaster).length;
    if (masterCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['images'],
        message: 'Choose a single master image',
      });
    }

    const seenUrls = new Set<string>();
    images.forEach((image, index) => {
      if (seenUrls.has(image.url)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['images', index, 'url'],
          message: 'Image already attached to this product',
        });
      }
      seenUrls.add(image.url);
    });
  });

export const companySchema = z.object({
  name: z.string().trim().min(2, 'Enter a company name').max(160),
  address: optionalText(600),
  gstin: optionalText(30),
  phone: optionalText(60),
  email: z
    .union([z.string().trim().max(160), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine((v) => v === null || z.string().email().safeParse(v).success, 'Enter a valid email'),
  website: optionalText(160),
  logoUrl: z
    .union([z.string().trim().max(400), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  isDefault: z.boolean().optional(),
});

export const supplierSchema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(160),
  contactName: optionalText(120),
  email: z
    .union([z.string().trim().max(160), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine((v) => v === null || z.string().email().safeParse(v).success, 'Enter a valid email'),
  phone: optionalText(60),
  country: z.string().trim().min(2, 'Enter a country').max(80),
  address: optionalText(400),
  notes: optionalText(1000),
});

export const buyerSchema = supplierSchema;

const transactionTypeSchema = z.enum(['purchase', 'sale', 'transfer', 'adjustment']);

export const transactionItemSchema = z.object({
  productId: z.string().min(1, 'Choose a product'),
  quantity: z
    .number({ error: 'Enter a quantity' })
    .int('Whole units only')
    .refine((v) => v !== 0, 'Quantity cannot be zero'),
});

export const transactionSchema = z
  .object({
    type: transactionTypeSchema,
    companyId: z.string().nullable().optional(),
    transactionDate: isoDate,
    supplierId: z.string().nullable().optional(),
    buyerId: z.string().nullable().optional(),
    sourceWarehouseId: z.string().nullable().optional(),
    destinationWarehouseId: z.string().nullable().optional(),
    notes: optionalText(2000),
    items: z
      .array(transactionItemSchema)
      .min(1, 'Add at least one product line')
      .max(200, 'A transaction cannot have more than 200 lines'),
  })
  .superRefine((value, ctx) => {
    const requireField = (
      field: 'supplierId' | 'buyerId' | 'sourceWarehouseId' | 'destinationWarehouseId',
      message: string,
    ) => {
      if (!value[field]) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message });
      }
    };

    if (value.type === 'purchase') {
      requireField('supplierId', 'Select the supplier');
      requireField('destinationWarehouseId', 'Select the receiving warehouse');
    }
    if (value.type === 'sale') {
      requireField('buyerId', 'Select the buyer');
      requireField('sourceWarehouseId', 'Select the dispatch warehouse');
    }
    if (value.type === 'transfer') {
      requireField('sourceWarehouseId', 'Select the source warehouse');
      requireField('destinationWarehouseId', 'Select the destination warehouse');
      if (
        value.sourceWarehouseId &&
        value.destinationWarehouseId &&
        value.sourceWarehouseId === value.destinationWarehouseId
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['destinationWarehouseId'],
          message: 'Source and destination must differ',
        });
      }
    }

    const isAdjustment = value.type === 'adjustment';
    value.items.forEach((item, index) => {
      if (!isAdjustment && item.quantity < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'quantity'],
          message: 'Quantity must be positive',
        });
      }
    });

    const seen = new Set<string>();
    value.items.forEach((item, index) => {
      if (seen.has(item.productId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'productId'],
          message: 'Product already on this transaction (combine the quantities)',
        });
      }
      seen.add(item.productId);
    });
  });

export const adjustmentSchema = z
  .object({
    transactionDate: isoDate,
    warehouseId: z.string().min(1, 'Select the warehouse'),
    notes: z.string().trim().min(3, 'Explain the reason for the adjustment').max(2000),
    items: z
      .array(
        z.object({
          productId: z.string().min(1, 'Choose a product'),
          quantity: z
            .number({ error: 'Enter a quantity' })
            .int('Whole units only')
            .refine((v) => v !== 0, 'Quantity cannot be zero'),
        }),
      )
      .min(1, 'Add at least one product line')
      .max(200, 'An adjustment cannot have more than 200 lines'),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.items.forEach((item, index) => {
      if (seen.has(item.productId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'productId'],
          message: 'Product already on this adjustment',
        });
      }
      seen.add(item.productId);
    });
  });

const optionalIsoDate = z
  .union([z.string().trim(), z.null()])
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine(
    (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v),
    'Use a valid date',
  )
  .refine(
    (v) => v === null || !Number.isNaN(new Date(`${v}T00:00:00`).getTime()),
    'Use a valid date',
  );

export const orderLineSchema = z.object({
  productId: z.string().min(1, 'Choose a product'),
  quantity: z
    .number({ error: 'Enter a quantity' })
    .int('Whole units only')
    .min(1, 'Quantity must be at least 1')
    .max(1_000_000),
  unitPrice: z
    .union([z.number(), z.null()])
    .optional()
    .transform((v) => (v === null || v === undefined || Number.isNaN(v) ? null : v))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0), 'Price cannot be negative'),
});

function orderItems() {
  return z
    .array(orderLineSchema)
    .min(1, 'Add at least one product line')
    .max(200, 'An order cannot have more than 200 lines');
}

export const salesOrderSchema = z
  .object({
    buyerId: z.string().min(1, 'Select the customer'),
    companyId: z.string().nullable().optional(),
    orderDate: isoDate,
    expectedDispatchDate: optionalIsoDate,
    sourceWarehouseId: z.string().nullable().optional(),
    customerReference: optionalText(80),
    terms: optionalText(2000),
    deliveryDetails: optionalText(2000),
    notes: optionalText(2000),
    items: orderItems(),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.items.forEach((item, index) => {
      if (seen.has(item.productId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'productId'],
          message: 'Product already on this order (combine the quantities)',
        });
      }
      seen.add(item.productId);
    });
  });

export const purchaseOrderSchema = z
  .object({
    supplierId: z.string().min(1, 'Select the supplier'),
    companyId: z.string().nullable().optional(),
    orderDate: isoDate,
    expectedDeliveryDate: optionalIsoDate,
    destinationWarehouseId: z.string().nullable().optional(),
    terms: optionalText(2000),
    notes: optionalText(2000),
    items: orderItems(),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.items.forEach((item, index) => {
      if (seen.has(item.productId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'productId'],
          message: 'Product already on this order (combine the quantities)',
        });
      }
      seen.add(item.productId);
    });
  });

export const orderMovementSchema = z.object({
  invoiceNumber: optionalText(60),
  invoiceDate: z
    .union([z.string().trim().max(20), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  note: optionalText(500),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z
          .number({ error: 'Enter a quantity' })
          .int('Whole units only')
          .min(1, 'Quantity must be at least 1'),
      }),
    )
    .min(1, 'Enter at least one quantity')
    .max(200),
});

export const ALLOWED_DOCUMENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

export const ALLOWED_DOCUMENT_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'xlsx', 'docx'];

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
/** Local demo mode stores documents as base64 in localStorage. */
export const MAX_LOCAL_DOCUMENT_BYTES = 1.5 * 1024 * 1024;

export function validateDocumentFile(file: File, maxBytes = MAX_DOCUMENT_BYTES): string | null {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';

  // Require a supported extension. If the browser supplied a MIME type it must
  // also be supported; a .html file claiming to be an image is rejected. Types
  // reported as empty/octet-stream are accepted for known extensions because
  // some browsers do not recognise DOCX/XLSX.
  if (!ALLOWED_DOCUMENT_EXTENSIONS.includes(extension)) {
    return 'Only PDF, JPG, JPEG, PNG, XLSX and DOCX files are supported.';
  }
  const reportedType = file.type.toLowerCase();
  if (
    reportedType !== '' &&
    reportedType !== 'application/octet-stream' &&
    !ALLOWED_DOCUMENT_TYPES.includes(reportedType)
  ) {
    return 'The file content type does not match a supported document format.';
  }

  if (file.size === 0) return 'The selected file is empty.';
  if (file.size > maxBytes) {
    const megabytes = maxBytes / (1024 * 1024);
    return `File is larger than ${Number.isInteger(megabytes) ? megabytes : megabytes.toFixed(1)} MB.`;
  }
  return null;
}

export type TransactionFormValues = z.input<typeof transactionSchema>;
export type TransactionTypeValue = TransactionType;
export type SupplierFormValues = z.input<typeof supplierSchema>;
export type BuyerFormValues = BuyerInput;
export type ProductFormValues = z.input<typeof productSchema>;
export type SupplierInputValues = SupplierInput;
