import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, isApiError } from "@/lib/api";
import { formatDate, shortId, titleCase } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { LoadingBlock, Pagination } from "@/components/feedback/StatePanel";

const pageSize = 12;

function jsonText(value: unknown) {
  if (value == null) {
    return "—";
  }
  return JSON.stringify(value, null, 2);
}

export function AdminAuditPage() {
  const [offset, setOffset] = useState(0);
  const logs = useQuery({
    queryKey: ["admin-audit", offset],
    queryFn: () => api.adminAudit(pageSize, offset),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Control</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Audit logs</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Reserve registration, KYC decisions, and redemption decisions are appended here with the previous and new values.
        </p>
      </div>
      <Card>
        <CardContent className="space-y-4 pt-6">
          {logs.isLoading ? <LoadingBlock label="Loading audit logs" /> : null}
          {logs.error ? <p className="text-sm text-destructive">{isApiError(logs.error) ? logs.error.message : "Audit logs failed"}</p> : null}
          {logs.data && logs.data.auditLogs.length === 0 ? <p className="text-sm text-muted-foreground">No administrative actions have been recorded.</p> : null}
          {logs.data && logs.data.auditLogs.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                  <tr className="border-b border-border">
                    <th className="py-3 font-medium">Admin</th>
                    <th className="py-3 font-medium">Action</th>
                    <th className="py-3 font-medium">Entity</th>
                    <th className="py-3 font-medium">Timestamp</th>
                    <th className="py-3 font-medium">Previous value</th>
                    <th className="py-3 font-medium">New value</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.data.auditLogs.map((log) => (
                    <tr key={log.id} className="border-b border-border/80 align-top">
                      <td className="py-3">
                        <span className="block font-medium">{log.actor.firstName} {log.actor.lastName}</span>
                        <span className="text-xs text-muted-foreground">{log.actor.email}</span>
                      </td>
                      <td className="py-3">{titleCase(log.action)}</td>
                      <td className="py-3">
                        <span className="block">{log.entityType}</span>
                        <span className="num text-xs text-muted-foreground">{shortId(log.entityId)}</span>
                      </td>
                      <td className="py-3 text-muted-foreground">{formatDate(log.createdAt)}</td>
                      <td className="py-3"><pre className="max-w-xs whitespace-pre-wrap text-xs">{jsonText(log.previousValues)}</pre></td>
                      <td className="py-3"><pre className="max-w-xs whitespace-pre-wrap text-xs">{jsonText(log.newValues)}</pre></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {logs.data ? <Pagination offset={logs.data.offset} limit={logs.data.limit} total={logs.data.total} onPage={setOffset} /> : null}
        </CardContent>
      </Card>
    </div>
  );
}
