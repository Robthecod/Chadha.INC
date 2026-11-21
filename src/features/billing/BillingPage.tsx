import { ReceiptText } from 'lucide-react';
import { PageHeader, Card, EmptyState } from '@/components/ui/Layout';

/**
 * Deliberate placeholder. Billing rules (proforma invoices, numbering, taxes,
 * payment terms) have not been agreed yet, so this page states the boundary
 * instead of inventing a workflow.
 */
export function BillingPage() {
  return (
    <div>
      <PageHeader
        title="Billing"
        description="Invoicing against confirmed sales orders. The workflow is not configured yet, so nothing is generated or posted here."
      />

      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2" padded={false}>
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-[16px] font-semibold text-slate-900">No billing documents yet</h2>
            <p className="mt-1 max-w-[62ch] text-[13px] leading-5 text-slate-500">
              Sales orders already record the agreed products, quantities, prices and terms that a
              future invoice would draw from. This section will list those documents once the
              billing rules are confirmed.
            </p>
          </div>
          <EmptyState
            icon={<ReceiptText className="h-4 w-4" />}
            title="Billing is not configured"
            description="No invoices, proforma invoices or credit notes are created by the ERP today."
            className="py-12"
          />
        </Card>

        <Card>
          <h2 className="text-[14px] font-semibold text-slate-900">What is already in place</h2>
          <ul className="mt-3 space-y-2 text-[13px] leading-5 text-slate-600">
            <li>Sales orders hold agreed quantities, prices and terms.</li>
            <li>Confirmation links each order to its sale transaction.</li>
            <li>Dispatches record the quantities that actually left stock.</li>
          </ul>
          <p className="mt-4 text-[13px] leading-5 text-slate-500">
            Proforma invoices are produced outside the ERP until the billing requirements are
            defined.
          </p>
        </Card>
      </div>
    </div>
  );
}
