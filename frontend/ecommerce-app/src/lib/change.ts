import { inject } from "@angular/core";
import { QueryClient, injectMutation } from "@tanstack/angular-query";
import { toast } from "@/components/toaster";
import { errorMessage } from "@/lib/utils";

/** Sends a change, tells the user how it went and reloads the lists it touched. */
export function injectChange<Input, Result>(change: {
  send: (input: Input) => Promise<Result>;
  done: (result: Result) => string;
  failed: string;
  reload?: string[][];
  then?: (result: Result) => void;
}) {
  const client = inject(QueryClient);
  return injectMutation(() => ({
    mutationFn: change.send,
    onSuccess: (result: Result) => {
      toast.success(change.done(result));
      for (const queryKey of change.reload ?? []) void client.invalidateQueries({ queryKey });
      change.then?.(result);
    },
    onError: (err: Error) => toast.error(errorMessage(err, change.failed)),
  }));
}
