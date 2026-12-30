import { inject } from "@angular/core";
import { type CanMatchFn, RedirectCommand, Router, type Routes } from "@angular/router";
import { UnauthorizedPage } from "@/components/unauthorized";
import { AdminLayout } from "@/layouts/admin-layout";
import { AuthLayout } from "@/layouts/auth-layout";
import { StorefrontLayout } from "@/layouts/storefront-layout";
import { ADMIN_PAGES, mayOpen } from "@/lib/menus";
import { LoginPage } from "@/pages/auth/login";
import { LoginCodePage } from "@/pages/auth/login-code";
import { OAuth2RedirectPage } from "@/pages/auth/oauth2-redirect";
import { RegisterPage } from "@/pages/auth/register";
import { HomePage } from "@/pages/storefront/home";
import { auth } from "@/stores/auth";

const signedIn: CanMatchFn = () => {
  if (auth.isAuthenticated()) return true;
  const router = inject(Router);
  const from = router.currentNavigation()?.extractedUrl.toString();
  return new RedirectCommand(router.parseUrl("/login"), { replaceUrl: true, state: { from } });
};

/** Follows the same rules as the menus. A page that a role may not open falls through to UnauthorizedPage. */
const allowed =
  (path: string): CanMatchFn =>
  () =>
    mayOpen(path);

const forbidden = (paths: string[]): Routes => paths.map((path) => ({ path, component: UnauthorizedPage }));

/** Sends people without a mobile number to the page that asks for it, whatever they open. */
const lacksPhone: CanMatchFn = () => {
  if (!auth.lacksPhone()) return false;
  const router = inject(Router);
  const from = router.currentNavigation()?.extractedUrl.toString();
  return new RedirectCommand(router.parseUrl("/mobile-number"), { replaceUrl: true, state: { from } });
};

