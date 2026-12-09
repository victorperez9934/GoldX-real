import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, isApiError } from "@/lib/api";
import { formatDate, formatGrams, formatLedgerAmount, formatUnit, formatUsd, titleCase } from "@/lib/format";
import type { TransactionStatus, TransactionType } from "@/lib/types";
import { TransactionTable } from "@/components/gold/TransactionTable";
import { LoadingBlock, Pagination, StatePanel } from "@/components/feedback/StatePanel";
import { Select } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const pageSize = 10;
const types: Array<TransactionType | ""> = ["", "PURCHASE", "REDEMPTION", "TRANSFER", "MINT", "BURN"];
const statuses: Array<TransactionStatus | ""> = ["", "PENDING", "PROCESSING", "COMPLETED", "FAILED", "REJECTED", "CANCELLED"];

export function TransactionsPage() {
  const [type, setType] = useState<TransactionType | "">("");
  const [status, setStatus] = useState<TransactionStatus | "">("");
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["transactions", { limit: pageSize, offset, type, status }],
    queryFn: () => api.transactions({ limit: pageSize, offset, type, status }),
  });
  const detail = useQuery({
    queryKey: ["transaction", selectedId],
    queryFn: () => api.transaction(selectedId ?? ""),
    enabled: Boolean(selectedId),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Activity</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Transactions</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Filters and pages are applied by the API. A row opens the transaction that belongs to this account.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-2 text-sm font-medium">
          Type
          <Select
            value={type}
            onChange={(event) => {
              setType(event.target.value as TransactionType | "");
              setOffset(0);
            }}
          >
            {types.map((option) => (
              <option key={option || "all"} value={option}>
                {option ? titleCase(option) : "All types"}
              </option>
            ))}
          </Select>
        </label>
        <label className="space-y-2 text-sm font-medium">
          Status
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as TransactionStatus | "");
              setOffset(0);
            }}
          >
            {statuses.map((option) => (
              <option key={option || "all"} value={option}>
                {option ? titleCase(option) : "All statuses"}
              </option>
            ))}
          </Select>
        </label>
      </div>

      <Card>
        <CardContent className="pt-6">
          {list.isLoading ? <LoadingBlock label="Loading transactions" /> : null}
          {list.error ? (
            <StatePanel title="Transactions unavailable" description={isApiError(list.error) ? list.error.message : "The list failed."} />
          ) : null}
          {list.data && list.data.transactions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No transactions match these filters.</p>
          ) : null}
          {list.data && list.data.transactions.length > 0 ? (
            <TransactionTable rows={list.data.transactions} selectedId={selectedId} onSelect={setSelectedId} />
          ) : null}
          {list.data ? (
            <div className="mt-4">
              <Pagination offset={list.data.offset} limit={list.data.limit} total={list.data.total} onPage={setOffset} />
            </div>
          ) : null}
        </CardContent>
      </Card>

      {selectedId ? (
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Transaction detail</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {detail.isLoading ? <LoadingBlock label="Loading transaction" /> : null}
            {detail.error ? (
              <p className="text-destructive">{isApiError(detail.error) ? detail.error.message : "Transaction not found"}</p>
            ) : null}
            {detail.data ? (
              <div className="space-y-4">
                <p className="num break-all">{detail.data.id}</p>
                <p>Reference {detail.data.reference}</p>
                <p>
                  {titleCase(detail.data.type)} · {titleCase(detail.data.status)} · {formatGrams(detail.data.quantityGrams)} g ·{" "}
                  {formatUsd(detail.data.amount, detail.data.currency)}
                </p>
                <p className="text-muted-foreground">
                  Fee {formatUsd(detail.data.fee, detail.data.currency)} · {formatUnit(detail.data.goldPricePerGram)}{" "}
                  {detail.data.currency}/g · {formatDate(detail.data.createdAt)}
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left">
                    <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                      <tr>
                        <th className="py-2 font-medium">Asset</th>
                        <th className="py-2 font-medium">Debit</th>
                        <th className="py-2 font-medium">Credit</th>
                        <th className="py-2 font-medium">Description</th>
                      </tr>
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
