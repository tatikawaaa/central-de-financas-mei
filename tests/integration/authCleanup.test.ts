import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { flushBackgroundTasks } from "@/lib/background";
import {
  CLEANUP_GRACE_MS,
  CLEANUP_MIN_INTERVAL_MS,
  purgeExpiredAuthData,
  resetAuthCleanupThrottle,
  scheduleAuthCleanup,
} from "@/lib/auth/cleanup";

// Seguranca, fase 2: sessoes e tokens de reset vencidos nao ficam para sempre
// no banco.
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
let userId: string;

async function user() {
  if (!userId) {
    userId = (
      await prisma.user.create({
        data: { name: "Cleanup", email: `cleanup-${Date.now()}@example.com`, passwordHash: await hashPassword("SenhaValida123") },
      })
    ).id;
  }
  return userId;
}

afterAll(async () => {
  if (!userId) return;
  await prisma.session.deleteMany({ where: { userId } });
  await prisma.passwordResetToken.deleteMany({ where: { userId } });
  await prisma.user.delete({ where: { id: userId } }).catch(() => {});
});

describe("limpeza de sessoes e tokens vencidos", () => {
  it("apaga o que venceu ha mais que a carencia e mantem o resto", async () => {
    const uid = await user();
    const now = new Date();
    const past = (ms: number) => new Date(now.getTime() - ms);
    const future = (ms: number) => new Date(now.getTime() + ms);

    const mk = (id: string, expiresAt: Date, lastActivityAt: Date) =>
      prisma.session.create({ data: { id, userId: uid, expiresAt, lastActivityAt } });
    await mk("s-ativa", future(DAY), now);
    await mk("s-venceu-recente", past(2 * MIN), now); // dentro da carencia: ainda mostra o motivo
    await mk("s-teto-velho", past(CLEANUP_GRACE_MS + MIN), now);
    await mk("s-inativa-velha", future(DAY), past(CLEANUP_GRACE_MS + 61 * MIN + MIN));

    const tok = (hash: string, expiresAt: Date, usedAt: Date | null) =>
      prisma.passwordResetToken.create({ data: { userId: uid, tokenHash: hash, expiresAt, usedAt } });
    await tok("t-valido", future(30 * MIN), null);
    await tok("t-venceu-recente", past(5 * MIN), null);
    await tok("t-venceu-velho", past(CLEANUP_GRACE_MS + MIN), null);
    await tok("t-usado-velho", future(30 * MIN), past(CLEANUP_GRACE_MS + MIN));

    const removed = await purgeExpiredAuthData(now);
    // A limpeza e global (pode apagar restos de outros testes), entao so o minimo aqui.
    expect(removed.sessions).toBeGreaterThanOrEqual(2);
    expect(removed.resetTokens).toBeGreaterThanOrEqual(2);

    const sessions = (await prisma.session.findMany({ where: { userId: uid } })).map((s) => s.id).sort();
    expect(sessions).toEqual(["s-ativa", "s-venceu-recente"]);
    const tokens = (await prisma.passwordResetToken.findMany({ where: { userId: uid } })).map((t) => t.tokenHash).sort();
    expect(tokens).toEqual(["t-valido", "t-venceu-recente"]);
  });

  it("scheduleAuthCleanup roda no maximo uma vez por intervalo", async () => {
    resetAuthCleanupThrottle();
    const t0 = 1_000_000_000_000;
    expect(scheduleAuthCleanup(t0)).toBe(true);
    expect(scheduleAuthCleanup(t0 + CLEANUP_MIN_INTERVAL_MS - 1)).toBe(false);
    expect(scheduleAuthCleanup(t0 + CLEANUP_MIN_INTERVAL_MS)).toBe(true);
    await flushBackgroundTasks();
    resetAuthCleanupThrottle();
  });
});
