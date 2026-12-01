import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL não definida');

/** Uma conexão por processo. Em dev o Next recarrega módulos; o globalThis evita vazar pools. */
const g = globalThis as unknown as { __aoe2_sql?: ReturnType<typeof postgres> };
// JIT desligado: nas consultas do site a compilação custava mais que a execução (detecção de partidas de liga:
// 2,3 s só de JIT em 13,4 s; medianas de treino 1,6 → 1,0 s; medido no banco online em 01/12/2026)
export const pgClient = g.__aoe2_sql ?? postgres(url, { max: 10, idle_timeout: 30, connect_timeout: 10, connection: { jit: 'off' } });
if (process.env.NODE_ENV !== 'production') g.__aoe2_sql = pgClient;

export const db = drizzle(pgClient, { schema });
export type Db = typeof db;
