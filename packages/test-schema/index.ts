import { z } from 'zod';

const text = z.string().min(1).max(512);
export const fixtureOrigin = 'https://sentinel.test';

const path = text.refine((value) =>
  value.startsWith('/') && !value.startsWith('//') &&
  !/[\\\s\u0000-\u001f\u007f]/u.test(value) &&
  URL.canParse(value, fixtureOrigin) &&
  new URL(value, fixtureOrigin).origin === fixtureOrigin,
  'Expected a fixture-relative path',
);

const target = z.union([
  z.object({
    role: z.enum(['button', 'link', 'heading', 'textbox', 'combobox', 'checkbox', 'radio', 'status', 'spinbutton', 'img', 'listitem']),
    name: text.optional(),
  }).strict(),
  z.object({ label: text }).strict(),
  z.object({ testId: text }).strict(),
  z.object({ text }).strict(),
]);

const withTarget = <T extends string>(action: T) =>
  z.object({ action: z.literal(action), target }).strict();

const step = z.discriminatedUnion('action', [
  z.object({ action: z.literal('navigate'), url: path }).strict(),
  withTarget('click'),
  withTarget('fill').extend({ value: z.string().max(2048) }),
  withTarget('select').extend({ value: text }),
  withTarget('press').extend({ key: z.enum(['Enter', 'Escape', 'Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Backspace', 'Delete']) }),
  withTarget('check'),
  withTarget('uncheck'),
  withTarget('hover'),
  withTarget('scroll'),
  withTarget('waitForElement'),
  z.object({ action: z.literal('waitForNavigation'), url: path }).strict(),
  z.object({ action: z.literal('screenshot') }).strict(),
  withTarget('assertVisible'),
  withTarget('assertText').extend({ expected: z.string().max(2048) }),
  z.object({ action: z.literal('assertUrl'), url: path }).strict(),
  withTarget('assertCount').extend({ expected: z.number().int().min(0).max(10000) }),
  withTarget('assertEnabled').extend({ expected: z.boolean().default(true) }),
  z.object({ action: z.literal('assertResponseStatus'), url: path, expected: z.number().int().min(100).max(599) }).strict(),
  withTarget('assertNumericValue').extend({ expected: z.number().finite() }),
]);

export const planSchema = z.object({
  schemaVersion: z.literal('1.0'),
  name: text,
  objective: text.optional(),
  preconditions: z.array(text).max(20).default([]),
  environment: z.literal('fixture').default('fixture'),
  testData: z.record(text, text).default({}),
  cleanup: z.array(text).max(20).default([]),
  timeoutMs: z.number().int().min(1000).max(60000).default(15000),
  stepTimeoutMs: z.number().int().min(100).max(10000).default(2000),
  steps: z.array(step).min(1).max(50),
}).strict();

export type Plan = z.infer<typeof planSchema>;
export type Step = Plan['steps'][number];
export type Target = z.infer<typeof target>;
