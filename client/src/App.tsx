import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { AuthLayout, GuestOnly, RequireAuth, RequireCustomer, RequirePremiumAccess, RequireStaff } from "@/components/layout/AuthLayout";
import { AdminShell } from "@/components/layout/AdminShell";
import { CustomerShell } from "@/components/layout/DashboardShell";
import { queryClient } from "@/lib/queryClient";
import { AdminAuditPage } from "@/pages/admin/AdminAuditPage";
import { AdminKycPage } from "@/pages/admin/AdminKycPage";
import { AdminOverviewPage } from "@/pages/admin/AdminOverviewPage";
import { AdminRedemptionsPage } from "@/pages/admin/AdminRedemptionsPage";
import { AdminReservesPage } from "@/pages/admin/AdminReservesPage";
import { AdminSettingsPage } from "@/pages/admin/AdminSettingsPage";
import { AdminSupplyPage } from "@/pages/admin/AdminSupplyPage";
import { AdminTransactionsPage } from "@/pages/admin/AdminTransactionsPage";
import { AdminUsersPage } from "@/pages/admin/AdminUsersPage";
import { LoginPage, RecoverPage, RegisterPage } from "@/pages/AuthPages";
import { BuyPage } from "@/pages/BuyPage";
import { MarketPage } from "@/pages/MarketPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { PremiumPage } from "@/pages/PremiumPage";
import { ProfilePage } from "@/pages/ProfilePage";
import { RedeemPage } from "@/pages/RedeemPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { TokenPage } from "@/pages/TokenPage";
import { TransactionsPage } from "@/pages/TransactionsPage";
import { WalletPage } from "@/pages/WalletPage";

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<AuthLayout />}>
              <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
              <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
              <Route path="/recover" element={<RecoverPage />} />
            </Route>
            <Route element={<RequireAuth />}>
              <Route element={<RequireCustomer />}>
                <Route element={<CustomerShell />}>
                  <Route path="premium" element={<PremiumPage />} />
                  <Route path="token" element={<TokenPage />} />
                  <Route path="wallet" element={<WalletPage />} />
                  <Route path="connect" element={<Navigate to="/wallet" replace />} />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  <Route element={<RequirePremiumAccess />}>
                    <Route index element={<OverviewPage />} />
                    <Route path="buy" element={<BuyPage />} />
                    <Route path="market" element={<MarketPage />} />
                    <Route path="transactions" element={<TransactionsPage />} />
                    <Route path="redeem" element={<RedeemPage />} />
                  </Route>
                </Route>
              </Route>
              <Route path="admin" element={<RequireStaff />}>
                <Route element={<AdminShell />}>
                  <Route index element={<AdminOverviewPage />} />
                  <Route path="users" element={<AdminUsersPage />} />
                  <Route path="kyc" element={<AdminKycPage />} />
                  <Route path="reserves" element={<AdminReservesPage />} />
                  <Route path="supply" element={<AdminSupplyPage />} />
                  <Route path="transactions" element={<AdminTransactionsPage />} />
                  <Route path="redemptions" element={<AdminRedemptionsPage />} />
                  <Route path="audit" element={<AdminAuditPage />} />
                  <Route path="settings" element={<AdminSettingsPage />} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
