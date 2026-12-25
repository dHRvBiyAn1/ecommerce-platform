import { Component, ElementRef, computed, input, signal, viewChild } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { RouterLink } from "@angular/router";
import {
  LucideCopy,
  LucideDynamicIcon,
  LucideMail,
  LucidePackageCheck,
  LucidePencil,
  LucidePhone,
  LucideShoppingCart,
  LucideStar,
  LucideTrash2,
  LucideUserRoundPlus,
  LucideX,
} from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { z } from "zod";
import { addNote, deleteNote, getAdminUser, listNotes, updateUser, type UserNote } from "@/api/admin";
import { subscribeToNewsletter, unsubscribeFromNewsletter } from "@/api/notifications";
import { listAllOrders } from "@/api/orders";
import { getWishlistOf } from "@/api/products";
import { listAllReviews } from "@/api/reviews";
import type { Order } from "@/api/types";
import { PhoneSchema } from "@/components/address-fields";
import { AdminHeader } from "@/components/admin-header";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CustomerMenu } from "@/components/customer-menu";
import { Dialog } from "@/components/dialog";
import { Field } from "@/components/field";
import { LoginList } from "@/components/login-list";
import { ProductArt } from "@/components/product-art";
import { toast } from "@/components/toaster";
import { injectChange } from "@/lib/change";
import { injectSubscribers, injectTotals, lookOf, placeOf, segmentsOf } from "@/lib/customers";
import { ago, formatDate, formatDay, formatMoney, initials, statusBadge, statusLabel, tileFor, toDate } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";

const STOPPED = ["CANCELLED", "REFUNDED"];
const TABS = {
  All: () => true,
  Open: (o: Order) => !STOPPED.includes(o.status) && o.status !== "DELIVERED",
  Cancelled: (o: Order) => STOPPED.includes(o.status),
};
type Tab = keyof typeof TABS;

const ContactSchema = z.object({ displayName: z.string().min(2).max(80), phone: PhoneSchema.or(z.literal("")) });

