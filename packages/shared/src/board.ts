// Board answers (§6.1, §6.4): written by the dictionary pipeline, read by the game engine.
import { z } from 'zod';

export const boardAnswerSchema = z.object({
  /** Normalized form (§6.5), the one guesses are compared against. */
  normalized: z.string().regex(/^[a-zñ]{3,9}$/),
  /** Visible form, with accents. */
  display: z.string().min(1),
  /** Region bitmask (§6.2). */
  regions: z.number().int().nonnegative(),
});

export type BoardAnswer = z.infer<typeof boardAnswerSchema>;
