import { createHash, randomBytes } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';

export const inviteEmail = z.string().trim().email().max(254).transform((value) => value.toLowerCase());
export const inviteCode = z.string().trim().regex(/^[0-9a-f]{64}$/i).transform((value) => value.toLowerCase());

function digest(code: string) {
  return createHash('sha256').update(code).digest('hex');
}

export async function issueInvite(database: PrismaClient, rawEmail: string, rawHours: string) {
  const email = inviteEmail.parse(rawEmail);
  const hours = z.coerce.number().int().min(1).max(168).parse(rawHours);
  const code = randomBytes(32).toString('hex');
  const invite = await database.alphaInvite.create({
    data: { email, digest: digest(code), expiresAt: new Date(Date.now() + hours * 3600000) },
    select: { id: true, email: true, expiresAt: true },
  });
  return { ...invite, code };
}

export async function revokeInvite(database: PrismaClient, rawId: string) {
  const id = z.string().uuid().parse(rawId);
  const now = new Date();
  return database.alphaInvite.updateMany({
    where: { id, consumedAt: null, revokedAt: null, expiresAt: { gt: now } },
    data: { revokedAt: now },
  });
}

export async function consumeInvite(transaction: Prisma.TransactionClient, email: string, code: string) {
  const now = new Date();
  const changed = await transaction.alphaInvite.updateMany({
    where: { email, digest: digest(code), consumedAt: null, revokedAt: null, expiresAt: { gt: now } },
    data: { consumedAt: now },
  });
  return changed.count === 1;
}
