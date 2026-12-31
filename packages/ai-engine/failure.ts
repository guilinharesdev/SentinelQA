import { z } from 'zod';
import { requestStructured, type OpenAiConfig } from './openai.js';

const assertion = z.enum([
  'assertVisible', 'assertText', 'assertUrl', 'assertCount', 'assertEnabled',
  'assertResponseStatus', 'assertNumericValue',
]);

const stepSchema = z.object({
  position: z.number().int().min(1).max(50),
  status: z.string(),
  step: z.object({ action: z.string() }),
  actual: z.unknown(),
});
const reportSchema = z.object({
  steps: z.array(stepSchema).max(50),
  browserErrors: z.array(z.unknown()).max(50).default([]),
  failedRequests: z.array(z.unknown()).max(50).default([]),
});

export function failureSignals(status: 'FAILED' | 'TIMED_OUT', report: unknown) {
  const candidate = reportSchema.safeParse(report);
  if (!candidate.success) return null;
  const { steps, browserErrors, failedRequests } = candidate.data;
  const failed = steps.find((step) => step.status === 'failed' || step.status === 'timed-out');
  const action = assertion.safeParse(failed?.step.action);
  const failureCategory = status === 'TIMED_OUT' ? 'timeout' : 'assertion_mismatch';
  if (status === 'FAILED' && (!failed || !action.success)) return null;
  return {
    failureCategory,
    failedStep: failed?.position ?? null,
    assertion: action.success ? action.data : null,
    observedValueMissing: failed?.actual === null,
    browserErrorCount: browserErrors.length,
    failedRequestCount: failedRequests.length,
  } as const;
}

type Signals = NonNullable<ReturnType<typeof failureSignals>>;
const suggestions = {
  reviewEvidence: 'Compare o valor esperado com o observado e com a captura do navegador no relatório.',
  reproduce: 'Repita o roteiro no mesmo ambiente para verificar se a falha ocorre novamente.',
  checkSelector: 'Confira se o seletor ainda aponta para o elemento que o teste deveria verificar.',
  reviewExpectedText: 'Confirme com a especificação do fluxo se o texto esperado pelo roteiro continua correto.',
  reviewNavigation: 'Confira a rota ou o redirecionamento esperado após a etapa anterior.',
  reviewResponse: 'Compare o status HTTP esperado com o observado e confira a resposta correspondente.',
  reviewTiming: 'Revise a etapa que atingiu o limite e verifique se a espera corresponde à condição que libera a próxima ação.',
  inspectConsole: 'Examine os erros de navegador registrados durante a execução e verifique se coincidem com a etapa afetada.',
  inspectNetwork: 'Examine os pedidos de rede que falharam e verifique se algum deles é necessário para o fluxo.',
} as const;
type Suggestion = keyof typeof suggestions;

function available(signals: Signals): [Suggestion, Suggestion, ...Suggestion[]] {
  const choices: [Suggestion, Suggestion, ...Suggestion[]] = ['reviewEvidence', 'reproduce'];
  if (signals.failureCategory === 'timeout') choices.push('reviewTiming');
  if (signals.assertion === 'assertText') choices.push('reviewExpectedText');
  if (signals.observedValueMissing || signals.assertion === 'assertVisible') choices.push('checkSelector');
  if (signals.assertion === 'assertUrl') choices.push('reviewNavigation');
  if (signals.assertion === 'assertResponseStatus') choices.push('reviewResponse');
  if (signals.browserErrorCount > 0) choices.push('inspectConsole');
  if (signals.failedRequestCount > 0) choices.push('inspectNetwork');
  return choices;
}

export interface FailureProvider {
  suggest(signals: Signals, choices: readonly Suggestion[]):
    Promise<{ proposal: unknown; usage?: { input: number; output: number } }>;
}

export async function analyzeFailure(provider: FailureProvider, signals: Signals) {
  const choices = available(signals);
  const result = await provider.suggest(signals, choices);
  const schema = z.object({ suggestions: z.array(z.enum(choices)).min(1).max(3) }).strict();
  const { suggestions: selected } = schema.parse(result.proposal);
  return {
    analysis: {
      category: signals.failureCategory,
      failedStep: signals.failedStep,
      suggestions: [...new Set(selected)].map((id) => suggestions[id]),
    },
    usage: result.usage,
  };
}

export function openAiFailureProvider(config: OpenAiConfig, request = fetch): FailureProvider {
  return {
    async suggest(signals, choices) {
      return requestStructured(config, {
        input: JSON.stringify(signals),
        instructions: [
          'Rank up to three allowed investigation suggestions for this automated browser test.',
          'The suggestion IDs correspond to their plain English meaning. Prefer checks relevant to given signals.',
          'Do not infer a root cause, add free-form text, or publish findings.',
        ].join(' '),
        name: 'failure_investigation', maxTokens: 300,
        schema: {
          type: 'object', additionalProperties: false, required: ['suggestions'],
          properties: { suggestions: { type: 'array', items: { type: 'string', enum: choices } } },
        },
      }, request);
    },
  };
}
