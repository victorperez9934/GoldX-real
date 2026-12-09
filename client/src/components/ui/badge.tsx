import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const tones: Record<string, string> = {
  COMPLETED: "bg-emerald-50 text-emerald-900",
  FULFILLED: "bg-emerald-50 text-emerald-900",
  APPROVED: "bg-emerald-50 text-emerald-900",
  ACTIVE: "bg-emerald-50 text-emerald-900",
  VERIFIED: "bg-emerald-50 text-emerald-900",
  UNVERIFIED: "bg-muted text-muted-foreground",
  DISCREPANCY: "bg-rose-50 text-rose-900",
  PENDING: "bg-amber-50 text-amber-950",
  REQUESTED: "bg-amber-50 text-amber-950",
  PROCESSING: "bg-amber-50 text-amber-950",
  NOT_SUBMITTED: "bg-muted text-muted-foreground",
  REJECTED: "bg-rose-50 text-rose-900",
  FAILED: "bg-rose-50 text-rose-900",
  SUSPENDED: "bg-rose-50 text-rose-900",
  CLOSED: "bg-muted text-muted-foreground",
  CANCELLED: "bg-muted text-muted-foreground",
  REVOKED: "bg-muted text-muted-foreground",
};

export function Badge({ className, tone, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium tracking-wide",
        tones[tone ?? ""] ?? "bg-muted text-foreground",
        className,
      )}
      {...props}
    />
  );
}
