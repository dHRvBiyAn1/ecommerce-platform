import { Component, input } from "@angular/core";
import { type FieldTree, FormField } from "@angular/forms/signals";
import { z } from "zod";
import type { Address } from "@/api/types";
import { Field } from "@/components/field";

export const PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{6,20}$/, "Enter a valid phone number");

const text = (min: number, max: number) => z.string().trim().min(min, "Required").max(max);

export const AddressSchema = z.object({
  fullName: text(2, 120),
  phone: PhoneSchema,
  street: text(3, 200),
  city: text(2, 80),
  state: text(2, 80),
  zipCode: text(3, 20),
  country: text(2, 80),
});

export const EMPTY_ADDRESS = {
  fullName: "",
  phone: "",
  street: "",
  city: "",
  state: "",
  zipCode: "",
  country: "IN",
};

/** The address without missing values, as a form needs it. */
export const filled = (address?: Address | null) => {
  const values = { ...EMPTY_ADDRESS };
  for (const key of Object.keys(values) as (keyof Address)[]) values[key] = address?.[key] ?? values[key];
  return values;
};

/** The address part of a form. Sits in the form's own two-column grid. */
@Component({
  selector: "app-address-fields",
  imports: [Field, FormField],
  host: { class: "contents" },
  template: `
    <app-field label="Full name" class="sm:col-span-2" [error]="error()(fields().fullName)">
      <input class="input" autocomplete="name" [formField]="fields().fullName" />
    </app-field>
    <app-field label="Phone" [error]="error()(fields().phone)">
      <input class="input" inputmode="tel" autocomplete="tel" [formField]="fields().phone" />
    </app-field>
    <app-field label="ZIP / postal code" [error]="error()(fields().zipCode)">
      <input class="input" inputmode="numeric" autocomplete="postal-code" [formField]="fields().zipCode" />
    </app-field>
    <app-field label="Street" class="sm:col-span-2" [error]="error()(fields().street)">
      <input class="input" autocomplete="street-address" [formField]="fields().street" />
    </app-field>
    <app-field label="City" [error]="error()(fields().city)">
      <input class="input" autocomplete="address-level2" [formField]="fields().city" />
    </app-field>
    <app-field label="State" [error]="error()(fields().state)">
      <input class="input" autocomplete="address-level1" [formField]="fields().state" />
    </app-field>
    <app-field label="Country" class="sm:col-span-2" [error]="error()(fields().country)">
      <input class="input" autocomplete="country" [formField]="fields().country" />
    </app-field>
  `,
})
export class AddressFields {
  readonly fields = input.required<FieldTree<typeof EMPTY_ADDRESS>>();
  readonly error = input.required<(field: FieldTree<unknown>) => string | undefined>();
}
