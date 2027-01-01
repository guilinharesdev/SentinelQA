import { githubPublishCheck, githubPullRequests } from './github-client.js';
import { githubWebhook, hasGitHubBinding, listGitHubBindings, saveGitHubBinding } from './github.js';
import { operationalSnapshot } from './operations.js';
import { applyBillingEvent, billingPlan, startBillingCheckout } from './billing.js';
import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException,
  Get, Headers, HttpCode, Inject, NotFoundException, Param, Patch, Post, Query, Req, Res,
  ServiceUnavailableException, StreamableFile, UnauthorizedException, UseGuards, Injectable, ExecutionContext, HttpException,
  type CanActivate,
} from '@nestjs/common';
import { Prisma, PrismaClient, Role } from '@prisma/client';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { createArtifactStore } from '../../packages/shared/artifact-store.js';
import { failureSignals } from '../../packages/ai-engine/failure.js';
import { instructionSchema } from '../../packages/ai-engine/index.js';
import { PlanDrafts } from './planning.js';
import { nextOccurrence } from '../../packages/database/run-schedules.js';
import { workerIsReady } from '../../packages/database/worker-health.js';
import { consumeInvite, inviteCode } from '../../packages/database/alpha-invites.js';
import { activeVersion, admitRun, hasProjectSlot, loadExecutionLimits, lockOrganization, organizationUsage, runSummary } from '../../packages/database/run-admission.js';
import { planSchema } from '../../packages/test-schema/index.js';
import { hashPassword, newSession, sessionDigest, verifyPassword } from './auth.js';

const registration = () => z.enum(['true', 'false']).parse(process.env.ALPHA_INVITE_ONLY ?? 'false') === 'true';
const credentials = z.object({
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(12).max(128),
}).strict();
const name = z.string().trim().min(1).max(120);
const uuid = z.string().uuid().transform((value) => value.toLowerCase());
const projectFields = z.object({ name, description: z.string().trim().max(1000).optional() }).strict();
const projectChanges = projectFields.partial().extend({ archived: z.boolean().optional() })
  .refine((body) => Object.keys(body).length > 0, 'Supply at least one field');
const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: uuid.optional(),
}).strict();

let allowedOrigins: ReadonlySet<string>;
let secureCookies = false;
export function configureApi(value: string | undefined, mode: string | undefined) {
  const production = mode === 'production';
  const parsed = new URL(value ?? 'http://localhost:3001');
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.href !== parsed.origin + '/' ||
      parsed.username || parsed.password || (production && parsed.protocol !== 'https:')) {
    throw new Error('APP_ORIGIN must be an HTTP origin with HTTPS in production');
  }
  const origins = new Set([parsed.origin]);
  if (!production && parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname)) {
    const alias = new URL(parsed);
    alias.hostname = parsed.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
    origins.add(alias.origin);
  }
  allowedOrigins = origins;
  secureCookies = parsed.protocol === 'https:';
  return { production };
}

function read<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new BadRequestException(result.error.issues.map(({ path, message }) =>
      [path.join('.'), message].filter(Boolean).join(' ')));
  }
  return result.data;
}

function tokenFrom(request: Request) {
  return request.headers.cookie?.match(/(?:^|;\s*)sentinel_session=([0-9a-f]{64})(?:;|$)/)?.[1];
}

function cookieOptions() {
  return { httpOnly: true, secure: secureCookies, sameSite: 'lax' as const, path: '/api/v1' };
}

@Injectable()
class BrowserRequestGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    response.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method) || (request.method === 'POST' && ['/api/v1/billing/stripe/webhook', '/api/v1/integrations/github/webhook'].includes(request.path))) return true;
    if (!request.headers.origin || !allowedOrigins.has(request.headers.origin)) {
      throw new ForbiddenException('Request origin does not match');
    }
    return true;
  }
}

