import {
  LucideBell,
  LucideBoxes,
  LucideChartNoAxesColumn,
  LucideClipboardCheck,
  LucideHeart,
  LucideHistory,
  LucideHouse,
  LucideLayoutGrid,
  LucidePackage,
  LucidePercent,
  LucideShoppingCart,
  LucideStar,
  LucideStore,
  LucideTag,
  LucideUndo2,
  LucideUserRound,
  LucideUserRoundCheck,
  LucideWallet,
  type LucideIcon,
} from "@lucide/angular";
import { type Role, auth } from "@/stores/auth";

/** Pages of the management area that only admins open. */
export const ADMIN_PAGES = [
  "/admin/returns",
  "/admin/users",
  "/admin/discounts",
  "/admin/analytics",
  "/admin/reviews",
  "/admin/seller-applications",
  "/admin/product-approvals",
  "/admin/activity",
];

interface RoleRules {
  /** Pages this role does not get. The menus leave them out and the route guards refuse them. */
  closed: string[];
  /** The button in the shop that leads to the management area. */
  area?: string;
  /** What a refused page says. */
  refused: string;
}

/** What each role sees and may open. A new role needs an entry here and a line in `auth.role`. */
const RULES: Record<Role, RoleRules> = {
  // Account pages stay in the menus of a guest: the guards ask for a sign-in and then open them.
  guest: {
    closed: ["/admin"],
    refused: "Please sign in to open this page.",
  },
  customer: {
    closed: ["/admin"],
    refused: "This page is for sellers and admins. Did we just approve your shop? Then please sign in again.",
  },
  seller: {
    closed: ["/account/become-seller", ...ADMIN_PAGES],
    area: "My shop",
    refused: "This page is not part of a seller account. You find your orders, products and stock in My shop.",
  },
  admin: {
    closed: ["/cart", "/checkout", "/order-success", "/account/orders", "/account/saved", "/account/become-seller"],
    area: "Back to admin",
    refused: "With an admin account you can look at the shop, but you cannot buy or sell in it.",
  },
};

export const rules = () => RULES[auth.role()];
export const mayOpen = (path: string) => !rules().closed.includes(path);

interface MenuLink {
  path: string;
  label: string;
  icon: LucideIcon;
}
const onlyOpen = <T extends { path: string }>(links: T[]) => links.filter((link) => mayOpen(link.path));

/** The account menu in the header and next to the account pages. */
export const accountMenu = () => {
  const { area } = rules();
  return [
    ...onlyOpen([
      { path: "/account/orders", label: "My orders", icon: LucidePackage },
      { path: "/account/saved", label: "Saved products", icon: LucideHeart },
      { path: "/account/notifications", label: "Notifications", icon: LucideBell },
      { path: "/account/profile", label: "Profile", icon: LucideUserRound },
      { path: "/account/become-seller", label: "Become a seller", icon: LucideStore },
    ]),
    ...(area ? [{ path: "/admin", label: area, icon: LucideStore }] : []),
  ];
};

/** The bar at the bottom of the shop on a phone. */
export const bottomMenu = () => [
  ...onlyOpen([
    { path: "/", label: "Home", icon: LucideHouse },
    { path: "/products", label: "Shop", icon: LucideLayoutGrid },
    { path: "/account/saved", label: "Saved", icon: LucideHeart },
    { path: "/cart", label: "Cart", icon: LucideShoppingCart },
  ]),
  auth.isAuthenticated()
    ? { path: mayOpen("/account/orders") ? "/account/orders" : "/account/profile", label: "Account", icon: LucideUserRound }
    : { path: "/login", label: "Sign in", icon: LucideUserRound },
];

/** The last two lists in the footer. */
export const footerMenu = () => [
  {
    title: "Support",
    links: onlyOpen([
      { label: "Help centre", path: "/help" },
      { label: "Track order", path: "/account/orders" },
      { label: "Shipping", path: "/shipping" },
      { label: "Saved products", path: "/account/saved" },
    ]),
  },
  {
    title: "Company",
    links: onlyOpen([
      { label: "About", path: "/about" },
      { label: "Sell on Étoile", path: "/account/become-seller" },
    ]),
  },
];

/** The menu of the management area. A group without a page for this role is left out. */
export const areaMenu = () =>
  [
    {
      title: "",
      items: [
        { path: "/admin", label: "Dashboard", icon: LucideLayoutGrid },
        // A seller gets another page here, with only their own items.
        { path: "/admin/orders", label: "Orders", icon: LucidePackage },
        { path: "/admin/returns", label: "Returns", icon: LucideUndo2 },
        // Here too: a seller sees only their own money.
        { path: "/admin/payouts", label: "Payouts", icon: LucideWallet },
        { path: "/admin/products", label: "Products", icon: LucideTag },
        { path: "/admin/users", label: "Customers", icon: LucideUserRound },
        { path: "/admin/inventory", label: "Inventory", icon: LucideBoxes },
      ],
    },
    {
      title: "Grow",
      items: [
        { path: "/admin/discounts", label: "Discounts", icon: LucidePercent },
        { path: "/admin/analytics", label: "Analytics", icon: LucideChartNoAxesColumn },
        { path: "/admin/reviews", label: "Reviews", icon: LucideStar },
      ],
    },
    {
      title: "Manage",
      items: [
        { path: "/admin/seller-applications", label: "Seller applications", icon: LucideUserRoundCheck },
        { path: "/admin/product-approvals", label: "Product approvals", icon: LucideClipboardCheck },
        { path: "/admin/activity", label: "Activity log", icon: LucideHistory },
      ],
    },
  ]
    .map((group) => ({ ...group, items: onlyOpen<MenuLink>(group.items) }))
    .filter((group) => group.items.length);
