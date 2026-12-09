import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, isApiError } from "@/lib/api";
import { formatDate, formatGrams, formatLedgerAmount, formatUnit, formatUsd, titleCase } from "@/lib/format";
import type { TransactionStatus, TransactionType } from "@/lib/types";
import { TransactionTable } from "@/components/gold/TransactionTable";
import { LoadingBlock, Pagination } from "@/components/feedback/StatePanel";
import { Select } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const pageSize = 10;
const types: Array<TransactionType | ""> = ["", "PURCHASE", "REDEMPTION", "TRANSFER", "MINT", "BURN"];
const statuses: Array<TransactionStatus | ""> = ["", "PENDING", "PROCESSING", "COMPLETED", "FAILED", "REJECTED", "CANCELLED"];

export function AdminTransactionsPage() {
  const [type, setType] = useState<TransactionType | "">("");
  const [status, setStatus] = useState<TransactionStatus | "">("");
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["admin-transactions", { limit: pageSize, offset, type, status }],
    queryFn: () => api.adminTransactions({ limit: pageSize, offset, type, status }),
  });
  const detail = useQuery({
    queryKey: ["transaction", selectedId],
    queryFn: () => api.transaction(selectedId ?? ""),
    enabled: Boolean(selectedId),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Ledger</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Transactions</h1>
        <p className="mt-2 text-sm text-muted-foreground">Every account. Filters are applied by the administration API.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-2 text-sm font-medium">
          Type
          <Select value={type} onChange={(event) => { setType(event.target.value as TransactionType | ""); setOffset(0); }}>
            {types.map((option) => <option key={option || "all"} value={option}>{option ? titleCase(option) : "All types"}</option>)}
          </Select>
        </label>
        <label className="space-y-2 text-sm font-medium">
          Status
          <Select value={status} onChange={(event) => { setStatus(event.target.value as TransactionStatus | ""); setOffset(0); }}>
            {statuses.map((option) => <option key={option || "all"} value={option}>{option ? titleCase(option) : "All statuses"}</option>)}
          </Select>
        </label>
      </div>
      <Card>
        <CardContent className="space-y-4 pt-6">
          {list.isLoading ? <LoadingBlock label="Loading transactions" /> : null}
          {list.error ? <p className="text-sm text-destructive">{isApiError(list.error) ? list.error.message : "Transactions failed"}</p> : null}
          {list.data && list.data.transactions.length === 0 ? <p className="text-sm text-muted-foreground">No transactions match these filters.</p> : null}
          {list.data && list.data.transactions.length > 0 ? (
            <TransactionTable rows={list.data.transactions} selectedId={selectedId} onSelect={setSelectedId} />
          ) : null}
          {list.data ? <Pagination offset={list.data.offset} limit={list.data.limit} total={list.data.total} onPage={setOffset} /> : null}
        </CardContent>
      </Card>
      {selectedId ? (
        <Card>
          <CardHeader><CardTitle className="font-serif text-2xl">Transaction detail</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {detail.isLoading ? <LoadingBlock label="Loading transaction" /> : null}
            {detail.error ? <p className="text-destructive">{isApiError(detail.error) ? detail.error.message : "Transaction not found"}</p> : null}
            {detail.data ? (
              <div className="space-y-3">
                <p>{detail.data.user.firstName} {detail.data.user.lastName} · {detail.data.user.email}</p>
                <p className="num break-all">{detail.data.id}</p>
                <p>
                  {titleCase(detail.data.type)} · {formatGrams(detail.data.quantityGrams)} g · {formatUsd(detail.data.amount, detail.data.currency)} · {formatDate(detail.data.createdAt)}
                </p>
                <p className="text-muted-foreground">{formatUnit(detail.data.goldPricePerGram)} {detail.data.currency}/g · fee {formatUsd(detail.data.fee, detail.data.currency)}</p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left">
                    <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                      <tr><th className="py-2 font-medium">Asset</th><th className="py-2 font-medium">Debit</th><th className="py-2 font-medium">Credit</th><th className="py-2 font-medium">Description</th></tr>
                    </thead>
                    <tbody>
                      {detail.data.ledgerEntries.map((entry) => (
                        <tr key={entry.id} className="border-t border-border">
                          <td className="py-2">{entry.assetType}</td>
                          <td className="num py-2">{formatLedgerAmount(entry.assetType, entry.debitAmount)}</td>
                          <td className="num py-2">{formatLedgerAmount(entry.assetType, entry.creditAmount)}</td>
                          <td className="py-2 text-muted-foreground">{entry.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