@Injectable()
class AuthRateLimit implements CanActivate {
  private readonly attempts = new Map<string, { count: number; expiry: number }>();
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const now = Date.now();
    const ip = request.ip ?? 'unknown';
    for (const [key, item] of this.attempts) {
      if (item.expiry <= now) this.attempts.delete(key);
    }
    const attempt = this.attempts.get(ip);
    if ((attempt?.count ?? 0) >= 10 || (!attempt && this.attempts.size >= 10000)) {
      throw new HttpException('Too many authentication requests', 429);
    }
    this.attempts.set(ip, { count: (attempt?.count ?? 0) + 1, expiry: attempt?.expiry ?? now + 60_000 });
    return true;
  }
}

const feedbackSummary = {
  id: true, category: true, message: true, runId: true, createdAt: true, reviewedAt: true,
} as const;
const publicUser = { id: true, email: true, createdAt: true } as const;
const invalidPasswordHash = '00000000000000000000000000000000:' + '00'.repeat(64);

@Controller('api/v1')
@UseGuards(BrowserRequestGuard)
export class ApiController {
  private readonly artifacts = createArtifactStore();
  private readonly executionLimits = loadExecutionLimits();
  private readonly inviteOnly = registration();

  onModuleDestroy() { this.artifacts.close(); }

  constructor(
    @Inject(PrismaClient) private readonly database: PrismaClient,
    @Inject(PlanDrafts) private readonly drafts: PlanDrafts,
  ) {}

  private async currentUser(request: Request) {
    const token = tokenFrom(request);
    if (!token) throw new UnauthorizedException();
    const session = await this.database.session.findFirst({
      where: { digest: sessionDigest(token), expiresAt: { gt: new Date() } },
      select: { user: { select: publicUser } },
    });
    if (!session) throw new UnauthorizedException();
    return session.user;
  }

