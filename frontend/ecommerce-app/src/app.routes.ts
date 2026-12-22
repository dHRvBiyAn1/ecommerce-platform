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

export const routes: Routes = [
  { path: "oauth2/redirect", component: OAuth2RedirectPage },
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
        canMatch: [shopper],
        loadComponent: () => import("@/pages/storefront/catalog").then((m) => m.CatalogPage),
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
      ...forbidden(["products", "products/:id", "categories/:id", "cart", "checkout", "order-success/:id"]),
      { path: "account", pathMatch: "full", redirectTo: "account/orders" },
      {
        path: "account/orders",
        canMatch: [signedIn],
        loadComponent: () => import("@/pages/account/orders").then((m) => m.OrdersPage),
      },
      {
        path: "account/orders/:id",
        canMatch: [signedIn],
        loadComponent: () => import("@/pages/account/order-detail").then((m) => m.OrderDetailPage),
      },
      {
        path: "account/profile",
        canMatch: [signedIn],
        loadComponent: () => import("@/pages/account/profile").then((m) => m.ProfilePage),
      },
      {
        path: "account/notifications",
        canMatch: [signedIn],
        loadComponent: () => import("@/pages/account/notifications").then((m) => m.NotificationsPage),
      },
      {
        path: "account/become-seller",
        canMatch: [signedIn],
        loadComponent: () => import("@/pages/account/become-seller").then((m) => m.BecomeSellerPage),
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
        loadComponent: () => import("@/pages/admin/orders").then((m) => m.AdminOrdersPage),
      },
      {
        path: "users",
        canMatch: [admin],
        loadComponent: () => import("@/pages/admin/users").then((m) => m.AdminUsersPage),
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
      ...forbidden(["users", "seller-applications", "product-approvals"]),
    ],
  },
  { path: "admin", canMatch: [() => !auth.isSeller()], children: [{ path: "**", component: UnauthorizedPage }] },
  { path: "**", loadComponent: () => import("@/pages/not-found").then((m) => m.NotFoundPage) },
];