@Component({
  selector: "app-admin-customer",
  imports: [
    AdminHeader,
    ConfirmDialog,
    CustomerMenu,
    Dialog,
    Field,
    FormField,
    LoginList,
    LucideCopy,
    LucideDynamicIcon,
    LucideMail,
    LucidePencil,
    LucidePhone,
    LucideTrash2,
    ProductArt,
    RouterLink,
  ],
  template: `
    @let u = user.data();
    <app-admin-header [title]="u ? (u.displayName ?? u.email) : 'Customer'" [parent]="{ label: 'Customers', link: '/admin/users' }">
      @if (u) {
        <a [href]="'mailto:' + u.email" class="btn btn-outline btn-sm" aria-label="Send email"
          ><svg lucideMail></svg> <span class="hidden sm:inline">Send email</span></a
        >
        <button type="button" class="btn btn-outline btn-sm" aria-label="Add note" (click)="noteBox()?.nativeElement?.focus()">
          <svg lucidePencil></svg> <span class="hidden sm:inline">Add note</span>
        </button>
        <app-customer-menu [user]="u" />
      }
    </app-admin-header>

    @if (u) {
      <section class="card flex flex-wrap items-center gap-x-8 gap-y-5 p-5" aria-label="Overview">
        <div class="flex min-w-0 flex-1 basis-72 items-center gap-4">
          <span
            class="grid size-14 shrink-0 place-items-center rounded-full text-lg font-semibold text-[#0C0F19]"
            [style.background-image]="tileFor(u.id)"
            >{{ initials(u.displayName ?? u.email) }}</span
          >
          <div class="min-w-0">
            <h2 class="flex flex-wrap items-center gap-2 text-lg font-semibold">
              {{ u.displayName ?? u.email }}
              @for (s of segments(); track s) {
                <span class="badge tracking-normal" [class]="lookOf(s)">{{ s }}</span>
              }
              @if (!u.active) {
                <span class="badge badge-secondary tracking-normal">Disabled</span>
              }
            </h2>
            <p class="text-sm text-muted-foreground">
              Customer since {{ formatDay(u.createdAt) }}{{ placeOf(u) ? " · " + placeOf(u) : "" }}
            </p>
          </div>
        </div>
        <dl class="grid w-full grid-cols-2 gap-4 text-sm sm:w-auto sm:grid-cols-4 sm:gap-0 sm:divide-x [&>div]:sm:px-5">
          @for (box of numbers(); track box.label) {
            <div>
              <dt class="text-xs text-muted-foreground">{{ box.label }}</dt>
              <dd class="whitespace-nowrap text-base font-semibold tabular-nums">{{ box.value }}</dd>
            </div>
          }
        </dl>
      </section>

      <div class="stagger mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div class="grid min-w-0 gap-4">
          <section class="card overflow-hidden" aria-label="Orders">
            <div class="flex flex-wrap items-center justify-between gap-2 p-4 pl-5">
              <h2 class="font-semibold">Orders</h2>
              <div class="flex gap-1.5" role="group" aria-label="Which orders">
                @for (t of tabs; track t) {
                  <button type="button" class="chip" [attr.aria-pressed]="tab() === t" (click)="tab.set(t)">
                    {{ t }} <span class="tabular-nums opacity-60">{{ only(t).length }}</span>
                  </button>
                }
              </div>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-sm">
                <thead class="border-y bg-secondary/60 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr class="[&>th:first-child]:pl-5 [&>th]:px-3 [&>th]:py-2.5 [&>th]:font-medium">
                    <th>Order</th>
                    <th class="max-md:hidden">Items</th>
                    <th class="text-right">Total</th>
                    <th class="max-md:hidden">Payment</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  @for (o of only(tab()); track o.id) {
                    <tr class="border-b last:border-0 [&>td:first-child]:pl-5 [&>td]:px-3 [&>td]:py-3">
                      <td>
                        <a [routerLink]="['/account/orders', o.id]" class="whitespace-nowrap font-medium hover:underline">{{ short(o.orderNumber) }}</a>
                        <span class="block whitespace-nowrap text-xs text-muted-foreground">{{ formatDay(o.createdAt) }}</span>
                      </td>
                      <td class="max-w-56 truncate max-md:hidden">{{ itemsOf(o) }}</td>
                      <td class="text-right font-medium tabular-nums">{{ formatMoney(o.totalAmount, o.currency) }}</td>
                      <td class="max-md:hidden">
                        @if (o.paymentStatus; as paid) {
                          <span class="badge" [class]="statusBadge(paid)">{{ paid === "COMPLETED" ? "Paid" : statusLabel(paid) }}</span>
                        } @else {
                          —
                        }
                      </td>
                      <td><span class="badge" [class]="statusBadge(o.status)">{{ statusLabel(o.status) }}</span></td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="5" class="!py-10 text-center text-muted-foreground">
                        {{ orders.isLoading() ? "Loading…" : orders.isError() ? "The orders did not load." : "No orders here." }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>

          <section class="card p-5" aria-label="Activity">
            <h2 class="font-semibold">Activity</h2>
            <ol class="mt-4">
              @for (event of activity().slice(0, more() ? undefined : 6); track $index) {
                <li class="relative flex items-start gap-3 pb-5 text-sm last:pb-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:bottom-0 [&:not(:last-child)]:before:left-3.5 [&:not(:last-child)]:before:top-8 [&:not(:last-child)]:before:border-l">
                  <span class="grid size-7 shrink-0 place-items-center rounded-full bg-secondary"><svg [lucideIcon]="event.icon" class="size-3.5"></svg></span>
                  <a [routerLink]="event.link" class="min-w-0 flex-1 pt-1" [class]="event.link ? 'hover:underline' : ''">{{ event.text }}</a>
                  <span class="whitespace-nowrap pt-1 text-xs text-muted-foreground" [title]="formatDate(event.at)">{{ ago(event.at) }}</span>
                </li>
              }
            </ol>
            @if (activity().length > 6) {
              <button type="button" class="mt-4 text-xs font-medium underline underline-offset-4" (click)="more.set(!more())">
                {{ more() ? "Show less" : "View all " + activity().length }}
              </button>
            }
          </section>
        </div>

        <div class="grid min-w-0 gap-4">
          <section class="card p-5 text-sm" aria-label="Contact">
            <div class="flex items-center justify-between">
              <h2 class="font-semibold">Contact</h2>
              <button type="button" class="text-xs font-medium underline underline-offset-4" (click)="edit()">Edit</button>
            </div>
            <ul class="mt-3 space-y-1">
              @for (line of contact(); track line.text) {
                <li class="flex items-center gap-2.5">
                  <svg [lucideIcon]="line.icon" class="size-4 shrink-0 text-muted-foreground"></svg>
                  <a [href]="line.link" class="min-w-0 flex-1 truncate hover:underline">{{ line.text }}</a>
                  <button type="button" class="btn btn-ghost size-8 p-0 text-muted-foreground" [attr.aria-label]="'Copy ' + line.text" (click)="copy(line.text)">
                    <svg lucideCopy class="!size-3.5"></svg>
                  </button>
                </li>
              }
              @if (!u.phone) {
                <li class="flex items-center gap-2.5 text-muted-foreground"><svg lucidePhone class="size-4"></svg> No phone number</li>
              }
            </ul>
          </section>

          <section class="card p-5 text-sm" aria-label="Addresses">
            <h2 class="font-semibold">Addresses</h2>
            @for (a of addresses(); track a.label) {
              <p class="mt-3 text-xs text-muted-foreground">{{ a.label }}</p>
              <address class="not-italic">
                {{ a.to.fullName }}<br />{{ a.to.street }}<br />{{ a.to.city }}, {{ a.to.state }} {{ a.to.zipCode }}<br />{{ a.to.country }}
              </address>
            } @empty {
              <p class="mt-2 text-muted-foreground">No saved address.</p>
            }
          </section>

          <section class="card p-5 text-sm" aria-label="Devices">
            <h2 class="font-semibold">Devices</h2>
            <p class="mb-3 text-xs text-muted-foreground">Where this person is signed in.</p>
            <app-login-list [userId]="u.id" />
          </section>

          <section class="card p-5 text-sm" aria-label="Marketing">
            <h2 class="font-semibold">Marketing</h2>
            <label class="mt-3 flex cursor-pointer items-center justify-between gap-3">
              <span>
                Newsletter
                <span class="block text-xs text-muted-foreground">{{
                  subscription() ? "Subscribed · " + formatDay(subscription()!.subscribedAt) : "Only turn it on when the customer asked for it."
                }}</span>
              </span>
              <input
                type="checkbox"
                class="switch"
                role="switch"
                [checked]="!!subscription()"
                [disabled]="newsletter.isPending() || !subscribers.data()"
                (change)="newsletter.mutate(!subscription())"
              />
            </label>
          </section>

          <section class="card p-5 text-sm" aria-label="Notes">
            <h2 class="font-semibold">Notes</h2>
            <p class="text-xs text-muted-foreground">Only your team sees them.</p>
            <ul class="mt-3 space-y-2">
              @for (n of notes.data(); track n.id) {
                <li class="group relative rounded-xl bg-secondary p-3 pr-9">
                  <p class="whitespace-pre-line break-words">{{ n.text }}</p>
                  <p class="mt-1 text-xs text-muted-foreground">{{ n.authorName }} · {{ formatDay(n.createdAt) }}</p>
                  <button
                    type="button"
                    class="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-background hover:text-destructive"
                    [attr.aria-label]="'Delete note: ' + n.text.slice(0, 40)"
                    [disabled]="removeNote.isPending()"
                    (click)="deleting.set(n)"
                  >
                    <svg lucideTrash2 class="size-3.5"></svg>
                  </button>
                </li>
              }
            </ul>
            <form class="mt-3 space-y-2" (submit)="$event.preventDefault(); note.value.trim() && saveNote.mutate(note.value.trim())">
              <textarea #note class="textarea min-h-16" rows="2" maxlength="2000" placeholder="Add a note…" aria-label="Add a note"></textarea>
              <button type="submit" class="btn btn-outline btn-sm" [disabled]="saveNote.isPending()">Add note</button>
            </form>
          </section>

          <section class="card p-5 text-sm" aria-label="Wishlist">
            <div class="flex items-center justify-between">
              <h2 class="font-semibold">Wishlist</h2>
              <span class="badge badge-secondary">{{ wishlist.data()?.length ?? 0 }}</span>
            </div>
            <ul class="mt-3 space-y-3">
              @for (p of wishlist.data(); track p.id) {
                <li>
                  <a [routerLink]="['/products', p.id]" class="group flex items-center gap-3">
                    <app-product-art [seed]="p.sku" [category]="p.categoryId" [imageUrl]="p.imageUrls?.[0]" class="size-9 shrink-0 !rounded-lg" />
                    <span class="min-w-0">
                      <span class="block truncate font-medium group-hover:underline">{{ p.name }}</span>
                      <span class="text-xs text-muted-foreground">{{ formatMoney(p.price) }}</span>
                    </span>
                  </a>
                </li>
              } @empty {
                <li class="text-muted-foreground">Nothing saved.</li>
              }
            </ul>
          </section>
        </div>
      </div>

      <dialog appDialog class="dialog" aria-label="Edit contact" [(open)]="editing">
        <h2 class="pr-6 text-lg font-semibold">Edit contact</h2>
        <p class="text-sm text-muted-foreground">The email address is the sign-in name and cannot be changed here. Leave the phone empty to free the number. A customer or seller is then asked for a new one.</p>
        <form class="grid gap-4" (submit)="form.submit($event, saveContact.mutate)">
          <app-field label="Name" [error]="form.error(form.fields.displayName)">
            <input class="input" [formField]="form.fields.displayName" />
          </app-field>
          <app-field label="Phone" [error]="form.error(form.fields.phone)">
            <input class="input" type="tel" [formField]="form.fields.phone" />
          </app-field>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-outline" (click)="editing.set(false)">Cancel</button>
            <button type="submit" class="btn btn-primary" [disabled]="saveContact.isPending()">Save</button>
          </div>
        </form>
      </dialog>
    } @else if (user.isError()) {
      <p class="card p-10 text-center text-sm" role="alert">We could not find this customer.</p>
    } @else {
      <div role="status" aria-label="Loading">
        <div class="skeleton h-24 rounded-2xl"></div>
        <div class="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div class="skeleton h-80 rounded-2xl"></div>
          <div class="skeleton h-80 rounded-2xl"></div>
        </div>
      </div>
    }

    <app-confirm-dialog
      heading="Delete this note?"
      [about]="deleting() ? '“' + deleting()!.text.slice(0, 80) + '”. You cannot undo this.' : undefined"
      [saving]="removeNote.isPending()"
      (closed)="deleting.set(null)"
      (confirmed)="removeNote.mutate(deleting()!.id)"
    />
  `,
})
export class AdminCustomerPage {
  readonly id = input.required<string>();

