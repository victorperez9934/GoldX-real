import type { Transaction } from "@/lib/types";
import { formatDate, formatGrams, formatUsd, shortId, titleCase } from "@/lib/format";
import { Badge } from "@/components/ui/badge";

export function TransactionTable({
  rows,
  selectedId,
  onSelect,
}: {
  rows: Transaction[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="text-xs tracking-wide text-muted-foreground uppercase">
          <tr className="border-b border-border">
            <th className="px-2 py-3 font-medium">Transaction</th>
            <th className="px-2 py-3 font-medium">Type</th>
            <th className="px-2 py-3 font-medium">Quantity</th>
            <th className="px-2 py-3 font-medium">Amount</th>
            <th className="px-2 py-3 font-medium">Date</th>
            <th className="px-2 py-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((transaction) => (
            <tr
              key={transaction.id}
              className={selectedId === transaction.id ? "bg-accent/70" : "border-b border-border/80"}
            >
              <td className="px-2 py-3">
                {onSelect ? (
                  <button type="button" className="text-left" onClick={() => onSelect(transaction.id)}>
                    <span className="num block font-medium">{shortId(transaction.id)}</span>
                    <span className="text-xs text-muted-foreground">{transaction.reference}</span>
                  </button>
                ) : (
                  <>
                    <span className="num block font-medium">{shortId(transaction.id)}</span>
                    <span className="text-xs text-muted-foreground">{transaction.reference}</span>
                  </>
                )}
              </td>
              <td className="px-2 py-3">{titleCase(transaction.type)}</td>
              <td className="num px-2 py-3">{formatGrams(transaction.quantityGrams)} g</td>
              <td className="num px-2 py-3">{formatUsd(transaction.amount, transaction.currency)}</td>
              <td className="px-2 py-3 text-muted-foreground">{formatDate(transaction.createdAt)}</td>
              <td className="px-2 py-3">
                <Badge tone={transaction.status}>{titleCase(transaction.status)}</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