  private async authorize(request: Request, organization: string, roles?: Role[]) {
    const organizationId = read(uuid, organization);
    const { id: userId } = await this.currentUser(request);
    const membership = await this.database.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      select: { role: true },
    });
    if (!membership) throw new NotFoundException('Organization not found');
    if (roles && !roles.includes(membership.role)) throw new ForbiddenException();
    return organizationId;
  }

  private setSession(response: Response, session: ReturnType<typeof newSession>) {
    response.cookie('sentinel_session', session.token, { ...cookieOptions(), expires: session.expiresAt });
  }

  @Get('health')
  async health() {
    await this.database.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }

  @Get('health/live')
  liveness() {
    return { status: 'ok' };
  }

  @Get('health/ready')
  async readiness() {
    let ready: boolean;
    try {
      ready = await workerIsReady(this.database);
    } catch {
      throw new ServiceUnavailableException({ status: 'degraded', code: 'DATABASE_UNAVAILABLE' });
    }
    if (!ready) {
      throw new ServiceUnavailableException({ status: 'degraded', code: 'WORKER_UNAVAILABLE' });
    }
    return { status: 'ok' };
  }

  @Get('organizations/:org/integrations/github/bindings')
  async listRepositoryBindings(@Req() request: Request, @Param('org') org: string) {
    const organizationId = await this.authorize(request, org, [Role.OWNER]);
    return listGitHubBindings(this.database, organizationId);
  }

  @Patch('organizations/:org/integrations/github/bindings/:binding')
  async updateRepositoryBinding(@Req() request: Request, @Param('org') org: string,
    @Param('binding') binding: string, @Body() input: unknown) {
    const organizationId = await this.authorize(request, org, [Role.OWNER]);
    const id = read(z.string().regex(/^[a-f0-9]{64}$/), binding);
    const settings = read(z.object({ enabled: z.boolean(), testVersionId: uuid.optional() }).strict(), input);
    return saveGitHubBinding(this.database, organizationId, id, settings);
  }

  @Post('integrations/github/webhook')
  @HttpCode(204)
  async receiveGitHubWebhook(@Req() request: Request & { rawBody?: Buffer },
    @Headers('x-hub-signature-256') signature?: string, @Headers('x-github-event') event?: string) {
    await githubWebhook(this.database, request.rawBody, signature, event, this.executionLimits);
  }

  @Get('operations/metrics')
  operationsMetrics(@Headers('authorization') authorization?: string) {
    return operationalSnapshot(this.database, authorization);
  }

  @Get('auth/registration')
  registrationMode() {
    return { inviteRequired: this.inviteOnly };
  }

  @Post('auth/register')
  @UseGuards(AuthRateLimit)
  async register(@Body() input: unknown, @Res({ passthrough: true }) response: Response) {
    const { email, password, invite } = read(credentials.extend({ invite: inviteCode.optional() }), input);
    if (this.inviteOnly && !invite) {
      throw new ForbiddenException({ code: 'INVITE_REQUIRED', message: 'An alpha invite is required' });
    }
    const passwordHash = await hashPassword(password);
    const session = newSession();
    try {
      const user = await this.database.$transaction(async (transaction) => {
        if (this.inviteOnly && (!invite || !(await consumeInvite(transaction, email, invite)))) {
          throw new ForbiddenException({ code: 'INVITE_INVALID', message: 'Invalid alpha invite' });
        }
        return transaction.user.create({
          data: {
            email, passwordHash,
            sessions: { create: { digest: session.digest, expiresAt: session.expiresAt } },
          },
          select: publicUser,
        });
      });
      this.setSession(response, session);
      return user;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Account could not be registered');
      }
      throw error;
    }
  }

  @Post('auth/login')
  @HttpCode(200)
  @UseGuards(AuthRateLimit)
  async login(@Body() input: unknown, @Res({ passthrough: true }) response: Response) {
    const { email, password } = read(credentials, input);
    const account = await this.database.user.findUnique({
      where: { email }, select: { ...publicUser, passwordHash: true },
    });
    const valid = await verifyPassword(password, account?.passwordHash ?? invalidPasswordHash);
    if (!valid || !account) throw new UnauthorizedException('Invalid email or password');
    const session = newSession();
    await this.database.session.create({
      data: { digest: session.digest, expiresAt: session.expiresAt, userId: account.id },
    });
    this.setSession(response, session);
    return { id: account.id, email: account.email, createdAt: account.createdAt };
  }

  @Post('auth/logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const token = tokenFrom(request);
    if (token) await this.database.session.deleteMany({ where: { digest: sessionDigest(token) } });
    response.clearCookie('sentinel_session', cookieOptions());
  }

  @Get('users/me')
  me(@Req() request: Request) {
    return this.currentUser(request);
  }

  @Get('organizations')
  async organizations(@Req() request: Request, @Query() query: unknown) {
    const { id: userId } = await this.currentUser(request);
    const { limit, cursor } = read(pageSchema, query);
    const rows = await this.database.membership.findMany({
      where: { userId, organizationId: cursor ? { gt: cursor } : undefined },
      select: { organizationId: true, role: true, organization: true },
      orderBy: { organizationId: 'asc' },
      take: limit + 1,
    });
    return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1].organizationId : null };
  }

  @Post('organizations')
  async createOrganization(@Req() request: Request, @Body() input: unknown) {
    const { id: userId } = await this.currentUser(request);
    const fields = read(z.object({ name }).strict(), input);
    return this.database.organization.create({
      data: { ...fields, members: { create: { userId, role: Role.OWNER } } },
    });
  }

  @Post('organizations/:org/billing/checkout')
  async billingCheckout(@Req() request: Request, @Param('org') org: string, @Body() input: unknown) {
    const organizationId = await this.authorize(request, org, [Role.OWNER]);
    const { plan } = read(z.object({ plan: billingPlan }).strict(), input);
    return startBillingCheckout(this.database, organizationId, plan, request.headers.origin!);
  }

  @Post('billing/stripe/webhook')
  @HttpCode(204)
  async billingWebhook(@Req() request: Request & { rawBody?: Buffer }, @Headers('stripe-signature') signature?: string) {
    if (!request.rawBody || !signature) throw new BadRequestException('Stripe signature and raw body are required');
    await applyBillingEvent(this.database, request.rawBody, signature);
  }

  @Get('organizations/:org/projects')
  async projects(@Req() request: Request, @Param('org') org: string, @Query() query: unknown) {
    const organizationId = await this.authorize(request, org);
    const { limit, cursor } = read(pageSchema, query);
    const rows = await this.database.project.findMany({
      where: { organizationId, id: cursor ? { gt: cursor } : undefined },
      orderBy: { id: 'asc' },
      take: limit + 1,
    });
    return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
  }

  @Post('organizations/:org/projects')
  async createProject(@Req() request: Request, @Param('org') org: string, @Body() input: unknown) {
    const organizationId = await this.authorize(request, org, [Role.OWNER, Role.ADMIN]);
    const fields = read(projectFields, input);
    return this.database.$transaction(async (transaction) => {
      await lockOrganization(transaction, organizationId);
      if (!(await hasProjectSlot(transaction, organizationId))) {
        throw new HttpException({ code: 'PROJECT_LIMIT', message: 'Active project limit reached' }, 429);
      }
      return transaction.project.create({ data: { organizationId, ...fields } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  @Patch('organizations/:org/projects/:project')
  async updateProject(@Req() request: Request, @Param('org') org: string,
    @Param('project') project: string, @Body() input: unknown) {
    const organizationId = await this.authorize(request, org, [Role.OWNER, Role.ADMIN]);
    const id = read(uuid, project);
    const { archived, ...fields } = read(projectChanges, input);
    try {
      return await this.database.$transaction(async (transaction) => {
        if (archived !== undefined) await lockOrganization(transaction, organizationId);
        const where = { organizationId_id: { organizationId, id } };
        if (archived === false) {
          const current = await transaction.project.findUniqueOrThrow({ where, select: { archivedAt: true } });
          if (current.archivedAt !== null && !(await hasProjectSlot(transaction, organizationId))) {
            throw new HttpException({ code: 'PROJECT_LIMIT', message: 'Active project limit reached' }, 429);
          }
        }
        return transaction.project.update({
          where, data: { ...fields, archivedAt: archived === undefined ? undefined : archived ? new Date() : null },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Project not found');
      }
      throw error;
    }
  }

  @Get('organizations/:org/projects/:project/schedules')
  async schedules(@Req() request: Request, @Param('org') org: string, @Param('project') project: string) {
    const organizationId = await this.authorize(request, org);
    const projectId = read(uuid, project);
    const items = await this.database.runSchedule.findMany({
      where: { organizationId, testVersion: { testCase: { projectId } } },
      orderBy: { id: 'asc' },
    });
    return { items };
  }

  @Post('organizations/:org/projects/:project/schedules')
  async createSchedule(@Req() request: Request, @Param('org') org: string,
    @Param('project') project: string, @Body() input: unknown) {
    const organizationId = await this.authorize(request, org, [Role.OWNER, Role.ADMIN]);
    const projectId = read(uuid, project);
    const { testVersionId, cadence, startsAt } = read(z.object({
      testVersionId: uuid, cadence: z.enum(['HOURLY', 'DAILY', 'WEEKLY']), startsAt: z.string().datetime(),
    }).strict(), input);
    const nextAt = new Date(startsAt);
    if (nextAt.getTime() <= Date.now()) throw new BadRequestException('First execution must be in the future');
    try {
      return await this.database.$transaction(async (transaction) => {
        const version = await transaction.testVersion.findFirst({
          where: { organizationId, id: testVersionId, testCase: { projectId } },
          select: { id: true },
        });
        if (!version || !(await activeVersion(transaction, organizationId, testVersionId))) {
          throw new NotFoundException('Active test version not found');
        }
        return transaction.runSchedule.create({ data: { organizationId, testVersionId, cadence, nextAt } });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This version already has a schedule');
      }
      throw error;
    }
  }

  @Patch('organizations/:org/projects/:project/schedules/:schedule')
  async toggleSchedule(@Req() request: Request, @Param('org') org: string,
    @Param('project') project: string, @Param('schedule') schedule: string, @Body() input: unknown) {
    const organizationId = await this.authorize(request, org, [Role.OWNER, Role.ADMIN]);
    const projectId = read(uuid, project);
    const id = read(uuid, schedule);
    const { enabled } = read(z.object({ enabled: z.boolean() }).strict(), input);
    return this.database.$transaction(async (transaction) => {
      await transaction.$queryRaw`
        SELECT id FROM "RunSchedule" WHERE id = ${id}::uuid AND "organizationId" = ${organizationId}::uuid
        FOR UPDATE
      `;
      const current = await transaction.runSchedule.findFirst({
        where: { id, organizationId, testVersion: { testCase: { projectId } } },
      });
      if (!current) throw new NotFoundException('Schedule not found');
      if (current.enabled === enabled) return current;
      if (enabled && !(await activeVersion(transaction, organizationId, current.testVersionId))) {
        throw new ConflictException('Restore the project before enabling the schedule');
      }
      const nextAt = enabled ? nextOccurrence(current.nextAt, current.cadence, new Date()) : current.nextAt;
      return transaction.runSchedule.update({ where: { id }, data: { enabled, nextAt } });
    });
  }

  @Post('organizations/:org/test-runs')
  @HttpCode(202)
  async enqueueRun(@Req() request: Request, @Param('org') org: string,
    @Headers('idempotency-key') key: unknown, @Body() input: unknown) {
    const organizationId = await this.authorize(request, org, [Role.OWNER, Role.ADMIN, Role.DEVELOPER]);
    const requestKey = read(uuid, key);
    const { testVersionId } = read(z.object({ testVersionId: uuid }).strict(), input);
    const result = await this.database.$transaction(
      (transaction) => admitRun(transaction, { organizationId, requestKey, testVersionId }, this.executionLimits),
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    if (result.outcome === 'INACTIVE_PROJECT') throw new NotFoundException('Active test version not found');
    if (result.outcome === 'CONFLICT') throw new ConflictException('Idempotency key already belongs to another test version');
    if (result.outcome !== 'QUEUED') {
      throw new HttpException({ code: 'RUN_' + result.outcome, message: 'Execution limit reached' }, 429);
    }
    return result.run;
  }

  @Get('organizations/:org/usage')
  async usage(@Req() request: Request, @Param('org') org: string) {
    const organizationId = await this.authorize(request, org);
    return organizationUsage(this.database, organizationId, this.executionLimits);
  }

  @Get('organizations/:org/feedback')
  async listFeedback(@Req() request: Request, @Param('org') org: string, @Query() query: unknown) {
    const organizationId = await this.authorize(request, org);
    const { id: authorId } = await this.currentUser(request);
    const membership = await this.database.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId: authorId } }, select: { role: true },
    });
    if (!membership) throw new NotFoundException('Organization not found');
    const { limit, cursor } = read(pageSchema, query);
    const scope = { organizationId, authorId: membership.role === Role.OWNER || membership.role === Role.ADMIN
      ? undefined : authorId };
    const after = cursor ? await this.database.alphaFeedback.findFirst({
      where: { ...scope, id: cursor }, select: { createdAt: true, id: true },
    }) : null;
    if (cursor && !after) throw new NotFoundException('Feedback cursor not found');
    const items = await this.database.alphaFeedback.findMany({
      where: {
        ...scope,
        OR: after ? [
          { createdAt: { lt: after.createdAt } },
          { createdAt: after.createdAt, id: { lt: after.id } },
        ] : undefined,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      select: feedbackSummary,
    });
    return { items: items.slice(0, limit), nextCursor: items.length > limit ? items[limit - 1].id : null };
  }

  @Post('organizations/:org/feedback')
  async submitFeedback(@Req() request: Request, @Param('org') org: string, @Body() input: unknown) {
    const organizationId = await this.authorize(request, org);
    const { id: authorId } = await this.currentUser(request);
    const fields = read(z.object({
      category: z.enum(['BUG', 'SUGGESTION', 'OTHER']),
      message: z.string().trim().min(10).max(2000).refine((value) => !value.includes('\u0000'), 'Invalid message'),
      runId: uuid.optional(),
    }).strict(), input);
    return this.database.$transaction(async (transaction) => {
      const membership = await transaction.$queryRaw<{ userId: string }[]>`
        SELECT "userId" FROM "Membership"
        WHERE "organizationId" = ${organizationId}::uuid AND "userId" = ${authorId}::uuid
        FOR NO KEY UPDATE
      `;
      if (!membership.length) throw new NotFoundException('Organization not found');
      if (fields.runId && !(await transaction.testRun.findFirst({
        where: { organizationId, id: fields.runId }, select: { id: true },
      }))) throw new NotFoundException('Run not found');
      const recent = await transaction.alphaFeedback.count({
        where: { organizationId, authorId, createdAt: { gte: new Date(Date.now() - 3600000) } },
      });
      if (recent >= 10) throw new HttpException('Feedback limit reached', 429);
      return transaction.alphaFeedback.create({
        data: { organizationId, authorId, ...fields }, select: feedbackSummary,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  @Patch('organizations/:org/feedback/:feedback')
  async reviewFeedback(@Req() request: Request, @Param('org') org: string,
    @Param('feedback') feedback: string, @Body() input: unknown) {
    const organizationId = await this.authorize(request, org, [Role.OWNER, Role.ADMIN]);
    const id = read(uuid, feedback);
    read(z.object({ reviewed: z.literal(true) }).strict(), input);
    const item = await this.database.alphaFeedback.updateManyAndReturn({
      where: { id, organizationId, reviewedAt: null },
      data: { reviewedAt: new Date() }, select: feedbackSummary,
    });
    const result = item[0] ?? await this.database.alphaFeedback.findFirst({
      where: { id, organizationId }, select: feedbackSummary,
    });
    if (!result) throw new NotFoundException('Feedback not found');
    return result;
  }

  @Get('organizations/:org/notifications')
  async notifications(@Req() request: Request, @Param('org') org: string, @Query() query: unknown) {
    const organizationId = await this.authorize(request, org);
    const { id: userId } = await this.currentUser(request);
    const { limit, cursor } = read(pageSchema, query);
    const after = cursor ? await this.database.runNotification.findUnique({
      where: { organizationId_runId: { organizationId, runId: cursor } },
      select: { runId: true, createdAt: true },
    }) : null;
    if (cursor && !after) throw new NotFoundException('Notification cursor not found');
    const rows = await this.database.runNotification.findMany({
      where: {
        organizationId,
        OR: after ? [
          { createdAt: { lt: after.createdAt } },
          { createdAt: after.createdAt, runId: { lt: after.runId } },
        ] : undefined,
      },
      orderBy: [{ createdAt: 'desc' }, { runId: 'desc' }],
      take: limit + 1,
      select: {
        runId: true, kind: true, createdAt: true,
        reads: { where: { userId }, select: { readAt: true } },
        run: { select: { testVersion: { select: { testCase: { select: { name: true } } } } } },
      },
    });
    return {
      items: rows.slice(0, limit).map(({ reads, run, ...item }) => ({
        ...item, readAt: reads[0]?.readAt ?? null, testName: run.testVersion.testCase.name,
      })),
      nextCursor: rows.length > limit ? rows[limit - 1].runId : null,
    };
  }

  @Post('organizations/:org/notifications/:run/read')
  @HttpCode(204)
  async markNotificationRead(@Req() request: Request, @Param('org') org: string, @Param('run') rawRun: string) {
    const organizationId = await this.authorize(request, org);
    const { id: userId } = await this.currentUser(request);
    const runId = read(uuid, rawRun);
    const notification = await this.database.runNotification.findUnique({
      where: { organizationId_runId: { organizationId, runId } }, select: { runId: true },
    });
    if (!notification) throw new NotFoundException('Notification not found');
    await this.database.notificationRead.createMany({
      data: { organizationId, runId, userId }, skipDuplicates: true,
    });
  }

  @Get('organizations/:org/test-runs')
  async listRuns(@Req() request: Request, @Param('org') org: string, @Query() query: unknown) {
    const organizationId = await this.authorize(request, org);
    const { limit, cursor } = read(pageSchema, query);
    const after = cursor ? await this.database.testRun.findFirst({
      where: { organizationId, id: cursor }, select: { createdAt: true, id: true },
    }) : null;
    if (cursor && !after) throw new NotFoundException('Run cursor not found');
    const rows = await this.database.testRun.findMany({
      where: {
        organizationId,
        OR: after ? [
          { createdAt: { lt: after.createdAt } },
          { createdAt: after.createdAt, id: { lt: after.id } },
        ] : undefined,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1, select: runSummary,
    });
    return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
  }

  @Get('organizations/:org/test-runs/:run')
  async getRun(@Req() request: Request, @Param('org') org: string, @Param('run') run: string) {
    const organizationId = await this.authorize(request, org);
    const result = await this.database.testRun.findFirst({
      where: { organizationId, id: read(uuid, run) },
      select: {
        ...runSummary, report: true, attemptId: true, managedArtifacts: true,
        githubRun: { select: { commitSha: true, deploymentId: true } },
        artifacts: {
          where: { deletedAt: null, expiresAt: { gt: new Date() } },
          select: { attemptId: true, position: true },
        },
      },
    });
    if (!result) throw new NotFoundException('Run not found');
    const { artifacts, attemptId, managedArtifacts, ...runDetail } = result;
    const screenshotPositions = managedArtifacts ? artifacts
      .filter((artifact) => artifact.attemptId === attemptId && result.finishedAt !== null)
      .map(({ position }) => position) : null;
    return { ...runDetail, screenshotPositions };
  }

  @Get('organizations/:org/test-runs/:run/github/pull-requests')
  async pullRequestsForRun(@Req() request: Request, @Param('org') org: string, @Param('run') run: string) {
    const organizationId = await this.authorize(request, org);
    const result = await this.database.testRun.findFirst({
      where: { organizationId, id: read(uuid, run) },
      select: { testVersionId: true, githubRun: true },
    });
    const association = result?.githubRun;
    if (!association || !hasGitHubBinding(organizationId, association)) {
      throw new NotFoundException('GitHub association not found');
    }
    return githubPullRequests(association);
  }

  @Post('organizations/:org/test-runs/:run/github/check')
  @HttpCode(200)
  async publishGitHubCheck(@Req() request: Request, @Param('org') org: string, @Param('run') run: string) {
    const organizationId = await this.authorize(request, org, [Role.OWNER, Role.ADMIN]);
    const runId = read(uuid, run);
    const origin = process.env.APP_ORIGIN;
    if (!origin || new URL(origin).protocol !== 'https:') {
      throw new ServiceUnavailableException('GitHub Check Runs require an HTTPS APP_ORIGIN');
    }
    const details = new URL('/painel', origin);
    details.search = new URLSearchParams({ org: organizationId, run: runId }).toString();

    return this.database.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT g."runId" FROM "GitHubRun" g JOIN "TestRun" r ON r.id = g."runId"
        WHERE r.id = ${runId}::uuid AND r."organizationId" = ${organizationId}::uuid FOR UPDATE OF g
      `;
      const result = await tx.testRun.findFirst({
        where: { organizationId, id: runId },
        select: { testVersionId: true, status: true, finishedAt: true, githubRun: true },
      });
      const association = result?.githubRun;
      if (!association || !hasGitHubBinding(organizationId, association)) {
        throw new NotFoundException('GitHub association not found');
      }
      const { status, finishedAt } = result;
      if (!finishedAt || status === 'QUEUED' || status === 'RUNNING') {
        throw new ConflictException('Run is not complete');
      }
      return githubPublishCheck({ ...association, runId, status, finishedAt, detailsUrl: details.href });
    }, { timeout: 25000 });
  }

  @Post('organizations/:org/test-runs/:run/failure-analysis')
  @HttpCode(200)
  async failureAnalysis(@Req() request: Request, @Param('org') org: string, @Param('run') run: string) {
    const organizationId = await this.authorize(request, org, [Role.OWNER, Role.ADMIN, Role.DEVELOPER]);
    const result = await this.database.testRun.findFirst({
      where: { organizationId, id: read(uuid, run) },
      select: { status: true, report: true, finishedAt: true },
    });
    if (!result) throw new NotFoundException('Run not found');
    if (!result.finishedAt || (result.status !== 'FAILED' && result.status !== 'TIMED_OUT')) {
      throw new ConflictException('This run is not eligible for failure analysis');
    }
    const signals = failureSignals(result.status, result.report);
    if (!signals) throw new ConflictException('The run does not contain analysis evidence');
    return this.drafts.analyze(organizationId, signals);
  }

  @Get('organizations/:org/test-runs/:run/screenshots/:position')
  async screenshot(@Req() request: Request, @Param('org') org: string,
    @Param('run') run: string, @Param('position') rawPosition: string) {
    const organizationId = await this.authorize(request, org);
    const position = read(z.coerce.number().int().min(1).max(50), rawPosition);
    const result = await this.database.testRun.findFirst({
      where: { organizationId, id: read(uuid, run), finishedAt: { not: null } },
      select: { id: true, attemptId: true, managedArtifacts: true },
    });
    if (!result?.attemptId) throw new NotFoundException('Screenshot not found');
    const address = { organizationId, runId: result.id, attemptId: result.attemptId, position };
    const artifact = result.managedArtifacts ? await this.database.executionArtifact.findFirst({
      where: { ...address, deletedAt: null, expiresAt: { gt: new Date() } },
      select: { storage: true },
    }) : { storage: 'LOCAL' as const };
    if (!artifact) throw new NotFoundException('Screenshot not found');
    const buffer = await this.artifacts.read({ ...address, storage: artifact.storage }).catch(() => {
      throw new ServiceUnavailableException('Screenshot storage is unavailable');
    });
    if (!buffer) throw new NotFoundException('Screenshot not found');
    return new StreamableFile(buffer, { type: 'image/png' });
  }

  @Get('organizations/:org/projects/:project/test-cases')
  async testCases(@Req() request: Request, @Param('org') org: string,
    @Param('project') project: string, @Query() query: unknown) {
    const organizationId = await this.authorize(request, org);
    const projectId = read(uuid, project);
    const { limit, cursor } = read(pageSchema, query);
    const exists = await this.database.project.findUnique({
      where: { organizationId_id: { organizationId, id: projectId } }, select: { id: true },
    });
    if (!exists) throw new NotFoundException('Project not found');
    const rows = await this.database.testCase.findMany({
      where: { organizationId, projectId, id: cursor ? { gt: cursor } : undefined },
      orderBy: { id: 'asc' },
      take: limit + 1,
      include: { versions: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 } },
    });
    return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
  }

  @Post('organizations/:org/projects/:project/test-drafts')
  @HttpCode(200)
  async draftTest(@Req() request: Request, @Param('org') org: string,
    @Param('project') project: string, @Body() input: unknown) {
    const organizationId = await this.authorize(request, org, [Role.OWNER, Role.ADMIN, Role.DEVELOPER]);
    const projectId = read(uuid, project);
    const { instruction } = read(z.object({ instruction: instructionSchema }).strict(), input);
    const active = await this.database.project.findFirst({
      where: { organizationId, id: projectId, archivedAt: null }, select: { id: true },
    });
    if (!active) throw new NotFoundException('Active project not found');
    return this.drafts.generate(organizationId, instruction);
  }

  @Post('organizations/:org/projects/:project/test-cases')
  async createTestCase(@Req() request: Request, @Param('org') org: string,
    @Param('project') project: string, @Body() input: unknown) {
    const organizationId = await this.authorize(request, org, [Role.OWNER, Role.ADMIN, Role.DEVELOPER]);
    const projectId = read(uuid, project);
    const definition = read(planSchema, input);
    return this.database.$transaction(async (transaction) => {
      const writable = await transaction.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Project"
        WHERE "organizationId" = ${organizationId}::uuid AND id = ${projectId}::uuid
        AND "archivedAt" IS NULL FOR UPDATE
      `;
      if (!writable.length) throw new NotFoundException('Active project not found');
      return transaction.testCase.create({
        data: { organizationId, projectId, name: definition.name, versions: { create: { definition } } },
        include: { versions: true },
      });
    });
  }
}