  protected readonly ago = ago;
  protected readonly formatDate = formatDate;
  protected readonly formatDay = formatDay;
  protected readonly formatMoney = formatMoney;
  protected readonly initials = initials;
  protected readonly lookOf = lookOf;
  protected readonly placeOf = placeOf;
  protected readonly statusBadge = statusBadge;
  protected readonly statusLabel = statusLabel;
  protected readonly tileFor = tileFor;
  protected readonly noteBox = viewChild<ElementRef<HTMLTextAreaElement>>("note");
  protected readonly tabs = Object.keys(TABS) as Tab[];
  protected readonly tab = signal<Tab>("All");
  protected readonly more = signal(false);
  protected readonly editing = signal(false);
  protected readonly short = (orderNumber: string) => orderNumber.replace(/^ORD-/, "#");
  protected readonly itemsOf = (o: Order) =>
    o.items.map((i) => (i.productName ?? i.sku) + (i.quantity > 1 ? ` ×${i.quantity}` : "")).join(", ");

  protected readonly user = injectQuery(() => ({
    queryKey: ["admin", "users", this.id()],
    queryFn: () => getAdminUser(this.id()),
  }));
  // shortcut: the latest 100 orders and 50 reviews, add pages for customers with more
  protected readonly orders = injectQuery(() => ({
    queryKey: ["admin", "orders-of", this.id()],
    queryFn: () => listAllOrders(100, this.id()),
  }));
  private readonly reviews = injectQuery(() => ({
    queryKey: ["admin", "reviews", "of", this.id()],
    queryFn: () => listAllReviews({ userId: this.id(), size: 50 }),
  }));
  protected readonly wishlist = injectQuery(() => ({
    queryKey: ["admin", "wishlist-of", this.id()],
    queryFn: () => getWishlistOf(this.id()),
  }));
  protected readonly notes = injectQuery(() => ({
    queryKey: ["admin", "notes", this.id()],
    queryFn: () => listNotes(this.id()),
  }));
  private readonly allTotals = injectTotals();
  protected readonly subscribers = injectSubscribers();

