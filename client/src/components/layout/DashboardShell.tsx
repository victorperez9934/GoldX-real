import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { ConnectWalletButton } from "@/components/wallet/WalletConnectButton";
import {
  ArrowLeftRight,
  Coins,
  Crown,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  Plus,
  Receipt,
  Settings,
  UserRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { cn } from "@/lib/utils";

export type DeskItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
};

const customerItems: DeskItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/market", label: "Price tracker", icon: LineChart },
  { to: "/wallet", label: "My portfolio", icon: Wallet },
  { to: "/token", label: "Token", icon: Coins },
  { to: "/premium", label: "Premium", icon: Crown },
  { to: "/buy", label: "Buy gold", icon: Plus },
  { to: "/redeem", label: "Redeem", icon: ArrowLeftRight },
  { to: "/transactions", label: "Transactions", icon: Receipt },
  { to: "/profile", label: "Profile", icon: UserRound },
  { to: "/settings", label: "Settings", icon: Settings },
];

function SideNav({
  desk,
  items,
  appearance,
  onNavigate,
}: {
  desk: string;
  items: DeskItem[];
  appearance: "light" | "dark";
  onNavigate?: () => void;
}) {
  const { logout } = useAuth();

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-6">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold text-sidebar">
          <Coins className="h-5 w-5" />
        </span>
        <span>
          <span className={cn("block font-serif text-xl tracking-tight", appearance === "dark" && "text-gold")}>GoldX</span>
          <span className="text-[11px] tracking-[0.16em] text-sidebar-muted uppercase">{desk}</span>
        </span>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-sidebar-muted transition hover:bg-white/5 hover:text-sidebar-foreground",
                isActive && appearance === "dark" && "bg-gold font-medium text-sidebar",
                isActive && appearance === "light" && "bg-white/10 text-gold",
              )
            }
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 px-3 py-4">
        <button
          type="button"
          onClick={() => void logout()}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-sidebar-muted hover:bg-white/5 hover:text-sidebar-foreground"
        >
          <LogOut className="h-4 w-4" />
          Log out
        </button>
      </div>
    </div>
  );
}

function HeaderWalletButton() {
  return <ConnectWalletButton />;
}

export function CustomerShell() {
  return <DashboardShell items={customerItems} appearance="dark" desk="Customer desk" />;
}

export function DashboardShell({
  desk = "Customer desk",
  items = customerItems,
  appearance = "light",
}: {
  desk?: string;
  items?: DeskItem[];
  appearance?: "light" | "dark";
}) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { user } = useAuth();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const name = user ? `${user.firstName} ${user.lastName}` : "Account";

  return (
    <div className={cn("min-h-screen bg-background text-foreground", appearance === "dark" && "desk")}>
      <aside className="fixed inset-y-0 left-0 hidden w-60 bg-sidebar text-sidebar-foreground md:block">
        <SideNav desk={desk} items={items} appearance={appearance} />
      </aside>
      {open ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button type="button" className="absolute inset-0 bg-sidebar/70" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-72 bg-sidebar text-sidebar-foreground">
            <SideNav desk={desk} items={items} appearance={appearance} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      ) : null}
      <div className="md:pl-60">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 bg-background/80 px-4 backdrop-blur md:px-6">
          <button type="button" className="md:hidden" aria-label="Open menu" onClick={() => setOpen(true)}>
            <Menu className="h-5 w-5" />
          </button>
          <div className="ml-auto flex items-center gap-3">
            {appearance === "dark" ? <HeaderWalletButton /> : null}
            <div className="flex items-center gap-3 rounded-full border border-border bg-card px-3 py-1.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gold font-medium text-sidebar">
                {user?.firstName?.slice(0, 1) ?? "G"}
              </span>
              <span className="min-w-0 text-right">
                <span className="block truncate text-sm font-medium">{name}</span>
                <span className="block max-w-40 truncate text-xs text-muted-foreground">{user?.email}</span>
              </span>
            </div>
          </div>
        </header>
        <main className={cn("mx-auto w-full px-4 pb-8 md:px-6", appearance === "light" && "max-w-6xl")}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
