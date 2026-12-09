import {
  ArrowLeftRight,
  Coins,
  Landmark,
  LayoutDashboard,
  Receipt,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import { DashboardShell, type DeskItem } from "@/components/layout/DashboardShell";

const items: DeskItem[] = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/kyc", label: "KYC Verification", icon: ShieldCheck },
  { to: "/admin/reserves", label: "Gold Reserves", icon: Landmark },
  { to: "/admin/supply", label: "Token Supply", icon: Coins },
  { to: "/admin/transactions", label: "Transactions", icon: Receipt },
  { to: "/admin/redemptions", label: "Redemption Requests", icon: ArrowLeftRight },
  { to: "/admin/audit", label: "Audit Logs", icon: ScrollText },
  { to: "/admin/settings", label: "Settings", icon: Settings },
];

export function AdminShell() {
  return <DashboardShell desk="Administration" items={items} />;
}
