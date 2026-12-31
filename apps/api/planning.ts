import {
  BadGatewayException, BadRequestException, HttpException, Logger,
  ServiceUnavailableException, UnprocessableEntityException,
} from '@nestjs/common';
import {
  draftPlan, openAiPlanningProvider, PlannerError, type PlanningProvider,
} from '../../packages/ai-engine/index.js';
import { analyzeFailure, openAiFailureProvider, type FailureProvider } from '../../packages/ai-engine/failure.js';
import type { failureSignals } from '../../packages/ai-engine/failure.js';

export function configuredPlanner(): PlanningProvider | undefined {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.AI_PLANNER_MODEL?.trim();
  return apiKey && model ? openAiPlanningProvider({ apiKey, model }) : undefined;
}

export function configuredFailureProvider(): FailureProvider | undefined {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.AI_FAILURE_MODEL?.trim() || process.env.AI_PLANNER_MODEL?.trim();
  return apiKey && model ? openAiFailureProvider({ apiKey, model }) : undefined;
}

export class PlanDrafts {
  private readonly logger = new Logger(PlanDrafts.name);
  private readonly counts = new Map<string, number>();
  private window = -1;
  private total = 0;
  private active = 0;

  constructor(
    private readonly provider?: PlanningProvider,
    private readonly failureProvider?: FailureProvider,
  ) {}

  private reserve(organizationId: string) {
    const hour = Math.floor(Date.now() / 3600000);
    if (hour !== this.window) {
      this.window = hour;
      this.counts.clear();
      this.total = 0;
    }
    const count = this.counts.get(organizationId) ?? 0;
    if (count >= 5 || this.total >= 60 || this.active >= 2) {
      throw new HttpException('AI request limit reached', 429);
    }
    this.counts.set(organizationId, count + 1);
    this.total++;
    this.active++;
  }

  async generate(organizationId: string, instruction: string) {
    if (!this.provider) throw new ServiceUnavailableException('AI planning has not been configured');
    this.reserve(organizationId);
    try {
      const { plan, usage } = await draftPlan(this.provider, instruction);
      if (usage) this.logger.log({ event: 'ai_plan_generated', organizationId, ...usage });
      return { plan };
    } catch (error) {
      if (error instanceof PlannerError && error.kind === 'invalid') {
        throw new BadRequestException('Remove sensitive information and check the instruction length');
      }
      if (error instanceof PlannerError && error.kind === 'unsupported') {
        throw new UnprocessableEntityException('The fixture cannot express this requested workflow');
      }
      throw new BadGatewayException('AI planning could not produce a valid draft');
    } finally {
      this.active--;
    }
  }

  async analyze(organizationId: string, signals: NonNullable<ReturnType<typeof failureSignals>>) {
    if (!this.failureProvider) throw new ServiceUnavailableException('AI failure analysis has not been configured');
    this.reserve(organizationId);
    try {
      const { analysis, usage } = await analyzeFailure(this.failureProvider, signals);
      if (usage) this.logger.log({ event: 'ai_failure_analyzed', organizationId, ...usage });
      return analysis;
    } catch {
      throw new BadGatewayException('AI could not produce valid investigation suggestions');
    } finally {
      this.active--;
    }
  }
}
