/**
 * Generates supabase/seed.sql from the same dataset the local demo uses, so
 * sample products, stock, transactions and documents cannot drift between the
 * two backends.
 *
 * Run: npm run seed:sql
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSeedState } from '../src/data/seed/build';

const state = buildSeedState();

function text(value: string | null | undefined): string {
  if (value === null || value === undefined) return 'null';
  return `'${value.replace(/'/g, "''")}'`;
}

function uuid(value: string | null | undefined): string {
  return value ? `'${value}'::uuid` : 'null';
}

function json(value: unknown): string {
  return `${text(JSON.stringify(value))}::jsonb`;
}

const typeIdByKey = new Map(state.identifierTypes.map((type) => [type.key, type.id]));

const lines: string[] = [];

lines.push(`-- ===========================================================================`);
lines.push(`-- Chadha INC — fictional sample data`);
lines.push(`-- ===========================================================================`);
lines.push(`-- GENERATED FILE — do not edit by hand.`);
lines.push(`-- Regenerate with: npm run seed:sql`);
lines.push(`--`);
lines.push(`-- All companies, contacts and transactions are fictional.`);
lines.push(`-- Balances are rebuilt from inventory_movements at the end of the script,`);
lines.push(`-- so seeded stock always matches the ledger.`);
lines.push(`-- ===========================================================================`);
lines.push('');
lines.push('begin;');
lines.push('');
lines.push('truncate table');
lines.push('  audit_logs,');
lines.push('  documents,');
lines.push('  inventory_movements,');
lines.push('  inventory_balances,');
lines.push('  transaction_items,');
lines.push('  transactions,');
lines.push('  product_suppliers,');
lines.push('  product_identifiers,');
lines.push('  products,');
lines.push('  suppliers,');
lines.push('  buyers,');
lines.push('  warehouses,');
lines.push('  identifier_types,');
lines.push('  transaction_counters');
lines.push('restart identity cascade;');
lines.push('');

lines.push('-- Identifier types (labels preserved exactly as supplied) -------------------');
lines.push(
  'insert into identifier_types (id, key, label, sort_order) values',
);
lines.push(
  state.identifierTypes
    .map((type) => `  (${uuid(type.id)}, ${text(type.key)}, ${text(type.label)}, ${type.sortOrder})`)
    .join(',\n') + ';',
);
lines.push('');

lines.push('-- Warehouses ---------------------------------------------------------------');
lines.push('insert into warehouses (id, code, name, location, is_active) values');
lines.push(
  state.warehouses
    .map(
      (warehouse) =>
        `  (${uuid(warehouse.id)}, ${text(warehouse.code)}, ${text(warehouse.name)}, ${text(
          warehouse.location,
        )}, ${warehouse.isActive})`,
    )
    .join(',\n') + ';',
);
lines.push('');

lines.push('-- Suppliers ----------------------------------------------------------------');
lines.push(
  'insert into suppliers (id, name, contact_name, email, phone, country, address, notes, created_at, is_demo) values',
);
lines.push(
  state.suppliers
    .map(
      (supplier) =>
        `  (${uuid(supplier.id)}, ${text(supplier.name)}, ${text(supplier.contactName)}, ${text(
          supplier.email,
        )}, ${text(supplier.phone)}, ${text(supplier.country)}, ${text(supplier.address)}, ${text(
          supplier.notes,
        )}, ${text(supplier.createdAt)}::timestamptz, ${supplier.isDemo})`,
    )
    .join(',\n') + ';',
);
lines.push('');

lines.push('-- Buyers -------------------------------------------------------------------');
lines.push(
  'insert into buyers (id, name, contact_name, email, phone, country, address, notes, created_at, is_demo) values',
);
lines.push(
  state.buyers
    .map(
      (buyer) =>
        `  (${uuid(buyer.id)}, ${text(buyer.name)}, ${text(buyer.contactName)}, ${text(
          buyer.email,
        )}, ${text(buyer.phone)}, ${text(buyer.country)}, ${text(buyer.address)}, ${text(
          buyer.notes,
        )}, ${text(buyer.createdAt)}::timestamptz, ${buyer.isDemo})`,
    )
    .join(',\n') + ';',
);
lines.push('');

lines.push('-- Products -----------------------------------------------------------------');
lines.push(`insert into products (
  id, code, description_english, description_spanish, description_french,
  application_brand, application_model, remarks, photo_url, category, unit, brand,
  vendor, low_stock_threshold, dimension_unit, weight_unit, is_active, is_demo,
  created_at, updated_at
) values`);
lines.push(
  state.products
    .map(
      (product) =>
        `  (${uuid(product.id)}, ${text(product.code)}, ${text(product.descriptionEnglish)}, ${text(
          product.descriptionSpanish,
        )}, ${text(product.descriptionFrench)}, ${text(product.applicationBrand)}, ${text(
          product.applicationModel,
        )}, ${text(product.remarks)}, ${text(product.photoUrl)}, ${text(product.category)}, ${text(
          product.unit,
        )}, ${text(product.brand)}, ${text(product.vendor)}, ${product.lowStockThreshold}, ${text(
          product.dimensionUnit,
        )}, ${text(product.weightUnit)}, ${product.isActive}, ${product.isDemo}, ${text(
          product.createdAt,
        )}::timestamptz, ${text(product.updatedAt)}::timestamptz)`,
    )
    .join(',\n') + ';',
);
lines.push('');

lines.push('-- Product identifiers ------------------------------------------------------');
lines.push(
  'insert into product_identifiers (id, product_id, identifier_type_id, value) values',
);
lines.push(
  state.productIdentifiers
    .map((identifier) => {
      const typeId = typeIdByKey.get(identifier.typeKey);
      if (!typeId) throw new Error(`Seed references unknown identifier type ${identifier.typeKey}`);
      return `  (${uuid(identifier.id)}, ${uuid(identifier.productId)}, ${uuid(typeId)}, ${text(
        identifier.value,
      )})`;
    })
    .join(',\n') + ';',
);
lines.push('');

lines.push('-- Product ↔ supplier and vendor codes --------------------------------------');
lines.push(
  'insert into product_suppliers (id, product_id, supplier_id, supplier_part_no, is_preferred) values',
);
lines.push(
  state.productSuppliers
    .map(
      (link) =>
        `  (${uuid(link.id)}, ${uuid(link.productId)}, ${uuid(link.supplierId)}, ${text(
          link.supplierPartNo,
        )}, ${link.isPreferred})`,
    )
    .join(',\n') + ';',
);
lines.push('');

lines.push('-- Transactions -------------------------------------------------------------');
lines.push(`insert into transactions (
  id, reference, type, status, transaction_date, supplier_id, buyer_id,
  source_warehouse_id, destination_warehouse_id, notes, created_at, updated_at, is_demo
) values`);
lines.push(
  state.transactions
    .map(
      (transaction) =>
        `  (${uuid(transaction.id)}, ${text(transaction.reference)}, ${text(
          transaction.type,
        )}, ${text(transaction.status)}, ${text(transaction.transactionDate)}, ${uuid(
          transaction.supplierId,
        )}, ${uuid(transaction.buyerId)}, ${uuid(transaction.sourceWarehouseId)}, ${uuid(
          transaction.destinationWarehouseId,
        )}, ${text(transaction.notes)}, ${text(transaction.createdAt)}::timestamptz, ${text(
          transaction.updatedAt,
        )}::timestamptz, ${transaction.isDemo})`,
    )
    .join(',\n') + ';',
);
lines.push('');

lines.push('-- Transaction line items ---------------------------------------------------');
lines.push('insert into transaction_items (id, transaction_id, product_id, quantity) values');
lines.push(
  state.transactionItems
    .map(
      (item) =>
        `  (${uuid(item.id)}, ${uuid(item.transactionId)}, ${uuid(item.productId)}, ${item.quantity})`,
    )
    .join(',\n') + ';',
);
lines.push('');

lines.push('-- Inventory ledger (the source of truth) -----------------------------------');
lines.push(`insert into inventory_movements (
  id, product_id, warehouse_id, movement_type, quantity_delta, transaction_id, note, created_at
) values`);
lines.push(
  state.movements
    .map(
      (movement) =>
        `  (${uuid(movement.id)}, ${uuid(movement.productId)}, ${uuid(movement.warehouseId)}, ${text(
          movement.movementType,
        )}, ${movement.quantityDelta}, ${uuid(movement.transactionId)}, ${text(
          movement.note,
        )}, ${text(movement.createdAt)}::timestamptz)`,
    )
    .join(',\n') + ';',
);
lines.push('');

lines.push('-- Rebuild balances from the ledger -----------------------------------------');
lines.push('select rebuild_inventory_balances();');
lines.push('');

lines.push('-- Placeholder document attachments (no files in storage) --------------------');
if (state.documents.length > 0) {
  lines.push(`insert into documents (
  id, transaction_id, file_name, file_type, file_size, storage_path,
  is_placeholder, notes, uploaded_at, is_demo
) values`);
  lines.push(
    state.documents
      .map(
        (document) =>
          `  (${uuid(document.id)}, ${uuid(document.transactionId)}, ${text(
            document.fileName,
          )}, ${text(document.fileType)}, ${document.fileSize}, null, true, ${text(
            document.notes,
          )}, ${text(document.uploadedAt)}::timestamptz, ${document.isDemo})`,
      )
      .join(',\n') + ';',
  );
}
lines.push('');

lines.push('-- Audit log -----------------------------------------------------------------');
if (state.auditLogs.length > 0) {
  lines.push(
    'insert into audit_logs (id, action, entity_type, entity_id, details, created_at) values',
  );
  lines.push(
    state.auditLogs
      .map(
        (log) =>
          `  (${uuid(log.id)}, ${text(log.action)}, ${text(log.entityType)}, ${text(
            log.entityId,
          )}, ${json(log.details)}, ${text(log.createdAt)}::timestamptz)`,
      )
      .join(',\n') + ';',
  );
}
lines.push('');

lines.push('-- Reference counters, so new documents continue the seeded sequence ---------');
lines.push('insert into transaction_counters (prefix, year, last_value) values');
lines.push(
  state.counters
    .map((counter) => `  (${text(counter.prefix)}, ${counter.year}, ${counter.lastValue})`)
    .join(',\n') + ';',
);
lines.push('');
lines.push('commit;');
lines.push('');
lines.push('-- Sanity check: expected 20 products, 2 warehouses, 19 transactions.');
lines.push('select');
lines.push('  (select count(*) from products) as products,');
lines.push('  (select count(*) from warehouses) as warehouses,');
lines.push('  (select count(*) from transactions) as transactions,');
lines.push('  (select count(*) from inventory_movements) as movements,');
lines.push('  (select coalesce(sum(quantity), 0) from inventory_balances) as total_stock;');
lines.push('');

const target = resolve(process.cwd(), 'supabase/seed.sql');
writeFileSync(target, lines.join('\n'), 'utf8');

console.log(
  `Wrote ${target}\n` +
    `  ${state.products.length} products, ${state.suppliers.length} suppliers, ` +
    `${state.buyers.length} buyers, ${state.transactions.length} transactions, ` +
    `${state.movements.length} movements, ${state.documents.length} documents`,
);
