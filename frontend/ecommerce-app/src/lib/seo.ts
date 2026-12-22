import { DestroyRef, effect, inject } from "@angular/core";
import { Meta, Title } from "@angular/platform-browser";

interface Seo {
  title?: string;
  description?: string;
  ogImage?: string;
  noindex?: boolean;
}

const BRAND = "Étoile";
const TAGLINE = "A modern marketplace for considered things.";
const DEFAULT_TITLE = `${BRAND} — ${TAGLINE}`;

/** Sets the page title and meta tags while the calling page is open. */
export function seo(value: Seo | (() => Seo)) {
  const page = inject(Title);
  const meta = inject(Meta);

  effect(() => {
    const { title, description = TAGLINE, ogImage, noindex } = typeof value === "function" ? value() : value;
    const fullTitle = title ? `${title} · ${BRAND}` : DEFAULT_TITLE;
    page.setTitle(fullTitle);
    meta.updateTag({ name: "description", content: description });
    meta.updateTag({ property: "og:title", content: fullTitle });
    meta.updateTag({ property: "og:description", content: description });
    meta.updateTag({ property: "og:type", content: "website" });
    meta.updateTag({ property: "og:site_name", content: BRAND });
    if (ogImage) meta.updateTag({ property: "og:image", content: ogImage });
    meta.updateTag({ name: "twitter:card", content: ogImage ? "summary_large_image" : "summary" });
    meta.updateTag({ name: "twitter:title", content: fullTitle });
    meta.updateTag({ name: "twitter:description", content: description });
    meta.updateTag({ name: "robots", content: noindex ? "noindex,nofollow" : "index,follow" });
  });
  inject(DestroyRef).onDestroy(() => page.setTitle(DEFAULT_TITLE));
}
