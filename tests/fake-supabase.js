// A stand-in for Supabase, for tests/projects.html: the projects table and the figures bucket, kept in memory, with the rules
// of supabase/projects.sql that the page can run into. tests/projects-sql.html checks the real SQL.
const copy = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x)), uuid = () => crypto.randomUUID();
// Like jsonb: object keys come back in another order, and a NUL character is refused.
const jsonb = x => Array.isArray(x) ? x.map(jsonb) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(x[k])])) : x;

export function fakeServer() {
  const rows = [], files = new Map(), log = [], s = { rows, files, log, offline: false, dropReply: false, cap: 50, full: false, room: 50 * 1024 * 1024, missing: false, stuck: false, refuse: 0 };
  s.client = uid => {
    const down = () => s.offline && { data: null, error: { message: 'TypeError: Failed to fetch' } };
    const from = table => {
      const q = { op: 'select', where: [], cols: '*' }, mine = () => rows.filter(r => r.user_id === uid && q.where.every(([k, v]) => r[k] === v));
      const pick = r => copy(q.cols === '*' ? r : Object.fromEntries(q.cols.split(',').map(k => [k.trim(), r[k.trim()]])));
      const run = () => {
        if (down()) return down(); log.push(`${q.op} ${table}`); if (table !== 'projects') return { data: q.single ? null : [], error: null };
        if (s.missing) return { data: null, error: { code: 'PGRST205', message: 'no table' } };
        if (q.row?.doc && JSON.stringify(q.row.doc).includes('\\u0000')) return { data: null, error: { code: '22P05', message: 'unsupported Unicode escape sequence' } };
        let hit;
        if (q.op === 'insert') {
          if (rows.some(r => r.id === q.row.id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
          if (s.full) return { data: null, error: { code: 'P0001', message: 'account room: 25 MB is the limit for everything saved' } };
          if (rows.filter(r => r.user_id === uid).length >= s.cap) return { data: null, error: { code: 'P0001', message: 'project quota: 50 saved projects is the limit' } };
          const now = new Date().toISOString(), r = { studies: 0, outcomes: 0, figures: 0, files: [], ...copy(q.row), doc: jsonb(copy(q.row.doc)), user_id: uid, version: uuid(), created_at: now, updated_at: now }; r.id ??= uuid(); rows.push(r); hit = [r];
        } else {
          hit = mine();
          if (q.op === 'update') for (const r of hit) { const was = JSON.stringify([r.doc, r.files]); Object.assign(r, copy(q.row)); if (q.row.doc) r.doc = jsonb(r.doc); r.updated_at = new Date().toISOString(); if (JSON.stringify([r.doc, r.files]) !== was) r.version = uuid(); }
          if (q.op === 'delete') for (const r of hit) rows.splice(rows.indexOf(r), 1);
        }
        if (s.dropReply && q.op !== 'select') { s.dropReply = false; return { data: null, error: { message: 'TypeError: Failed to fetch' } }; }
        const data = q.op === 'select' || q.back ? hit.map(pick) : null;
        return q.single ? (data.length ? { data: data[0], error: null } : { data: null, error: q.single === 'maybe' ? null : { code: 'PGRST116', message: 'no rows' } }) : { data, error: null };
      };
      const api = { select(c = '*') { q.cols = c; q.back = true; return api; }, insert(r) { q.op = 'insert'; q.row = r; q.back = false; return api; }, update(r) { q.op = 'update'; q.row = r; q.back = false; return api; }, delete() { q.op = 'delete'; q.back = false; return api; },
        eq(k, v) { q.where.push([k, v]); return api; }, order() { return api; }, single() { q.single = 'one'; return api; }, maybeSingle() { q.single = 'maybe'; return api; }, then: (ok, no) => new Promise(r => setTimeout(r, 1)).then(run).then(ok, no) };
      return api;
    };
    const bucket = {
      // Like the real one: sorted by name, a page at a time, 100 unless asked otherwise.
      async list(folder, { limit = 100, offset = 0 } = {}) { if (down()) return down(); log.push(`list ${offset}`); return { data: [...files].filter(([k]) => folder === uid && k.startsWith(`${uid}/`)).map(([k, f]) => ({ name: k.split('/')[1], created_at: f.at, metadata: { size: f.blob.size } })).sort((a, b) => (a.name < b.name ? -1 : 1)).slice(offset, offset + limit), error: null }; },
      async upload(path, blob, { contentType } = {}) {
        if (down()) return down(); log.push(`upload ${path.split('/')[1]}`); if (files.has(path)) return { data: null, error: { statusCode: '409', message: 'The resource already exists' } };
        if (!/^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(contentType || blob.type)) return { data: null, error: { statusCode: '415', message: 'mime type not supported' } }; if (blob.size > 5242880) return { data: null, error: { statusCode: '413', message: 'The object exceeded the maximum allowed size' } };
        const used = [...files].filter(([k]) => k.startsWith(`${uid}/`)).reduce((n, [, f]) => n + f.blob.size, 0); if (used >= s.room || !path.startsWith(`${uid}/`)) return { data: null, error: { statusCode: '403', message: 'new row violates row-level security policy' } };
        files.set(path, { blob, at: new Date().toISOString() }); return { data: { path }, error: null };
      },
      async download(path) { if (down()) return down(); log.push(`download ${path.split('/')[1]}`); const f = path.startsWith(`${uid}/`) && files.get(path); return f ? { data: f.blob, error: null } : { data: null, error: { statusCode: '404', message: 'Object not found' } }; },
      // refuse: the call with this number fails. stuck: it answers, but nothing goes, as when a rule hides the files.
      async remove(paths) { if (down()) return down(); log.push(`remove ${paths.length}`); if (s.refuse && !--s.refuse) return { data: null, error: { statusCode: '500', message: 'Internal Server Error' } }; const gone = s.stuck ? [] : paths.filter(p => p.startsWith(`${uid}/`) && files.delete(p)); return { data: gone.map(name => ({ name })), error: null }; },
    };
    return { from, storage: { from: () => bucket } };
  };
  return s;
}
