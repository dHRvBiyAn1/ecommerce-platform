import { z } from "zod";

/** The same rule as MobileNumber.java, which also brings the number into one form. */
export const isMobile = (text: string) =>
  /^((\+|00)?91|0)?[6-9]\d{9}$|^\+(?!91)[1-9]\d{7,14}$/.test(text.replace(/[ ()-]/g, ""));

export const MobileSchema = z.string().trim().refine(isMobile, "Enter a valid mobile number");
