import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, isApiError } from "@/lib/api";
import { formatDate, titleCase } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { LoadingBlock, Pagination, StatePanel } from "@/components/feedback/StatePanel";

const pageSize = 10;

export function AdminUsersPage() {
  const [offset, setOffset] = useState(0);
  const users = useQuery({
    queryKey: ["admin-users", offset],
    queryFn: () => api.adminUsers(pageSize, offset),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Directory</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Users</h1>
        <p className="mt-2 text-sm text-muted-foreground">Password hashes are not included in this list.</p>
      </div>
      <Card>
        <CardContent className="space-y-4 pt-6">
          {users.isLoading ? <LoadingBlock label="Loading users" /> : null}
          {users.error ? (
            <StatePanel title="Users unavailable" description={isApiError(users.error) ? users.error.message : "The directory failed."} />
          ) : null}
          {users.data && users.data.users.length === 0 ? <p className="text-sm text-muted-foreground">No users are registered.</p> : null}
          {users.data && users.data.users.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                  <tr className="border-b border-border">
                    <th className="py-3 font-medium">Name</th>
                    <th className="py-3 font-medium">Email</th>
                    <th className="py-3 font-medium">Role</th>
                    <th className="py-3 font-medium">Status</th>
                    <th className="py-3 font-medium">Opened</th>
                  </tr>
                </thead>
                <tbody>
                  {users.data.users.map((user) => (
                    <tr key={user.id} className="border-b border-border/80">
                      <td className="py-3 font-medium">{user.firstName} {user.lastName}</td>
                      <td className="py-3">{user.email}</td>
                      <td className="py-3">{titleCase(user.role)}</td>
                      <td className="py-3"><Badge tone={user.status}>{titleCase(user.status)}</Badge></td>
                      <td className="py-3 text-muted-foreground">{formatDate(user.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {users.data ? <Pagination offset={users.data.offset} limit={users.data.limit} total={users.data.total} onPage={setOffset} /> : null}
        </CardContent>
      </Card>
    </div>
  );
}
