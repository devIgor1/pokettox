// Creates an extra staff account (panel under /equipe) straight in the database, for local testing.
// The site itself only ever creates one administrator, through the invite of /equipe/configurar.
//
//   node --env-file=.env.local scripts/create-staff.mjs teste@example.test
//
// The password is typed here, in the terminal, and never shown. Meant for the "dev" branch only:
// the script shows which database it is about to change and waits for a confirmation.
import { neon } from '@neondatabase/serverless';
import { hashPassword, randomToken, tokenHash } from '../lib/password.ts';

const fail = message => { console.error(message); process.exit(1); };
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) fail('DATABASE_URL ausente. Rode com --env-file=.env.local.');
if (!process.stdin.isTTY) fail('Rode este script direto no terminal: a senha é digitada nele.');
const email = (process.argv[2] || '').trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fail('Informe o e-mail da nova conta: node --env-file=.env.local scripts/create-staff.mjs teste@example.test');

/** Reads one line from the terminal; with `hidden`, nothing typed is echoed. */
function ask(question, hidden = false) {
  return new Promise(resolve => {
    process.stdout.write(question);
    let typed = '';
    const done = () => { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', onData); process.stdout.write('\n'); resolve(typed); };
    const onData = chunk => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\r' || char === '\n') return done();
        if (char === '\u0003') { process.stdout.write('\n'); process.exit(130); } // Ctrl+C
        if (char === '\u007f' || char === '\b') { if (typed && !hidden) process.stdout.write('\b \b'); typed = typed.slice(0, -1); continue; }
        typed += char;
        if (!hidden) process.stdout.write(char);
      }
    };
    process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.on('data', onData);
  });
}

const sql = neon(databaseUrl);
const [{ count }] = await sql`SELECT COUNT(*)::int AS count FROM admin_accounts WHERE email=${email}`;
if (count) fail(`Já existe uma conta da equipe com o e-mail ${email}.`);

console.log(`Banco: ${new URL(databaseUrl).host}`);
if ((await ask(`Criar a conta ${email} neste banco? (s/N) `)).trim().toLowerCase() !== 's') fail('Nada foi criado.');
const password = await ask('Senha (15 a 128 caracteres, não aparece ao digitar): ', true);
if (password.length < 15 || password.length > 128) fail('A senha precisa ter de 15 a 128 caracteres. Nada foi criado.');
if (await ask('Repita a senha: ', true) !== password) fail('As senhas não são iguais. Nada foi criado.');

const id = `staff-${crypto.randomUUID()}`, recoveryCode = randomToken();
await sql`INSERT INTO admin_accounts (id,email,password_hash,recovery_hash,active,version,created_at)
  VALUES (${id},${email},${await hashPassword(password)},${tokenHash(recoveryCode)},1,1,${Date.now()})`;
console.log(`Conta criada. Entre em http://localhost:3000/equipe/entrar com ${email}.`);
console.log(`Código de recuperação (guarde; serve para trocar a senha em /equipe/recuperar): ${recoveryCode}`);
