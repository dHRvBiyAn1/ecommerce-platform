import { persisted } from "@/lib/persisted";

const { state, patch } = persisted("ecom-google", { hint: null as string | null });

/** The Google account this browser used last, as d…@gmail.com. Stays after signing out. */
export const googleAccount = {
  hint: () => state().hint,
  remember: (email: string) => patch({ hint: email.replace(/^(.).*(?=@)/, "$1…") }),
};
