// Baileys auth state stored in Postgres (table bot_auth) instead of files, so the worker can
// restart or be redeployed on any host without pairing the WhatsApp number again.
//
// The whole session is kept in memory and only written back (flush) from time to time: WhatsApp
// updates encryption keys on almost every group message, and touching the database for each one
// would keep Neon awake 24/7. The credentials themselves are written immediately (they change
// rarely, and losing a pairing would require reading the QR code again).
import { BufferJSON, initAuthCreds, proto, type AuthenticationCreds, type SignalDataSet, type SignalDataTypeMap, type SignalKeyStore } from "baileys";
import { database, type Client } from "../lib/pg";

function db(): Client {
  const client = database();
  if (!client) throw new Error("DATABASE_URL is not configured");
  return client;
}
const encode = (value: unknown) => JSON.stringify(value, BufferJSON.replacer);
const decode = (value: string) => JSON.parse(value, BufferJSON.reviver);
const upsert = (key: string, encoded: string) =>
  db().prepare("INSERT INTO bot_auth (key,value) VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").bind(key, encoded);

export type PostgresAuthState = Awaited<ReturnType<typeof loadPostgresAuthState>>;

export async function loadPostgresAuthState() {
  const { results } = await db().prepare("SELECT key,value FROM bot_auth").all<{ key: string; value: string }>();
  const store = new Map(results.map(r => [r.key, r.value])); // mirror of bot_auth (encoded values)
  const creds: AuthenticationCreds = store.has("creds") ? decode(store.get("creds")!) : initAuthCreds();
  const dirty = new Set<string>(); // keys changed in memory, not yet written
  let dirtySince = 0, flushing: Promise<void> | null = null;

  const keys: SignalKeyStore = {
    async get<T extends keyof SignalDataTypeMap>(type: T, ids: string[]) {
      const out: { [id: string]: SignalDataTypeMap[T] } = {};
      for (const id of ids) {
        const raw = store.get(`${type}:${id}`);
        if (raw === undefined) continue;
        let value = decode(raw);
        if (type === "app-state-sync-key" && value) value = proto.Message.AppStateSyncKeyData.fromObject(value);
        out[id] = value;
      }
      return out;
    },
    async set(data: SignalDataSet) {
      for (const type in data) {
        const entries = data[type as keyof SignalDataSet] || {};
        for (const id in entries) {
          const name = `${type}:${id}`, value = entries[id];
          if (value) store.set(name, encode(value)); else store.delete(name);
          dirty.add(name);
        }
      }
      if (dirty.size && !dirtySince) dirtySince = Date.now();
    },
  };

  async function writeDirty() {
    if (!dirty.size) return;
    const names = [...dirty], since = dirtySince;
    dirty.clear(); dirtySince = 0;
    try {
      const statements = names.map(name => {
        const value = store.get(name);
        return value === undefined ? db().prepare("DELETE FROM bot_auth WHERE key=?").bind(name) : upsert(name, value);
      });
      for (let i = 0; i < statements.length; i += 100) await db().batch(statements.slice(i, i + 100));
    } catch (error) {
      // Keep them for the next flush (values changed meanwhile are already in `store`).
      for (const name of names) dirty.add(name);
      dirtySince = dirtySince ? Math.min(dirtySince, since) : since;
      throw error;
    }
  }

  return {
    state: { creds, keys },
    saveCreds: async () => { const value = encode(creds); store.set("creds", value); await upsert("creds", value).run(); },
    /** Writes changed keys to the database. Safe to call often; concurrent calls share one write. */
    flush: async () => {
      while (flushing) await flushing;
      if (!dirty.size) return;
      flushing = writeDirty().finally(() => { flushing = null; });
      await flushing;
    },
    /** When the oldest unsaved change happened (0 = nothing pending). */
    pendingSince: () => dirtySince,
    /** Forgets the session (after a logout or ban); the next start shows a new QR code. */
    clear: async () => {
      store.clear(); dirty.clear(); dirtySince = 0;
      await db().prepare("DELETE FROM bot_auth").run();
    },
  };
}
