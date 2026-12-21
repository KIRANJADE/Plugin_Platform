import { z } from 'zod';

/** Same limits as the API, so the form and the server agree. */
export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, 'Enter your username')
    .min(3, 'Username must be at least 3 characters')
    .max(50, 'Username must be 50 characters or fewer'),
  password: z
    .string()
    .min(1, 'Enter your password')
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be 128 characters or fewer'),
  remember: z.boolean(),
});

export type LoginValues = z.infer<typeof loginSchema>;