  private readonly totals = computed(() => this.allTotals.data()?.find((t) => t.userId === this.id()));
  protected readonly segments = computed(() => segmentsOf(this.user.data()!, this.totals()));
  protected readonly numbers = computed(() => {
    const t = this.totals();
    return [
      { label: "Orders", value: t?.orders ?? 0 },
      { label: "Total spent", value: formatMoney(t?.spent ?? 0) },
      { label: "Avg. order", value: t ? formatMoney(Math.round(t.spent / t.orders)) : "—" },
      { label: "Last order", value: ago(t?.lastOrderAt) },
    ];
  });
  protected only(tab: Tab) {
    return (this.orders.data()?.content ?? []).filter(TABS[tab]);
  }

  protected readonly activity = computed(() => {
    const orders = (this.orders.data()?.content ?? []).flatMap((o) => {
      const link = ["/account/orders", o.id];
      const name = this.short(o.orderNumber);
      return [
        { icon: LucideShoppingCart, at: o.createdAt, text: `Placed order ${name} · ${formatMoney(o.totalAmount, o.currency)}`, link },
        { icon: LucidePackageCheck, at: o.deliveredAt, text: `Received order ${name}`, link },
        { icon: LucideX, at: o.cancelledAt, text: `Order ${name} was cancelled`, link },
      ];
    });
    const reviews = (this.reviews.data()?.content ?? []).map((r) => ({
      icon: LucideStar,
      at: r.review.createdAt,
      text: `Left a ${r.review.rating}-star review on ${r.productName ?? "a product"}`,
      link: ["/products", r.productId],
    }));
    const joined = { icon: LucideUserRoundPlus, at: this.user.data()?.createdAt, text: "Created the account", link: null };
    return [...orders, ...reviews, joined]
      .flatMap(({ at, ...event }) => (at ? [{ ...event, at }] : []))
      .sort((a, b) => toDate(b.at).getTime() - toDate(a.at).getTime());
  });
  protected readonly contact = computed(() => {
    const { email, phone } = this.user.data()!;
    return [
      { icon: LucideMail, text: email, link: `mailto:${email}` },
      ...(phone ? [{ icon: LucidePhone, text: phone, link: `tel:${phone}` }] : []),
    ];
  });
  protected readonly addresses = computed(() => {
    const { shippingAddress, billingAddress } = this.user.data()!;
    return [
      ...(shippingAddress ? [{ label: "Delivery", to: shippingAddress }] : []),
      ...(billingAddress ? [{ label: "Billing", to: billingAddress }] : []),
    ];
  });
  protected readonly subscription = computed(() =>
    this.subscribers.data()?.find((s) => s.email === this.user.data()?.email.toLowerCase()),
  );

