import { randomBytes, randomUUID, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { makeDataset, qualityGate, buildGraph, evaluateEvent, answerQuestion } from './public/model.mjs';

const roles = ['Admin', 'Analyst', 'Viewer'];
const defaults = { pass: 90, flag: 75, quarantine: 40 };
const day = 86400000;
const secret = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
const date = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = value => typeof value === 'string' ? value.trim() : '';
const emailOf = value => clean(value).toLowerCase();
const validEmail = value => /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) && value.length <= 160;
const passwordOk = value => typeof value === 'string' && value.length >= 12 && value.length <= 128;
const reservedEmails = new Set(['admin-a@example.test', 'admin-b@example.test']);
function passwordHash(password, salt = secret()) {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
function checkPassword(password, hash) {
  const salt = hash.split(':')[0];
  return timingSafeEqual(Buffer.from(hash), Buffer.from(passwordHash(password, salt)));
}
function organization(id, name, rows = []) {
  return { id, name, rows: rows.map(record => ({ key: randomUUID(), record: { ...record, classification: 'Simulated' } })), thresholds: { ...defaults },
    decisions: {}, audit: [], scenarios: [] };
}
function initial(env) {
  const rows = makeDataset();
  const orgs = [organization('demo-a', 'Aster Mobility Test', rows),
    organization('demo-b', 'Birch Mobility Test', rows.map(row => row.id === 'HUB' ? { ...row, name: 'Birch Mobility' } : row))];
  const users = [];
  for (const [index, password] of [env.HOPN_DEMO_A_PASSWORD, env.HOPN_DEMO_B_PASSWORD].entries()) {
    if (!password) continue;
    if (!passwordOk(password)) throw new Error('Demo passwords require 12 to 128 characters');
    const orgId = orgs[index].id;
    users.push({ id: randomUUID(), email: `admin-${index ? 'b' : 'a'}@example.test`, password: passwordHash(password), memberships: { [orgId]: 'Admin' } });
  }
  return { orgs, users, sessions: [], invites: [], attempts: [] };
}
function assess(org, asOf = date()) {
  const rows = org.rows.map(entry => entry.record);
  return qualityGate(rows, asOf, (result, index) => {
    const decision = org.decisions[org.rows[index].key];
    if (decision?.state === 'rejected') return 'Reject';
    const { score, route } = result;
    if (route === 'Reject') return route;
    if (route === 'Quarantine') return score < org.thresholds.quarantine ? 'Reject' : route;
    if (decision?.state === 'approved') return score >= org.thresholds.pass && route === 'Pass' ? 'Pass' : 'Pass with flag';
    if (score >= org.thresholds.pass && route === 'Pass') return 'Pass';
    if (score >= org.thresholds.flag) return 'Pass with flag';
    return score >= org.thresholds.quarantine ? 'Quarantine' : 'Reject';
  }).map((row, index) => ({ ...row, key: org.rows[index].key, decision: org.decisions[org.rows[index].key] ?? null }));
}
function audit(org, user, action, target, detail = {}) {
  org.audit.unshift({ at: date(), actor: user.email, action, target, detail });
  org.audit.length = Math.min(org.audit.length, 500);
}
function recordFrom(input) {
  if (!input || Array.isArray(input) || typeof input !== 'object') fail(400, 'A record object is required');
  const fields = ['id','kind','name','region','org','material','facility','quantity','lot','from','to','shipment','output','customer','expiresAt','shippedAt','observedAt','source'];
  const record = {};
  for (const key of fields) {
    if (!Object.hasOwn(input, key)) continue;
    if (typeof input[key] === 'string' && input[key].length <= 200) record[key] = input[key].trim();
    else if (typeof input[key] === 'number' && Number.isFinite(input[key])) record[key] = input[key];
    else fail(400, 'Record fields must be short text or numbers');
  }
  return { ...record, classification: 'Simulated' };
}
const cookie = (token, secure, age = 43200) => `hopn_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;
function sessionToken(req) {
  return /(?:^|;\s*)hopn_session=([\w-]{43})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
}
function bodyOf(req) {
  if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) fail(415,'Expected application/json');
  if (req.body != null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    if (Buffer.byteLength(JSON.stringify(req.body)) > 200000) fail(413,'Request exceeds 200 KB');
    return req.body;
  }
  return (async () => {
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 200000) fail(413, 'Request exceeds 200 KB');
      chunks.push(chunk);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString()); }
    catch { fail(400, 'Invalid JSON'); }
  })();
}
function json(res, status, value, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(value));
}

export function createApi(store, env = process.env) {
  let seed;
  const get = async () => {
    const raw = await store.read();
    if (raw !== null) return { raw, state: JSON.parse(raw) };
    seed ??= JSON.stringify(initial(env));
    if (await store.swap(null, seed)) return { raw: seed, state: JSON.parse(seed) };
    const saved = await store.read();
    return { raw: saved, state: JSON.parse(saved) };
  };
  async function mutate(fn) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const { raw, state } = await get();
      const result = await fn(state);
      if (await store.swap(raw, JSON.stringify(state))) return result;
    }
    fail(503, 'Concurrent update. Please retry.');
  }
  function userFor(state, req) {
    const token = sessionToken(req);
    if (!token) fail(401, 'Sign in to continue');
    const session = state.sessions.find(item => item.hash === digest(token) && item.expires > Date.now());
    const user = session && state.users.find(item => item.id === session.user);
    if (!user) fail(401, 'Session expired');
    return user;
  }
  const publicUser = (state, user) => ({ email: user.email, memberships: state.orgs.filter(org => user.memberships[org.id])
    .map(org => ({ id: org.id, name: org.name, role: user.memberships[org.id] })) });
  const secure = Boolean(env.VERCEL || env.HOPN_PUBLIC_URL?.startsWith('https:'));
  function loginSession(state, user) {
    const token = secret();
    state.sessions = state.sessions.filter(s => s.expires > Date.now());
    state.sessions.push({ hash: digest(token), user: user.id, expires: Date.now() + day / 2 });
    return { token, user: publicUser(state, user) };
  }
  async function inviteEmail(email, link) {
    if (!env.RESEND_API_KEY || !env.HOPN_MAIL_FROM || !env.HOPN_PUBLIC_URL || email.endsWith('.test')) return false;
    if (email !== emailOf(env.HOPN_TEST_MAILBOX)) return false;
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.HOPN_MAIL_FROM, to: [email], subject: 'HOPn test workspace invitation', text: 'Open your invitation: ' + link }),
        signal: AbortSignal.timeout(5000)
      });
      return response.ok;
    } catch { return false; }
  }
  return async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = url.pathname === '/api/service' && url.searchParams.has('hopnPath')
        ? '/api/' + url.searchParams.get('hopnPath') : url.pathname;
      const method = req.method;
      if (!['GET','POST','PATCH'].includes(method)) fail(405,'Method not allowed');
      if (method !== 'GET' && req.headers['sec-fetch-site'] === 'cross-site') fail(403,'Cross-site request denied');
      const input = method === 'GET' ? {} : await bodyOf(req);
      if (!input || Array.isArray(input) || typeof input !== 'object') fail(400,'Expected a JSON object');
      if (pathname === '/api/session' && method === 'GET') {
        const { state } = await get();
        return json(res, 200, publicUser(state, userFor(state, req)));
      }
      if (pathname === '/api/logout' && method === 'POST') {
        const token = sessionToken(req);
        if (token) await mutate(state => { state.sessions = state.sessions.filter(s => s.hash !== digest(token)); });
        return json(res, 200, {}, { 'Set-Cookie': cookie('', secure, 0) });
      }
      if (['/api/login','/api/signup','/api/accept'].includes(pathname) && method === 'POST') {
        const email = emailOf(input.email);
        if (!validEmail(email) || !passwordOk(input.password)) fail(400,'Enter a valid demo email and a 12–128 character password');
        const result = await mutate(state => {
          let user = state.users.find(item => item.email === email);
          if (pathname === '/api/login') {
            const now = Date.now();
            state.attempts = state.attempts.filter(item => item.at > now - 900000);
            if (state.attempts.filter(item => item.email === email).length >= 8) fail(429,'Too many attempts. Try again later.');
            const valid = checkPassword(input.password, user?.password ?? passwordHash('invalid account'));
            if (!user || !valid) {
              state.attempts.push({ email, at: now });
              state.attempts = state.attempts.slice(-3000);
              return null;
            }
            state.attempts = state.attempts.filter(item => item.email !== email);
          } else {
            let org, role;
            if (pathname === '/api/accept') {
              const token = clean(input.invite);
              const invite = state.invites.find(item => token.length === 43 && item.hash === digest(token) && item.email === email && item.expires > Date.now());
              if (!invite) fail(400,'Invitation is invalid or expired');
              if (user && !checkPassword(input.password,user.password)) fail(401,'Use your existing password');
              org = state.orgs.find(item => item.id === invite.org);
              role = invite.role;
              if (user?.memberships[org.id]) fail(409,'This user already belongs to the organisation');
              state.invites = state.invites.filter(item => item.hash !== invite.hash);
            } else {
              if (!email.endsWith('@example.test') || reservedEmails.has(email)) fail(400,'Use a new synthetic @example.test email');
              if (user) fail(409,'Account already exists');
              if (!clean(input.name) || clean(input.name).length > 100) fail(400,'Enter an organisation name');
              if (state.orgs.length >= 50) fail(429,'Demo workspace capacity reached');
              org = organization(randomUUID(), clean(input.name), makeDataset());
              state.orgs.push(org);
              role = 'Admin';
            }
            if (!user) {
              user = { id: randomUUID(), email, password: passwordHash(input.password), memberships: {} };
              state.users.push(user);
            }
            user.memberships[org.id] = role;
            audit(org, user, 'membership.join', user.id, { role });
          }
          return loginSession(state, user);
        });
        if (!result) fail(401,'Invalid email or password');
        return json(res, 200, result.user, { 'Set-Cookie': cookie(result.token, secure) });
      }
      const route = /^\/api\/org\/([a-z0-9-]+)\/(workspace|admin|import|records|query|scenario|settings|decision|members|invite)(?:\/([a-z0-9-]+))?$/.exec(pathname);
      if (!route) fail(404, 'Unknown endpoint');
      const [, id, action, recordKey] = route;
      const operation = state => {
        const user = userFor(state, req);
        const role = user.memberships[id];
        const org = role && state.orgs.find(item => item.id === id);
        if (!org) fail(404,'Organisation unavailable');
        const canEdit = role !== 'Viewer';
        const admin = role === 'Admin';
        if (method === 'GET' && action === 'workspace') return { audit: assess(org), scenarios: org.scenarios };
        if (method === 'GET' && action === 'admin' && canEdit) {
          const members = admin ? state.users.filter(item => item.memberships[id]).map(item =>
            ({ id: item.id, email: item.email, role: item.memberships[id] })) : [];
          return { name: org.name, thresholds: org.thresholds, members, audit: admin ? org.audit : [] };
        }
        if (method === 'POST' && action === 'query') {
          if (!clean(input.question) || clean(input.question).length > 300) fail(400, 'Enter a short region question');
          return answerQuestion(buildGraph(assess(org)), input.question);
        }
        if (!canEdit) fail(403, 'Viewer access is read-only');
        if (method === 'POST' && action === 'scenario') {
          const graph = buildGraph(assess(org));
          if (!graph.tiers.has(input.org) || !['verified','rumor'].includes(input.signal)) fail(400,'Invalid simulation input');
          const verified = input.signal === 'verified';
          const result = evaluateEvent(graph, { id: randomUUID(), type: 'sanctions-flag', org: input.org, timestamp: date(),
            source: verified ? 'Simulated sanctions register' : 'Unverified report', trust: verified ? 95 : 35,
            classification: 'Simulated', automaticAction: false });
          org.scenarios.unshift(result);
          org.scenarios.length = Math.min(org.scenarios.length, 40);
          audit(org,user,'scenario.run',result.event.id,{ classification: 'Simulated' });
          return result;
        }
        if (action === 'import' && method === 'POST') {
          if (!Array.isArray(input.records) || !input.records.length || input.records.length > 200 || org.rows.length + input.records.length > 2000) fail(400,'Import 1–200 records, up to 2,000 per organisation');
          const added = input.records.map(record => ({ key: randomUUID(), record: recordFrom(record) }));
          org.rows.push(...added);
          audit(org, user, 'records.import', 'batch', { count: added.length });
          return { count: added.length };
        }
        if (action === 'records' && method === 'PATCH') {
          const entry = org.rows.find(item => item.key === recordKey);
          if (!entry) fail(404,'Record unavailable');
          const before = entry.record;
          entry.record = recordFrom(input.record);
          delete org.decisions[recordKey];
          audit(org, user, 'record.edit', recordKey, { before, after: entry.record });
          return {};
        }
        if (action === 'decision' && method === 'POST') {
          const item = assess(org).find(row => row.key === recordKey);
          const note = clean(input.note);
          if (!item || item.route !== 'Quarantine') fail(409,'Record is not currently quarantined');
          if (!note || note.length > 400 || !['proposed','approved','rejected'].includes(input.state)) fail(400,'A decision and short reason are required');
          if (!admin && input.state !== 'proposed') fail(403,'Only admins can make final decisions');
          if (input.state === 'approved' && qualityGate(org.rows.map(row => row.record),date()).find((_, index) => org.rows[index].key === recordKey).route === 'Quarantine') {
            fail(409,'Repair the underlying integrity issue before approval');
          }
          org.decisions[recordKey] = { state: input.state, note, at: date(), actor: user.email };
          audit(org, user, 'quarantine.' + input.state, recordKey, { note });
          return {};
        }
        if (!admin) fail(403,'Admin access required');
        if (action === 'settings' && method === 'PATCH') {
          const { pass, flag, quarantine } = input;
          if (![pass,flag,quarantine].every(Number.isInteger) || !(100 >= pass && pass > flag && flag > quarantine && quarantine >= 0)) fail(400,'Use descending integer thresholds between 0 and 100');
          const name = clean(input.name);
          if (!name || name.length > 100) fail(400,'Enter an organisation name');
          const before = { name: org.name, thresholds: org.thresholds };
          org.name = name;
          org.thresholds = { pass, flag, quarantine };
          audit(org,user,'organisation.settings',id,{ before, after: { name, thresholds: org.thresholds } });
          return {};
        }
        if (action === 'members' && method === 'PATCH') {
          const member = state.users.find(item => item.id === recordKey && item.memberships[id]);
          if (!member) fail(404,'Member unavailable');
          if (![...roles,'Remove'].includes(input.role)) fail(400,'Invalid role');
          const before = member.memberships[id];
          if (before === 'Admin' && input.role !== 'Admin' && !state.users.some(item => item.id !== member.id && item.memberships[id] === 'Admin')) fail(409,'Keep at least one Admin');
          if (input.role === 'Remove') delete member.memberships[id];
          else member.memberships[id] = input.role;
          audit(org,user,'membership.change',member.id,{ before, after: input.role });
          return {};
        }
        if (action === 'invite' && method === 'POST') {
          const email = emailOf(input.email);
          if (!validEmail(email) || reservedEmails.has(email) || !roles.includes(input.role) ||
              (!email.endsWith('@example.test') && email !== emailOf(env.HOPN_TEST_MAILBOX))) fail(400,'Use a synthetic @example.test email or the configured test mailbox');
          if (state.users.some(item => item.email === email && item.memberships[id])) fail(409,'Already a member');
          const token = secret();
          state.invites = state.invites.filter(item => item.expires > Date.now() && !(item.org === id && item.email === email));
          state.invites.push({ hash: digest(token), email, role: input.role, org: id, expires: Date.now()+day });
          audit(org,user,'invitation.create',email,{ role: input.role });
          return { email, token };
        }
        fail(404,'Unknown endpoint');
      };
      const result = method === 'GET' || action === 'query' && method === 'POST'
        ? operation((await get()).state) : await mutate(operation);
      if (action === 'invite' && result.token) {
        const origin = env.HOPN_PUBLIC_URL || '';
        const link = origin + '/workspace.html#invite=' + result.token;
        const delivered = await inviteEmail(result.email,link);
        return json(res,201,{ delivered, ...(delivered ? {} : { link }) });
      }
      return json(res, 200, result);
    } catch (error) {
      return json(res, error.status ?? 503, { error: error.status ? error.message : 'Service unavailable. Please try again.' });
    }
  };
}
