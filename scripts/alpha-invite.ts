import { PrismaClient } from '@prisma/client';
import { issueInvite, revokeInvite } from '../packages/database/alpha-invites.js';

const database = new PrismaClient();
try {
  const [action, value, hours, ...rest] = process.argv.slice(2);
  if (action === 'create' && value && rest.length === 0) {
    const invite = await issueInvite(database, value, hours ?? '48');
    console.log(JSON.stringify(invite, null, 2));
  } else if (action === 'revoke' && value && hours === undefined) {
    const result = await revokeInvite(database, value);
    if (result.count === 0) throw new Error('No active invite with that ID');
    console.log('Convite revogado.');
  } else {
    throw new Error('Uso: npm run alpha:invite -- create <email> [horas] | revoke <id>');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'A operação falhou.');
  process.exitCode = 1;
} finally {
  await database.$disconnect();
}
