import { z } from 'zod';

const responseSchema = z.object({
  status: z.literal('completed'),
  output: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })),
  usage: z.object({
    input_tokens: z.number().int().nonnegative(),
    output_tokens: z.number().int().nonnegative(),
  }).optional(),
});

export type OpenAiConfig = { model: string; apiKey: string };

export async function requestStructured(config: OpenAiConfig, options: {
  input: string; instructions: string; name: string; schema: object; maxTokens: number;
}, request = fetch) {
  const response = await request('https://api.openai.com/v1/responses', {
    method: 'POST', redirect: 'error',
    headers: { Authorization: 'Bearer ' + config.apiKey, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      model: config.model, store: false, max_output_tokens: options.maxTokens,
      instructions: options.instructions, input: options.input,
      text: { format: { type: 'json_schema', name: options.name, strict: true, schema: options.schema } },
    }),
  });
  if (!response.ok) throw new Error('Structured request failed');
  const payload = responseSchema.parse(await response.json());
  const content = payload.output.filter(({ type }) => type === 'message').flatMap(({ content }) => content ?? []);
  if (content.length !== 1 || content[0].type !== 'output_text' || !content[0].text) {
    throw new Error('Structured response missing');
  }
  const usage = payload.usage;
  return {
    proposal: JSON.parse(content[0].text) as unknown,
    usage: usage ? { input: usage.input_tokens, output: usage.output_tokens } : undefined,
  };
}
