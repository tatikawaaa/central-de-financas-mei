import { prisma } from "@/lib/db";
import { runAfterResponse } from "@/lib/background";
import { INACTIVITY_TIMEOUT_MINUTES } from "@/lib/auth/sessionPolicy";

// Sessoes e tokens de reset vencidos so eram apagados quando alguem tentava
// usa-los; os que ninguem mais usa ficavam para sempre no banco (mais dado
// para vazar, tabela crescendo). Sem cron: a limpeza roda "preguicosamente"
// depois de um login, no maximo uma vez por hora por processo.
//
// GRACE: so apaga o que venceu ha mais de 1 dia. Assim a mensagem de "sessao
// expirada por inatividade/teto" ainda aparece para quem volta no dia seguinte
// (validateSessionToken precisa encontrar a linha para saber o motivo).
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
export const CLEANUP_GRACE_MS = DAY_MS;
export const CLEANUP_MIN_INTERVAL_MS = HOUR_MS;

export async function purgeExpiredAuthData(now: Date = new Date()): Promise<{ sessions: number; resetTokens: number }> {
  const cutoff = new Date(now.getTime() - CLEANUP_GRACE_MS);
  const inactivityCutoff = new Date(now.getTime() - INACTIVITY_TIMEOUT_MINUTES * MINUTE_MS - CLEANUP_GRACE_MS);

  const sessions = await prisma.session.deleteMany({
    where: { OR: [{ expiresAt: { lt: cutoff } }, { lastActivityAt: { lt: inactivityCutoff } }] },
  });
  const resetTokens = await prisma.passwordResetToken.deleteMany({
    where: { OR: [{ expiresAt: { lt: cutoff } }, { usedAt: { lt: cutoff } }] },
  });

  return { sessions: sessions.count, resetTokens: resetTokens.count };
}

let lastScheduledAt = 0;

// Agenda a limpeza para depois da resposta, respeitando o intervalo minimo.
// Devolve true se agendou (para teste).
export function scheduleAuthCleanup(nowMs: number = Date.now()): boolean {
  if (nowMs - lastScheduledAt < CLEANUP_MIN_INTERVAL_MS) return false;
  lastScheduledAt = nowMs;
  runAfterResponse(async () => {
    await purgeExpiredAuthData(new Date(nowMs));
  });
  return true;
}

// So para testes.
export function resetAuthCleanupThrottle(): void {
  lastScheduledAt = 0;
}
