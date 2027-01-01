import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';
import type { PlanningProvider } from '../../packages/ai-engine/index.js';
import type { FailureProvider } from '../../packages/ai-engine/failure.js';
import { configuredFailureProvider, configuredPlanner, PlanDrafts } from './planning.js';
import { ApiController, configureApi } from './routes.js';

@Module({ controllers: [ApiController], providers: [PrismaClient] })
class ApiModule {}

export async function createApi(
  origin: string | undefined, mode?: string,
  planner: PlanningProvider | undefined = configuredPlanner(),
  failure: FailureProvider | undefined = configuredFailureProvider(),
) {
  const config = configureApi(origin, mode);
  const app = await NestFactory.create({
    module: ApiModule,
    providers: [{ provide: PlanDrafts, useValue: new PlanDrafts(planner, failure) }],
  }, { rawBody: true, logger: mode === 'test' ? false : undefined });
  const database = app.get(PrismaClient);
  await database.$connect();
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  return { app, database, config };
}
