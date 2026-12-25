import { Component, computed, input } from "@angular/core";
import { RouterLink, RouterLinkActive } from "@angular/router";
import { LucidePlus } from "@lucide/angular";
import { mayOpen } from "@/lib/menus";
import { seo } from "@/lib/seo";
import { formatMoney } from "@/lib/utils";
import { FREE_SHIPPING, SHIPPING_COST } from "@/stores/cart";

interface Info {
  title: string;
  intro: string;
  parts: [heading: string, text: string][];
  link?: { label: string; path: string; query?: Record<string, boolean> };
}

const COST = formatMoney(SHIPPING_COST);
const FREE = formatMoney(FREE_SHIPPING);

/** Says only what the shop really does. Change the text here when the shop changes. */
export const INFO: Record<string, Info> = {
  help: {
    title: "Help centre",
    intro: "Short answers to common questions.",
    parts: [
      ["Where is my order?", "Sign in and open Track order. Every order shows its state: confirmed, processing, shipped or delivered."],
      ["Can I cancel an order?", "Yes, until it is shipped. Open the order and press Cancel order. If you paid already, you get your money back automatically, usually in 5 to 10 working days."],
      ["What does delivery cost?", `${COST} per order. Orders from ${FREE} are delivered free.`],
      ["How can I pay?", "By UPI, card, net banking or wallet. Razorpay handles the payment. We never see your card number."],
      ["My payment failed. What now?", "Nothing is lost. Your cart stays as it is, so you can try again or pay another way."],
      ["How do I use a coupon?", "Sign in, open your cart and enter the code there. The discount shows at once."],
      ["Who can write a review?", "Customers who received the product. You can change or remove your review at any time."],
      ["How do I save a product for later?", "Press the heart on a product. You find all of them under Saved products."],
      ["How do I sell on Étoile?", "Create an account and send us an application with your shop. We check every application, and every new product, before it goes live."],
    ],
    link: { label: "Track an order", path: "/account/orders" },
  },
  shipping: {
    title: "Shipping",
    intro: "What delivery costs and how to follow it.",
    parts: [
      ["Cost", `Delivery costs ${COST} per order. It is free when your products cost ${FREE} or more.`],
      ["Speed", 'Products marked "Ships fast" leave the seller within two days. You can filter the shop by them.'],
      ["Following your order", "Your order page shows each step, and you get a notification when something changes."],
      ["Address", "The address in your profile is filled in at checkout. Please check it before you pay."],
    ],
    link: { label: "Products that ship fast", path: "/products", query: { shipsFast: true } },
  },
  about: {
    title: "About Étoile",
    intro: "A marketplace for considered things.",
    parts: [
      ["Independent sellers", "Every product comes from a seller with their own shop. We check each seller before they can list anything."],
      ["Checked products", "A new product is looked at by a person before it shows up in the shop."],
      ["Real reviews", "Only people who received a product can review it. We show all ratings, good and bad."],
    ],
    link: { label: "Sell on Étoile", path: "/account/become-seller" },
  },
  privacy: {
    title: "Privacy",
    intro: "Which data we keep, and why.",
    parts: [
      ["Your account", "Your name, email address, phone number and the addresses you save. Your password is stored only as a hash, which cannot be read."],
      ["Your orders", "What you bought, where it goes and what you paid. The seller needs this to send your order."],
      ["Payments", "Razorpay handles the payment and gets your name, email address and phone number for it. We keep the amount and the state of the payment, never the card number."],
      ["Reviews", "Your review shows the name you enter with it. Nothing else about you is public."],
      ["Newsletter", "Your email address, when you sign up for it."],
      ["Other companies", "Razorpay is loaded when you pay. The font comes from Google Fonts. There are no advertising trackers."],
    ],
  },
  cookies: {
    title: "Cookies",
    intro: "Only what the shop needs to work.",
    parts: [
      ["Sign-in cookie", "Keeps you signed in. It is set when you sign in and removed when you sign out."],
      ["Google account", "After you sign in with Google, a cookie keeps Google's number for your account for 180 days, so that we can offer you the same account again."],
      ["Storage in your browser", "Your cart, your sign-in, light or dark mode, and whether you view the shop as a grid or a list."],
      ["Razorpay", "Razorpay may set its own cookies when you pay."],
      ["Advertising", "We use no advertising or tracking cookies."],
    ],
  },
  accessibility: {
    title: "Accessibility",
    intro: "The shop should work for everyone.",
    parts: [
      ["Keyboard", "The shop is built to be used with the keyboard alone. The first Tab press offers a link straight to the content."],
      ["Screen readers", "Buttons, pictures and messages have names that a screen reader can say."],
      ["Motion", "Animations stop when your device is set to reduce motion."],
      ["Contrast", "There is a light and a dark mode. You find the switch at the top of the page, or in the menu on a phone."],
    ],
  },
};

/** Help and company pages: one layout, the text comes from INFO. */
@Component({
  selector: "app-info",
  imports: [LucidePlus, RouterLink, RouterLinkActive],
  template: `
    <div class="container grid gap-8 pt-8 md:grid-cols-[13rem_1fr] md:gap-14 md:pt-12">
      <nav aria-label="Help and company" class="-mx-6 flex gap-1 overflow-x-auto px-6 md:mx-0 md:flex-col md:px-0">
        @for (page of pages; track page[0]) {
          <a
            [routerLink]="'/' + page[0]"
            routerLinkActive="bg-secondary font-medium !text-foreground"
            ariaCurrentWhenActive="page"
            class="whitespace-nowrap rounded-full px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >{{ page[1].title }}</a
          >
        }
      </nav>
      <article class="stagger max-w-2xl">
        <h1 class="text-3xl font-semibold md:text-4xl">{{ info().title }}</h1>
        <p class="mt-3 text-lg text-muted-foreground">{{ info().intro }}</p>
        <div class="mt-8 border-t">
          @for (part of info().parts; track part[0]) {
            @if (info() === help) {
              <details class="border-b">
                <summary class="fold text-base">{{ part[0] }} <svg lucidePlus class="size-4 shrink-0"></svg></summary>
                <p class="pb-5 text-muted-foreground">{{ part[1] }}</p>
              </details>
            } @else {
              <section class="border-b py-5">
                <h2 class="font-medium">{{ part[0] }}</h2>
                <p class="mt-1.5 text-muted-foreground">{{ part[1] }}</p>
              </section>
            }
          }
        </div>
        @if (info().link; as link) {
          @if (mayOpen(link.path)) {
            <a [routerLink]="link.path" [queryParams]="link.query" class="btn btn-primary mt-8">{{ link.label }}</a>
          }
        }
      </article>
    </div>
  `,
})
export class InfoPage {
  /** A key of INFO, from the route. */
  readonly page = input.required<string>();
  protected readonly mayOpen = mayOpen;
  protected readonly help = INFO["help"];
  protected readonly pages = Object.entries(INFO);
  protected readonly info = computed(() => INFO[this.page()]);

  constructor() {
    seo(() => ({ title: this.info().title, description: this.info().intro }));
  }
}