export const routes: Routes = [
  { path: "oauth2/redirect", component: OAuth2RedirectPage },
  {
    path: "mobile-number",
    canMatch: [signedIn],
    component: AuthLayout,
    children: [{ path: "", loadComponent: () => import("@/pages/auth/mobile-number").then((m) => m.MobileNumberPage) }],
  },
  { path: "**", canMatch: [lacksPhone], children: [] },
  // Outside the shop's layout, so that only the invoice is printed.
  {
    path: "invoice/:id",
    canMatch: [signedIn],
    loadComponent: () => import("@/pages/account/invoice").then((m) => m.InvoicePage),
  },
  {
    path: "",
    component: StorefrontLayout,
    children: [
      { path: "", pathMatch: "full", component: HomePage },
      {
        path: "products",
        loadComponent: () => import("@/pages/storefront/catalog").then((m) => m.CatalogPage),
      },
      {
        path: "products/:id",
        loadComponent: () => import("@/pages/storefront/product-detail").then((m) => m.ProductDetailPage),
      },
      {
        path: "categories/:id",
        redirectTo: ({ params }) =>
          inject(Router).createUrlTree(["/products"], { queryParams: { category: params["id"] } }),
      },
      {
        path: "cart",
        canMatch: [allowed("/cart")],
        loadComponent: () => import("@/pages/storefront/cart").then((m) => m.CartPage),
      },
      {
        path: "checkout",
        canMatch: [allowed("/checkout"), signedIn],
        loadComponent: () => import("@/pages/storefront/checkout").then((m) => m.CheckoutPage),
      },
      {
        path: "order-success/:id",
        canMatch: [allowed("/order-success"), signedIn],
        loadComponent: () => import("@/pages/storefront/order-success").then((m) => m.OrderSuccessPage),
      },
      ...forbidden(["cart", "checkout", "order-success/:id"]),
      ...["help", "shipping", "about", "privacy", "cookies", "accessibility"].map((page) => ({
        path: page,
        data: { page },
        loadComponent: () => import("@/pages/storefront/info").then((m) => m.InfoPage),
      })),
      {
        path: "account",
        canMatch: [signedIn],
        loadComponent: () => import("@/layouts/account-layout").then((m) => m.AccountLayout),
        children: [
          { path: "", pathMatch: "full", redirectTo: () => (mayOpen("/account/orders") ? "orders" : "profile") },
          {
            path: "orders",
            canMatch: [allowed("/account/orders")],
            loadComponent: () => import("@/pages/account/orders").then((m) => m.OrdersPage),
          },
          {
            path: "orders/:id",
            canMatch: [allowed("/account/orders")],
            loadComponent: () => import("@/pages/account/order-detail").then((m) => m.OrderDetailPage),
          },
          // An admin has other pages for orders. Old links and bookmarks still lead there.
          { path: "orders", pathMatch: "full", redirectTo: "/admin/orders" },
          { path: "orders/:id", redirectTo: "/admin/orders/:id" },
          {
            path: "saved",
            canMatch: [allowed("/account/saved")],
            loadComponent: () => import("@/pages/account/saved").then((m) => m.SavedPage),
          },
          {
            path: "profile",
            loadComponent: () => import("@/pages/account/profile").then((m) => m.ProfilePage),
          },
          {
            path: "notifications",
            loadComponent: () => import("@/pages/account/notifications").then((m) => m.NotificationsPage),
          },
          {
            path: "become-seller",
            canMatch: [allowed("/account/become-seller")],
            loadComponent: () => import("@/pages/account/become-seller").then((m) => m.BecomeSellerPage),
          },
          ...forbidden(["saved", "become-seller"]),
        ],
      },
    ],
  },
  // After the shop: an empty path also matches "/".
  {
    path: "",
    component: AuthLayout,
    children: [
      { path: "login", component: LoginPage },
      { path: "login/code", component: LoginCodePage },
      { path: "register", component: RegisterPage },
      {
        path: "forgot-password",
        loadComponent: () => import("@/pages/auth/forgot-password").then((m) => m.ForgotPasswordPage),
      },
    ],
  },
  {
    path: "admin",
    canMatch: [signedIn, allowed("/admin")],
    component: AdminLayout,
    children: [
      {
        path: "",
        pathMatch: "full",
        loadComponent: () => import("@/pages/admin/dashboard").then((m) => m.AdminDashboardPage),
      },
      {
        path: "products",
        loadComponent: () => import("@/pages/admin/products").then((m) => m.AdminProductsPage),
      },
      {
        path: "products/new",
        loadComponent: () => import("@/pages/admin/product-form").then((m) => m.AdminProductFormPage),
      },
      {
        path: "products/:id",
        loadComponent: () => import("@/pages/admin/product-form").then((m) => m.AdminProductFormPage),
      },
      {
        path: "inventory",
        loadComponent: () => import("@/pages/admin/inventory").then((m) => m.AdminInventoryPage),
      },
      {
        path: "orders",
        canMatch: [auth.isAdmin],
        loadComponent: () => import("@/pages/admin/orders").then((m) => m.AdminOrdersPage),
      },
      // Sellers get their own page at the same address.
      {
        path: "orders",
        loadComponent: () => import("@/pages/admin/seller-orders").then((m) => m.SellerOrdersPage),
      },
      {
        path: "orders/:id",
        canMatch: [auth.isAdmin],
        loadComponent: () => import("@/pages/admin/order").then((m) => m.AdminOrderPage),
      },
      {
        path: "returns",
        canMatch: [allowed("/admin/returns")],
        loadComponent: () => import("@/pages/admin/returns").then((m) => m.AdminReturnsPage),
      },
      {
        path: "payouts",
        canMatch: [auth.isAdmin],
        loadComponent: () => import("@/pages/admin/payouts").then((m) => m.AdminPayoutsPage),
      },
      {
        path: "payouts",
        loadComponent: () => import("@/pages/admin/seller-payouts").then((m) => m.SellerPayoutsPage),
      },
      {
        path: "users",
        canMatch: [allowed("/admin/users")],
        loadComponent: () => import("@/pages/admin/users").then((m) => m.AdminUsersPage),
      },
      {
        path: "users/:id",
        canMatch: [allowed("/admin/users")],
        loadComponent: () => import("@/pages/admin/customer").then((m) => m.AdminCustomerPage),
      },
      {
        path: "discounts",
        canMatch: [allowed("/admin/discounts")],
        loadComponent: () => import("@/pages/admin/discounts").then((m) => m.AdminDiscountsPage),
      },
      {
        path: "analytics",
        canMatch: [allowed("/admin/analytics")],
        loadComponent: () => import("@/pages/admin/analytics").then((m) => m.AdminAnalyticsPage),
      },
      {
        path: "reviews",
        canMatch: [allowed("/admin/reviews")],
        loadComponent: () => import("@/pages/admin/reviews").then((m) => m.AdminReviewsPage),
      },
      {
        path: "seller-applications",
        canMatch: [allowed("/admin/seller-applications")],
        loadComponent: () =>
          import("@/pages/admin/seller-applications").then((m) => m.AdminSellerApplicationsPage),
      },
      {
        path: "product-approvals",
        canMatch: [allowed("/admin/product-approvals")],
        loadComponent: () => import("@/pages/admin/product-approvals").then((m) => m.AdminProductApprovalsPage),
      },
      {
        path: "activity",
        canMatch: [allowed("/admin/activity")],
        loadComponent: () => import("@/pages/admin/activity").then((m) => m.AdminActivityPage),
      },
      ...forbidden([...ADMIN_PAGES.map((page) => page.replace("/admin/", "")), "orders/:id", "users/:id"]),
    ],
  },
  { path: "admin", canMatch: [() => !mayOpen("/admin")], children: [{ path: "**", component: UnauthorizedPage }] },
  { path: "**", loadComponent: () => import("@/pages/not-found").then((m) => m.NotFoundPage) },
];
