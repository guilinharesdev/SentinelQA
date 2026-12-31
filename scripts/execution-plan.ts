import { Prisma, PrismaClient } from '@prisma/client';
import { assignExecutionPlan, initializeExecutionPlans, saveExecutionPlan } from '../packages/database/execution-plans.js';

const database = new PrismaClient();
const usage = [
  'npm run alpha:plan -- upsert <slug> <nome> <limite-mensal> <limite-pendente> [limite-projetos]',
  'npm run alpha:plan -- initialize-catalog <limite-pendente>',
  'npm run alpha:plan -- assign <id-organização> <slug>',
  'npm run alpha:plan -- clear <id-organização>',
];
try {
  const [action, ...args] = process.argv.slice(2);
  if (action === 'upsert' && [4, 5].includes(args.length)) {
    const [slug, name, monthlyLimit, pendingLimit, projects] = args;
    const projectLimit = projects === 'none' ? null : projects;
    console.log(await saveExecutionPlan(database, { slug, name, monthlyLimit, pendingLimit, projectLimit }));
  } else if (action === 'initialize-catalog' && args.length === 1) {
    console.log(await initializeExecutionPlans(database, args[0]));
  } else if (action === 'assign' && args.length === 2) {
    console.log(await assignExecutionPlan(database, args[0], args[1]));
  } else if (action === 'clear' && args.length === 1) {
    console.log(await assignExecutionPlan(database, args[0], null));
  } else {
    throw new Error(usage.join('\n'));
  }
} catch (error) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2003', 'P2025'].includes(error.code)) {
    console.error('Plano ou organização não encontrado.');
  } else {
    console.error(error instanceof Error ? error.message : 'A operação falhou.');
  }
  process.exitCode = 1;
} finally {
  await database.$disconnect();
}
