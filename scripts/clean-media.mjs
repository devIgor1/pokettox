// Lists (and, with --delete, removes) stored photos and videos that nothing uses anymore.
// A file is kept when an auction, a card, a message (or template) or a command still waiting in the
// bot queue points to it, or when it is newer than --days (default 30), so uploads in progress are safe.
//
//   node --env-file=.env.local scripts/clean-media.mjs              (only shows what would be removed)
//   node --env-file=.env.local scripts/clean-media.mjs --days 60
//   node --env-file=.env.local scripts/clean-media.mjs --delete     (removes; cannot be undone)
//
// Needs DATABASE_URL and BLOB_READ_WRITE_TOKEN of the same environment (never mix dev and production).
import { neon } from '@neondatabase/serverless';
import { del, list } from '@vercel/blob';

const token = process.env.BLOB_READ_WRITE_TOKEN, databaseUrl = process.env.DATABASE_URL;
if (!token || !databaseUrl) throw new Error('DATABASE_URL and BLOB_READ_WRITE_TOKEN are required (use --env-file).');
const args = process.argv.slice(2), remove = args.includes('--delete');
const days = Number(args[args.indexOf('--days') + 1]) > 0 && args.includes('--days') ? Number(args[args.indexOf('--days') + 1]) : 30;
const FOLDERS = ['cartas/', 'leiloes/', 'mensagens/', 'banners/'];
const sql = neon(databaseUrl);

// Every address still in use, from all the places that keep one.
const used = new Set();
const keep = value => { if (typeof value === 'string' && value.startsWith('https://')) used.add(value); };
for (const row of await sql`SELECT spoilers FROM auctions`) JSON.parse(row.spoilers).forEach(keep);
for (const row of await sql`SELECT front_url, back_url, media_url FROM auction_cards`) Object.values(row).forEach(keep);
for (const row of await sql`SELECT images FROM messages`) JSON.parse(row.images).forEach(keep);
for (const row of await sql`SELECT image_url, mobile_image_url FROM banners`) Object.values(row).forEach(keep);
for (const row of await sql`SELECT payload FROM bot_outbox WHERE kind='image' AND status IN ('pending','sending')`) keep(JSON.parse(row.payload).url);

const cutoff = Date.now() - days * 24 * 60 * 60_000, orphans = [];
let total = 0, bytes = 0;
for (const prefix of FOLDERS) {
  let cursor;
  do {
    const page = await list({ token, prefix, cursor, limit: 1000 });
    for (const blob of page.blobs) {
      total++;
      if (!used.has(blob.url) && new Date(blob.uploadedAt).getTime() < cutoff) { orphans.push(blob.url); bytes += blob.size; }
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}

const megabytes = (bytes / 1024 / 1024).toFixed(1);
console.log(`${total} arquivos no armazenamento, ${used.size} endereços em uso no banco.`);
console.log(`${orphans.length} arquivos sem uso há mais de ${days} dias (${megabytes} MB).`);
if (!orphans.length) process.exit(0);
if (!remove) {
  for (const url of orphans.slice(0, 20)) console.log(`  ${url}`);
  if (orphans.length > 20) console.log(`  … e mais ${orphans.length - 20}.`);
  console.log('Nada foi removido. Para remover, rode de novo com --delete (não dá para desfazer).');
  process.exit(0);
}
for (let i = 0; i < orphans.length; i += 100) await del(orphans.slice(i, i + 100), { token });
console.log(`${orphans.length} arquivos removidos.`);
