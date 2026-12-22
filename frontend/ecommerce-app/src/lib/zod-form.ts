import { signal } from "@angular/core";
import { type FieldTree, type SchemaPathTree, form, validateStandardSchema } from "@angular/forms/signals";
import type { z } from "zod";

/** A signal form checked by a zod schema. Errors show after the first try to send it. */
export function zodForm<Values extends object, Output>(
  schema: z.ZodType<Output, z.ZodTypeDef, Values>,
  initial: Values,
  options: { showErrorsOnBlur?: boolean; rules?: (path: SchemaPathTree<Values>) => void } = {},
) {
  const model = signal(initial);
  const fields = form(model, (path) => {
    validateStandardSchema(path as never, schema as never);
    options.rules?.(path);
  });
  const submitted = signal(false);
  const saving = signal(false);

  return {
    model,
    fields,
    saving: saving.asReadonly(),
    error(field: FieldTree<unknown>): string | undefined {
      const show = submitted() || (options.showErrorsOnBlur && field().touched());
      return show ? field().errors()[0]?.message : undefined;
    },
    reset(values: Values) {
      model.set(values);
      submitted.set(false);
    },
    async submit(event: Event, save: (values: Output) => unknown) {
      event.preventDefault();
      if (saving()) return;
      submitted.set(true);
      const result = schema.safeParse(model());
      if (!result.success) {
        fields().errorSummary()[0]?.fieldTree().focusBoundControl();
        return;
      }
      saving.set(true);
      try {
        await save(result.data);
      } finally {
        saving.set(false);
      }
    },
  };
}
