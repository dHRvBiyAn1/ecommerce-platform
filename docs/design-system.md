# Frontend design system

The frontend brand is **Étoile**. The live implementation is the source of
truth: [Tailwind configuration](../frontend/ecommerce-app/tailwind.config.js)
and [global styles](../frontend/ecommerce-app/src/styles/globals.css). This
document records their current design direction; it does not prescribe a new UI.

## Foundations

- **Typography:** Geist for headings and text, Geist Mono for code. Tailwind
  exposes them as `font-display`, `font-sans`, and `font-mono`.
- **Light palette:** ink `#0C0F19` for text and main buttons, white surfaces,
  soft grey `#F4F6F8` behind them, and lime `#CAF235` as the accent. Lime is
  used in small spots and always behind ink text; `text-accent` is ink in the
  light theme because lime text on white cannot be read.
- **Dark mode:** `.dark` overrides the same semantic tokens and keeps the lime.
  Components should use `bg-background`, `text-foreground`, `bg-primary`, and
  `bg-accent` rather than hard-coded colors.
- **Shape and layout:** buttons, chips, and badges are pills; cards have a
  `1rem` radius and inputs `0.5rem`. The centered container uses `1.5rem`
  horizontal padding and a `1440px` 2xl breakpoint.
- **Products without a photo** get a soft tile with the icon of their category
  (`app-product-art`).
- **Real data only:** ratings, sales, and counts come from the services. When
  there is nothing to show, say so instead of showing an example number.
- **Colours and editions** are products of one seller with the same `family`
  attribute; `edition` names the version. Each has its own price and stock.
- **Help and company pages** share one layout. Their text is in `INFO`
  ([info.ts](../frontend/ecommerce-app/src/pages/storefront/info.ts)) and must
  only say what the shop really does.
- **Account pages** share the menu of
  [account-layout.ts](../frontend/ecommerce-app/src/layouts/account-layout.ts).
  Orders use the same parts everywhere: `app-order-progress`, `app-order-receipt`,
  and `app-cancel-order`, which asks first. Show a status with `statusLabel`.
- **Admin pages** start with `app-admin-header`; pages below a list pass `parent`.
  Lists use `app-data-table` with filter chips in front of the search box, numbers
  use `app-stat-card`, and money over time uses `app-revenue-chart`. Mark columns
  that a phone can do without as `wide`. Deleting asks first (`app-confirm-dialog`).
- **Customer segments** (VIP, Repeat, New, At risk) are defined once in
  [customers.ts](../frontend/ecommerce-app/src/lib/customers.ts).
- **Times** from the services are UTC without a time zone. Show them only through
  the helpers in [utils.ts](../frontend/ecommerce-app/src/lib/utils.ts).
- **Motion and access:** parts of a page rise one after the other (`.stagger`), a
  ticked row fills from the left (`.pick-row`), and floating bars come up from
  the bottom, all within about 0.3 s. Preserve visible keyboard focus, sufficient contrast,
  responsive layouts, and the existing `prefers-reduced-motion` override.
  Avoid layout-shifting hover effects and emoji icons.

Update the CSS variables and Tailwind configuration together when changing
shared tokens. Keep Étoile branding and verify both light and dark themes without
adding generated page-specific specifications.
