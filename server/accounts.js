import pg from 'pg';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const tutorialSchema = `CREATE TABLE IF NOT EXISTS tutorial_seen (
  email TEXT PRIMARY KEY REFERENCES accounts(email) ON DELETE CASCADE
)`;
const markSeen = 'INSERT INTO tutorial_seen(email) VALUES ($1) ON CONFLICT(email) DO NOTHING';
const checkSeen = 'SELECT 1 FROM tutorial_seen WHERE email = $1';

const schema = `CREATE TABLE IF NOT EXISTS campaign_progress (
  email TEXT PRIMARY KEY REFERENCES accounts(email) ON DELETE CASCADE,
  completed INTEGER NOT NULL DEFAULT 0 CHECK(completed BETWEEN 0 AND 18)
)`;

// Uma vitória repetida não pode somar pontos nem sobrescrever progresso maior.
const advance = `INSERT INTO campaign_progress(email, completed) VALUES ($1, $2)
  ON CONFLICT(email) DO UPDATE SET completed = excluded.completed
  WHERE campaign_progress.completed < excluded.completed`;

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const failure = { error: 'E-mail ou senha inválidos. Contas locais exigem um novo cadastro.' };

export function openAccounts(path) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS accounts (
    email TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT NOT NULL,
    salt BLOB NOT NULL, digest BLOB NOT NULL
  )`);
  db.exec(schema);
  db.exec(tutorialSchema);
  const seen = db.prepare(checkSeen.replace('$1', '?'));
  const mark = db.prepare(markSeen.replace('$1', '?'));
  const find = db.prepare('SELECT * FROM accounts WHERE email = ?');
  const insert = db.prepare('INSERT OR IGNORE INTO accounts VALUES (?, ?, ?, ?, ?)');
  const auth = createAuthenticator(
    email => find.get(email),
    (...args) => insert.run(...args).changes
  );
  const read = db.prepare('SELECT completed FROM campaign_progress WHERE email = ?');
  const save = db.prepare(advance.replace('$1', '?').replace('$2', '?'));
  auth.seen = email => !!seen.get(email);
  auth.markSeen = email => mark.run(email);
  auth.progress = email => read.get(email)?.completed ?? 0;
  auth.advance = (email, completed) => save.run(email, completed);
  return auth;
}

export async function postgresAccounts(connectionString) {
  const pool = new pg.Pool({ connectionString, max: 4, connectionTimeoutMillis: 5000 });
  pool.on('error', () => console.error('Conexão ociosa do banco interrompida.'));
  await pool.query(`CREATE TABLE IF NOT EXISTS accounts (
    email TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT NOT NULL,
    salt BYTEA NOT NULL, digest BYTEA NOT NULL
  )`);
  await pool.query(schema);
  await pool.query(tutorialSchema);
  const auth = createAuthenticator(
    async email => (await pool.query('SELECT * FROM accounts WHERE email = $1', [email])).rows[0],
    async (...args) => (await pool.query(
      'INSERT INTO accounts (email, name, avatar, salt, digest) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (email) DO NOTHING',
      args
    )).rowCount
  );
  auth.seen = async email => (await pool.query(checkSeen, [email])).rowCount > 0;
  auth.markSeen = email => pool.query(markSeen, [email]);
  auth.progress = async email => (await pool.query(
    'SELECT completed FROM campaign_progress WHERE email = $1', [email]
  )).rows[0]?.completed ?? 0;
  auth.advance = (email, completed) => pool.query(advance, [email, completed]);
  return auth;
}

function createAuthenticator(findAccount, insertAccount) {
  const attempts = new Map();
  let running = 0;
  const cleanup = setInterval(() => {
    for (const [key, value] of attempts) if (value.until <= Date.now()) attempts.delete(key);
  }, 60000);
  cleanup.unref();

  return async function authenticate(input, address) {
    if (!input || !['login', 'register'].includes(input.mode)) return failure;
    const register = input.mode === 'register';
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const { password, avatar = 'mage' } = input;
    if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return failure;
    if (typeof password !== 'string' || password.length < 12 || password.length > 128)
      return { error: 'Use uma senha de 12 a 128 caracteres.' };
    if (register && (!name || name.length > 32 || !['mage','archer','barbarian','warrior'].includes(avatar)))
      return { error: 'Confira o nome (até 32 caracteres) e o avatar.' };

    const now = Date.now();
    const keys = ['email:' + email, 'ip:' + address];
    for (const key of keys) {
      const entry = attempts.get(key);
      if (entry?.until > now && entry.count >= (key === keys[0] ? 8 : 60))
        return { error: 'Muitas tentativas. Aguarde um minuto.' };
    }
    if (running >= 4) return { error: 'Servidor ocupado. Tente novamente.' };
    for (const key of keys) {
      const entry = attempts.get(key);
      if (entry?.until > now) entry.count++;
      else attempts.set(key, { count: 1, until: now + 60000 });
    }
    running++;
    try {
      const account = await findAccount(email);
      const salt = register || !account ? randomBytes(16) : account.salt;
      const digest = await derive(password, salt, 64, options);
      if (register) {
        if (!await insertAccount(email, name, avatar, salt, digest))
          return { error: 'Não foi possível cadastrar este e-mail.' };
        return { user: { email, name, avatar } };
      }
      if (!account || !timingSafeEqual(digest, account.digest)) return failure;
      return { user: { email, name: account.name, avatar: account.avatar } };
    } finally {
      running--;
    }
  };
}