  protected readonly form = zodForm(ContactSchema, { displayName: "", phone: "" });
  protected readonly saveContact = injectChange({
    send: ({ displayName, phone }: z.infer<typeof ContactSchema>) =>
      updateUser(this.id(), { displayName, phone }),
    done: () => "Contact updated",
    failed: "Failed",
    reload: [["admin", "users"]],
    then: () => this.editing.set(false),
  });
  protected readonly newsletter = injectChange({
    send: (on: boolean) => (on ? subscribeToNewsletter : unsubscribeFromNewsletter)(this.user.data()!.email),
    done: () => "Newsletter updated",
    failed: "Failed",
    reload: [["admin", "subscribers"]],
  });
  protected readonly deleting = signal<UserNote | null>(null);
  protected readonly removeNote = injectChange({
    send: (noteId: string) => deleteNote(this.id(), noteId),
    done: () => "Note deleted",
    failed: "Failed",
    reload: [["admin", "notes"]],
    then: () => this.deleting.set(null),
  });
  protected readonly saveNote = injectChange({
    send: (text: string) => addNote(this.id(), text),
    done: () => "Note added",
    failed: "Failed",
    reload: [["admin", "notes"]],
    then: () => (this.noteBox()!.nativeElement.value = ""),
  });

  protected edit() {
    const { displayName, phone } = this.user.data()!;
    this.form.reset({ displayName: displayName ?? "", phone: phone ?? "" });
    this.editing.set(true);
  }

  protected copy(text: string) {
    navigator.clipboard.writeText(text).then(
      () => toast.success("Copied"),
      () => toast.error("Copying did not work"),
    );
  }
}
