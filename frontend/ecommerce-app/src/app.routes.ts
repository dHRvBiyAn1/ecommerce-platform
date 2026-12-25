import { inject } from "@angular/core";
import { type CanMatchFn, RedirectCommand, Router, type Routes } from "@angular/router";
import { UnauthorizedPage } from "@/components/unauthorized";
import { AdminLayout } from "@/layouts/admin-layout";
import { AuthLayout } from "@/layouts/auth-layout";
import { StorefrontLayout } from "@/layouts/storefront-layout";
import { LoginPage } from "@/pages/auth/login";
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

/** Sellers and admins may not shop. A page that a role may not open falls through to UnauthorizedPage. */
const shopper: CanMatchFn = () => !(auth.isAuthenticated() && auth.isSeller());
const seller: CanMatchFn = () => auth.isSeller();
const admin: CanMatchFn = () => auth.isAdmin();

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
        canMatch: [shopper],
        loadComponent: () => import("@/pages/storefront/catalog").then((m) => m.CatalogPage),
      },
      {
        path: "products/:id",
        canMatch: [shopper],
        loadComponent: () => import("@/pages/storefront/product-detail").then((m) => m.ProductDetailPage),
      },
      {
        path: "categories/:id",
        redirectTo: ({ params }) =>
          inject(Router).createUrlTree(["/products"], { queryParams: { category: params["id"] } }),
      },
      {
        path: "cart",
        canMatch: [shopper],
        loadComponent: () => import("@/pages/storefront/cart").then((m) => m.CartPage),
      },
      {
        path: "checkout",
        canMatch: [shopper, signedIn],
        loadComponent: () => import("@/pages/storefront/checkout").then((m) => m.CheckoutPage),
      },
      {
        path: "order-success/:id",
        canMatch: [shopper, signedIn],
        loadComponent: () => import("@/pages/storefront/order-success").then((m) => m.OrderSuccessPage),
      },
      ...forbidden(["products", "products/:id", "cart", "checkout", "order-success/:id"]),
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
          { path: "", pathMatch: "full", redirectTo: "orders" },
          {
            path: "orders",
            loadComponent: () => import("@/pages/account/orders").then((m) => m.OrdersPage),
          },
          {
            path: "orders/:id",
            loadComponent: () => import("@/pages/account/order-detail").then((m) => m.OrderDetailPage),
          },
          {
            path: "saved",
            canMatch: [shopper],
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
            loadComponent: () => import("@/pages/account/become-seller").then((m) => m.BecomeSellerPage),
          },
          ...forbidden(["saved"]),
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
      { path: "register", component: RegisterPage },
    ],
  },
  {
    path: "admin",
    canMatch: [signedIn, seller],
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
        canMatch: [admin],
        loadComponent: () => import("@/pages/admin/orders").then((m) => m.AdminOrdersPage),
      },
      {
        path: "users",
        canMatch: [admin],
        loadComponent: () => import("@/pages/admin/users").then((m) => m.AdminUsersPage),
      },
      {
        path: "users/:id",
        canMatch: [admin],
        loadComponent: () => import("@/pages/admin/customer").then((m) => m.AdminCustomerPage),
      },
      {
        path: "discounts",
        canMatch: [admin],
        loadComponent: () => import("@/pages/admin/discounts").then((m) => m.AdminDiscountsPage),
      },
      {
        path: "analytics",
        canMatch: [admin],
        loadComponent: () => import("@/pages/admin/analytics").then((m) => m.AdminAnalyticsPage),
      },
      {
        path: "reviews",
        canMatch: [admin],
        loadComponent: () => import("@/pages/admin/reviews").then((m) => m.AdminReviewsPage),
      },
      {
        path: "seller-applications",
        canMatch: [admin],
        loadComponent: () =>
          import("@/pages/admin/seller-applications").then((m) => m.AdminSellerApplicationsPage),
      },
      {
        path: "product-approvals",
        canMatch: [admin],
        loadComponent: () => import("@/pages/admin/product-approvals").then((m) => m.AdminProductApprovalsPage),
      },
      ...forbidden([
        "orders",
        "users",
        "users/:id",
        "discounts",
        "analytics",
        "reviews",
        "seller-applications",
        "product-approvals",
      ]),
    ],
  },
  { path: "admin", canMatch: [() => !auth.isSeller()], children: [{ path: "**", component: UnauthorizedPage }] },
  { path: "**", loadComponent: () => import("@/pages/not-found").then((m) => m.NotFoundPage) },
];
