import { z } from 'zod';
import { normalizeEgyptianPhone, toLatinDigits } from '@/lib/phone';

/** Messages are i18n keys, translated where they are shown. */
const phone = z.string().transform((value, ctx) => {
  const normalized = normalizeEgyptianPhone(value);
  if (!normalized) {
    ctx.addIssue({ code: 'custom', message: 'auth.validation.phone' });
    return z.NEVER;
  }
  return normalized;
});

const digits = (re: RegExp, message: string) =>
  z
    .string()
    .transform((v) => toLatinDigits(v).trim())
    .refine((v) => re.test(v), message);

/** New PINs are 4 digits (HANDOFF §3.1). */
const newPin = digits(/^\d{4}$/, 'auth.validation.pin4');
/** Existing PINs may be 4–6 digits (the old app allowed 6). */
const anyPin = digits(/^\d{4,6}$/, 'auth.validation.pinAny');

const name = z.string().trim().min(1, 'auth.validation.name').max(80, 'auth.validation.name');
const governorate = z.string().min(1, 'auth.validation.governorate');

const samePins = (v: { pin: string; confirm: string }) => v.pin === v.confirm;
const mismatch = { message: 'auth.validation.pinMismatch', path: ['confirm'] };

export const signupSchema = z
  .object({ name, phone, governorate, pin: newPin, confirm: z.string() })
  .refine((v) => samePins({ ...v, confirm: toLatinDigits(v.confirm).trim() }), mismatch);

export const loginSchema = z.object({ phone, pin: anyPin });

export const secureSchema = z
  .object({ phone, pin: newPin, confirm: z.string() })
  .refine((v) => samePins({ ...v, confirm: toLatinDigits(v.confirm).trim() }), mismatch);

export const changePinSchema = z
  .object({ current: anyPin, pin: newPin, confirm: z.string() })
  .refine((v) => samePins({ ...v, confirm: toLatinDigits(v.confirm).trim() }), mismatch);

export const profileSchema = z.object({ name, governorate });

export type SignupInput = z.input<typeof signupSchema>;
export type SignupValues = z.output<typeof signupSchema>;
export type LoginInput = z.input<typeof loginSchema>;
export type LoginValues = z.output<typeof loginSchema>;
export type SecureInput = z.input<typeof secureSchema>;
export type SecureValues = z.output<typeof secureSchema>;
export type ChangePinInput = z.input<typeof changePinSchema>;
export type ChangePinValues = z.output<typeof changePinSchema>;
export type ProfileInput = z.input<typeof profileSchema>;
