/**
 * Durable Object QuotaCounter (almacenamiento SQLite). Hay una instancia por día en hora del
 * Pacífico (nombre "YYYY-MM-DD"), así los contadores se reinician solos al cambiar el día.
 * @module worker/quota
 */
import { DurableObject } from "cloudflare:workers";

/** Dos días después de crearse, la instancia borra sus datos. */
const RETENTION_MS = 2 * 86_400_000;

/**
 * Lógica pura de cuota sobre la API SQL de Durable Objects (también la usan los tests).
 * Verifica e incrementa cliente, IP y global en una sola transacción síncrona.
 * @param {{ exec: Function }} sql ctx.storage.sql
 * @param {(fn: () => any) => any} transactionSync ctx.storage.transactionSync
 * @param {{ clientKey: string, ipKey: string, limits: { user: number, ip: number, global: number } }} input
 * @returns {{ ok: true } | { ok: false, code: "quota_user"|"quota_global" }}
 */
export function consumeQuota(sql, transactionSync, { clientKey, ipKey, limits }) {
  return transactionSync(() => {
    const read = key => sql.exec("SELECT count FROM counters WHERE key = ?", key).toArray()[0]?.count ?? 0;
    const keys = { global: "g", client: `c:${clientKey}`, ip: `i:${ipKey}` };
    if (read(keys.global) >= limits.global) return { ok: false, code: "quota_global" };
    if (read(keys.client) >= limits.user || read(keys.ip) >= limits.ip) return { ok: false, code: "quota_user" };
    for (const key of Object.values(keys)) {
      sql.exec(
        "INSERT INTO counters (key, count) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET count = count + 1",
        key,
      );
    }
    return { ok: true };
  });
}

/** Crea la tabla si no existe. */
export function ensureSchema(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS counters (key TEXT PRIMARY KEY, count INTEGER NOT NULL)");
}

export class QuotaCounter extends DurableObject {
  /**
   * @param {DurableObjectState} ctx
   * @param {object} env
   */
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ensureSchema(this.sql);
  }

  /**
   * RPC: consume una unidad de cuota si quedan las tres.
   * @param {{ clientKey: string, ipKey: string, limits: { user: number, ip: number, global: number } }} input
   */
  async consume(input) {
    const result = consumeQuota(this.sql, fn => this.ctx.storage.transactionSync(fn), input);
    if (result.ok && (await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + RETENTION_MS);
    }
    return result;
  }

  /** Limpieza del día vencido. */
  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
