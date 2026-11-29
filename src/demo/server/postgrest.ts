// API de données de la démonstration : la grammaire PostgREST réellement utilisée par le site
// (select, filtres, tri, pagination, écritures, RPC) traduite en SQL PARAMÉTRÉ.
//   - aucune valeur n'est jamais écrite dans le texte SQL : tout passe par $1, $2… ;
//   - tables, colonnes et fonctions sont validées contre le catalogue de la base avant usage ;
//   - chaque requête s'exécute sous le rôle de l'appelant (core.asRole) : la RLS décide, comme en production.
// Non couvert (le site ne s'en sert pas) : ressources imbriquées « table(colonnes) », recherche plein texte.
import { asRole, HttpError, json, type Claims, type Db, type Tx } from './core';

// ── Catalogue (schéma public) ────────────────────────────────────────────────
interface FnSig {
  args: { name: string; type: string }[];
  required: number;
  retset: boolean;
  rettype: string;
}
interface Catalog {
  tables: Map<string, Set<string>>;
  fns: Map<string, FnSig[]>;
}
const catalogs = new WeakMap<Db, Catalog>();

async function loadCatalog(db: Db): Promise<Catalog> {
  const tables = new Map<string, Set<string>>();
  const cols = await db.query<{ t: string; c: string }>(
    `select c.relname as t, a.attname as c
       from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') and a.attnum > 0 and not a.attisdropped`,
  );
  for (const { t, c } of cols.rows) (tables.get(t) ?? tables.set(t, new Set()).get(t)!).add(c);

  const fns = new Map<string, FnSig[]>();
  const procs = await db.query<{ name: string; retset: boolean; rettype: string; argnames: string[]; argmodes: string[]; argtypes: string[]; nargs: number; ndef: number }>(
    `select p.proname as name, p.proretset as retset, p.prorettype::regtype::text as rettype,
            coalesce(p.proargnames, '{}'::text[]) as argnames,
            coalesce(p.proargmodes::text[], '{}'::text[]) as argmodes,
            coalesce((select array_agg(format_type(u.t, null) order by u.ord)
                        from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) with ordinality as u(t, ord)), '{}'::text[]) as argtypes,
            p.pronargs::int as nargs, p.pronargdefaults::int as ndef
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind = 'f'`,
  );
  for (const p of procs.rows) {
    const args: FnSig['args'] = [];
    p.argtypes.forEach((type, i) => {
      const mode = p.argmodes[i] ?? 'i';
      if (mode === 'i' || mode === 'b' || mode === 'v') args.push({ name: p.argnames[i] ?? '', type });
    });
    const sig: FnSig = { args, required: p.nargs - p.ndef, retset: p.retset, rettype: p.rettype };
    (fns.get(p.name) ?? fns.set(p.name, []).get(p.name)!).push(sig);
  }
  return { tables, fns };
}

async function catalogOf(db: Db, refresh = false): Promise<Catalog> {
  let c = refresh ? undefined : catalogs.get(db);
  if (!c) catalogs.set(db, (c = await loadCatalog(db)));
  return c;
}
/** À appeler après une évolution de schéma en cours de session (rare : jeux de données de démonstration). */
export const forgetCatalog = (db: Db): void => void catalogs.delete(db);

// ── Outils ───────────────────────────────────────────────────────────────────
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Identifiant déjà validé contre le catalogue, entre guillemets doubles. */
const qi = (id: string): string => `"${id.replace(/"/g, '""')}"`;
const bad = (message: string, code = 'PGRST100', status = 400): HttpError => new HttpError(status, { code, message, details: null, hint: null });

class Params {
  values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `$${this.values.length}`;
  }
}

/** Découpe sur `sep` hors parenthèses, accolades et guillemets. */
function splitTop(s: string, sep = ','): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '\\' && i + 1 < s.length) cur += ch + s[++i];
      else {
        if (ch === '"') quoted = false;
        cur += ch;
      }
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') depth--;
    if (ch === sep && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

const CASTS = new Set(['text', 'int', 'integer', 'bigint', 'numeric', 'float8', 'boolean', 'date', 'timestamptz', 'uuid', 'json', 'jsonb']);

/** « colonne », « colonne->cle->>cle » ou « colonne::type » → SQL (colonne validée, clés JSON en paramètres). */
function colRef(table: string, cols: Set<string>, raw: string, alias: string, P: Params): { sql: string; name: string } {
  const m = /^([A-Za-z_][A-Za-z0-9_]*)((?:->>?[A-Za-z0-9_]+)*)(?:::([a-z0-9]+))?$/.exec(raw.trim());
  if (!m) throw bad(`référence de colonne non reconnue : ${raw}`);
  const [, col, path, cast] = m;
  if (!cols.has(col)) throw new HttpError(400, { code: '42703', message: `column ${table}.${col} does not exist`, details: null, hint: null });
  let sql = `${alias}.${qi(col)}`;
  let name = col;
  for (const seg of path.matchAll(/(->>?)([A-Za-z0-9_]+)/g)) {
    sql += `${seg[1]}${P.add(seg[2])}::${/^\d+$/.test(seg[2]) ? 'int' : 'text'}`;
    name = seg[2];
  }
  if (path) sql = `(${sql})`;
  if (cast) {
    if (!CASTS.has(cast)) throw bad(`conversion non prise en charge : ${cast}`);
    sql = `(${sql})::${cast}`;
  }
  return { sql, name };
}

function selectList(table: string, cols: Set<string>, raw: string | null, alias: string, P: Params): string {
  const items = splitTop(raw ?? '*').map((s) => s.trim()).filter(Boolean);
  if (!items.length) return `${alias}.*`;
  return items
    .map((item) => {
      if (item === '*') return `${alias}.*`;
      if (/[()]/.test(item)) throw bad('ressources imbriquées non prises en charge dans la démonstration', 'PGRST200');
      const a = /^([A-Za-z_][A-Za-z0-9_]*):(?!:)(.+)$/.exec(item);
      const ref = colRef(table, cols, a ? a[2] : item, alias, P);
      return `${ref.sql} as ${qi(a ? a[1] : ref.name)}`;
    })
    .join(', ');
}

/** « (a,b,"c,d") » → littéral de tableau PostgreSQL, passé en paramètre. */
function listLiteral(v: string): string {
  const inner = /^\((.*)\)$/s.exec(v)?.[1];
  if (inner === undefined) throw bad(`liste attendue entre parenthèses : ${v}`);
  const items = inner === '' ? [] : splitTop(inner).map((x) => (/^".*"$/s.test(x) ? x.slice(1, -1).replace(/\\(.)/g, '$1') : x));
  return `{${items.map((x) => `"${x.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')}}`;
}

const COMPARE: Record<string, string> = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike', match: '~', imatch: '~*', cs: '@>', cd: '<@', ov: '&&' };
const IS: Record<string, string> = { null: 'null', true: 'true', false: 'false', unknown: 'unknown' };

/** « eq.valeur », « not.is.null », « in.(a,b) »… appliqué à `lhs`. */
function condition(lhs: string, expr: string, P: Params): string {
  const neg = expr.startsWith('not.');
  const e = neg ? expr.slice(4) : expr;
  const dot = e.indexOf('.');
  const op = dot < 0 ? e : e.slice(0, dot);
  const val = dot < 0 ? '' : e.slice(dot + 1);
  let sql: string;
  if (op === 'is') {
    const kw = IS[val.toLowerCase()];
    if (!kw) throw bad(`valeur « is » non reconnue : ${val}`);
    sql = `${lhs} is ${kw}`;
  } else if (op === 'in') sql = `${lhs} = any(${P.add(listLiteral(val))})`;
  else if (COMPARE[op]) sql = `${lhs} ${COMPARE[op]} ${P.add(op === 'like' || op === 'ilike' ? val.replace(/\*/g, '%') : val)}`;
  else throw bad(`opérateur non pris en charge : ${op}`);
  return neg ? `not (${sql})` : sql;
}

/** « (a.eq.1,b.is.null,and(c.gt.2,d.lt.5)) » → conditions reliées par `op`. */
function logic(table: string, cols: Set<string>, value: string, op: 'and' | 'or', alias: string, P: Params): string {
  const inner = /^\((.*)\)$/s.exec(value.trim())?.[1];
  if (inner === undefined) throw bad(`groupe de conditions mal formé : ${value}`);
  const parts = splitTop(inner).map((part) => {
    const g = /^(not\.)?(and|or)(\(.*\))$/s.exec(part.trim());
    if (g) {
      const sub = logic(table, cols, g[3], g[2] as 'and' | 'or', alias, P);
      return g[1] ? `not ${sub}` : sub;
    }
    const dot = part.indexOf('.');
    if (dot < 0) throw bad(`condition mal formée : ${part}`);
    return condition(colRef(table, cols, part.slice(0, dot), alias, P).sql, part.slice(dot + 1), P);
  });
  if (!parts.length) throw bad('groupe de conditions vide');
  return `(${parts.join(` ${op} `)})`;
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

function whereClause(table: string, cols: Set<string>, query: URLSearchParams, alias: string, P: Params): string {
  const conds: string[] = [];
  for (const [key, value] of query) {
    if (RESERVED.has(key)) continue;
    const g = /^(not\.)?(and|or)$/.exec(key);
    if (g) {
      const sub = logic(table, cols, value, g[2] as 'and' | 'or', alias, P);
      conds.push(g[1] ? `not ${sub}` : sub);
    } else conds.push(condition(colRef(table, cols, key, alias, P).sql, value, P));
  }
  return conds.length ? conds.join(' and ') : '';
}

function orderClause(table: string, cols: Set<string>, raw: string | null, alias: string, P: Params): string {
  if (!raw) return '';
  const items = splitTop(raw).map((item) => {
    const [ref, ...mods] = item.trim().split('.');
    let sql = colRef(table, cols, ref, alias, P).sql;
    for (const mod of mods) {
      if (mod === 'asc' || mod === 'desc') sql += ` ${mod}`;
      else if (mod === 'nullsfirst') sql += ' nulls first';
      else if (mod === 'nullslast') sql += ' nulls last';
      else throw bad(`tri non reconnu : ${item}`);
    }
    return sql;
  });
  return ` order by ${items.join(', ')}`;
}

function pageClause(query: URLSearchParams, P: Params): { sql: string; offset: number } {
  const int = (name: string): number | null => {
    const v = query.get(name);
    if (v === null) return null;
    if (!/^\d+$/.test(v)) throw bad(`« ${name} » doit être un entier positif`);
    return Number(v);
  };
  const limit = int('limit');
  const offset = int('offset') ?? 0;
  return { sql: `${limit === null ? '' : ` limit ${P.add(String(limit))}`}${offset ? ` offset ${P.add(String(offset))}` : ''}`, offset };
}

const prefers = (req: Request): Set<string> => new Set((req.headers.get('prefer') ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const wantsObject = (req: Request): boolean => (req.headers.get('accept') ?? '').includes('application/vnd.pgrst.object+json');

/** Corps JSON (texte produit par PostgreSQL) → réponse ; avec « single() », exactement une ligne. */
function rowsResponse(req: Request, body: string, n: number, status: number, headers: Record<string, string> = {}): Response {
  const h = { 'content-type': 'application/json; charset=utf-8', ...headers };
  if (wantsObject(req)) {
    if (n !== 1) {
      throw new HttpError(406, { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object', details: `The result contains ${n} rows`, hint: null });
    }
    return new Response(req.method === 'HEAD' ? null : JSON.stringify((JSON.parse(body) as unknown[])[0]), { status, headers: h });
  }
  return new Response(req.method === 'HEAD' ? null : body, { status, headers: h });
}

async function readBody(req: Request): Promise<unknown> {
  const text = await req.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw bad('corps JSON illisible', 'PGRST102');
  }
}

function bodyColumns(table: string, cols: Set<string>, keys: Iterable<string>): string[] {
  const out = [...new Set(keys)];
  for (const k of out) {
    if (!cols.has(k)) throw new HttpError(400, { code: 'PGRST204', message: `Could not find the '${k}' column of '${table}' in the schema cache`, details: null, hint: null });
  }
  return out;
}

// ── Tables ───────────────────────────────────────────────────────────────────
async function read(tx: Tx, req: Request, table: string, cols: Set<string>, query: URLSearchParams): Promise<Response> {
  const P = new Params();
  const where = whereClause(table, cols, query, '_t', P);
  const sel = selectList(table, cols, query.get('select'), '_t', P);
  const order = orderClause(table, cols, query.get('order'), '_t', P);
  const page = pageClause(query, P);
  const count = [...prefers(req)].some((p) => /^count=/.test(p));
  const sql = `with _f as (select _t.* from public.${qi(table)} as _t${where ? ` where ${where}` : ''}),
       _p as (select ${sel} from _f as _t${order}${page.sql})
    select (select coalesce(json_agg(row_to_json(_p)), '[]'::json)::text from _p) as body,
           (select count(*) from _p)::int as n${count ? ', (select count(*) from _f)::int as total' : ''}`;
  const r = (await tx.query<{ body: string; n: number; total?: number }>(sql, P.values)).rows[0];
  const range = r.n ? `${page.offset}-${page.offset + r.n - 1}` : '*';
  return rowsResponse(req, r.body, r.n, 200, { 'content-range': `${range}/${count ? r.total : '*'}` });
}

/** Écriture `mutation` (se terminant sans RETURNING) : avec ou sans représentation des lignes touchées. */
async function write(tx: Tx, req: Request, table: string, cols: Set<string>, query: URLSearchParams, mutation: string, P: Params, status: number): Promise<Response> {
  if (!prefers(req).has('return=representation')) {
    await tx.query(mutation, P.values);
    return new Response(null, { status: status === 200 ? 204 : status });
  }
  const sel = selectList(table, cols, query.get('select'), '_t', P);
  const sql = `with _m as (${mutation} returning _t.*)
    select (select coalesce(json_agg(row_to_json(_p)), '[]'::json)::text from (select ${sel} from _m as _t) _p) as body,
           (select count(*) from _m)::int as n`;
  const r = (await tx.query<{ body: string; n: number }>(sql, P.values)).rows[0];
  return rowsResponse(req, r.body, r.n, status);
}

async function primaryKey(tx: Tx, table: string): Promise<string[]> {
  const r = await tx.query<{ c: string }>(
    `select a.attname as c from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
      where i.indisprimary and i.indrelid = (select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = $1)`,
    [table],
  );
  return r.rows.map((x) => x.c);
}

async function insert(tx: Tx, req: Request, table: string, cols: Set<string>, query: URLSearchParams): Promise<Response> {
  const body = await readBody(req);
  const rows = (Array.isArray(body) ? body : [body]) as Record<string, unknown>[];
  if (rows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) throw bad('corps attendu : objet ou tableau d’objets', 'PGRST102');
  const declared = query.get('columns');
  const keys = bodyColumns(table, cols, declared ? splitTop(declared).map((c) => c.trim().replace(/^"(.*)"$/, '$1')) : rows.flatMap((r) => Object.keys(r)));
  const P = new Params();
  const list = keys.map(qi).join(', ');
  let sql = keys.length
    ? `insert into public.${qi(table)} as _t (${list}) select ${list} from json_populate_recordset(null::public.${qi(table)}, ${P.add(JSON.stringify(rows))}::json)`
    : `insert into public.${qi(table)} as _t default values`;
  const pref = prefers(req);
  const merge = pref.has('resolution=merge-duplicates');
  if (merge || pref.has('resolution=ignore-duplicates')) {
    const onConflict = query.get('on_conflict');
    const target = onConflict ? bodyColumns(table, cols, splitTop(onConflict).map((c) => c.trim())) : await primaryKey(tx, table);
    if (!target.length) throw bad('aucune clé pour résoudre le conflit');
    const sets = keys.filter((k) => !target.includes(k)).map((k) => `${qi(k)} = excluded.${qi(k)}`);
    sql += ` on conflict (${target.map(qi).join(', ')}) ${merge && sets.length ? `do update set ${sets.join(', ')}` : 'do nothing'}`;
  }
  return write(tx, req, table, cols, query, sql, P, 201);
}

/** Supabase refuse une modification ou une suppression sans filtre (extension safeupdate) : même garde ici. */
function requireWhere(where: string, verb: string): void {
  if (!where) throw new HttpError(400, { code: '21000', message: `${verb} requires a WHERE clause`, details: null, hint: null });
}

async function update(tx: Tx, req: Request, table: string, cols: Set<string>, query: URLSearchParams): Promise<Response> {
  const body = await readBody(req);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('corps attendu : objet', 'PGRST102');
  const keys = bodyColumns(table, cols, Object.keys(body));
  const P = new Params();
  const payload = P.add(JSON.stringify(body));
  const where = whereClause(table, cols, query, '_t', P);
  requireWhere(where, 'UPDATE');
  if (!keys.length) return prefers(req).has('return=representation') ? rowsResponse(req, '[]', 0, 200) : new Response(null, { status: 204 });
  const sql = `update public.${qi(table)} as _t set ${keys.map((k) => `${qi(k)} = _x.${qi(k)}`).join(', ')}
      from (select * from json_populate_record(null::public.${qi(table)}, ${payload}::json)) as _x where ${where}`;
  return write(tx, req, table, cols, query, sql, P, 200);
}

async function remove(tx: Tx, req: Request, table: string, cols: Set<string>, query: URLSearchParams): Promise<Response> {
  const P = new Params();
  const where = whereClause(table, cols, query, '_t', P);
  requireWhere(where, 'DELETE');
  return write(tx, req, table, cols, query, `delete from public.${qi(table)} as _t where ${where}`, P, 200);
}

// ── Fonctions (RPC, arguments nommés) ────────────────────────────────────────
async function rpc(tx: Tx, req: Request, name: string, sigs: FnSig[] | undefined, query: URLSearchParams): Promise<Response> {
  const body = req.method === 'POST' ? await readBody(req) : Object.fromEntries(query);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('arguments attendus : objet', 'PGRST102');
  const given = Object.keys(body);
  const sig = (sigs ?? []).find(
    (s) => given.every((k) => s.args.some((a) => a.name === k)) && s.args.slice(0, s.required).every((a) => given.includes(a.name)),
  );
  if (!sig) {
    const list = given.sort().join(', ');
    throw new HttpError(404, {
      code: 'PGRST202',
      message: `Could not find the function public.${name}${given.length ? `(${list})` : ' without parameters'} in the schema cache`,
      details: `Searched for the function public.${name} with parameter${given.length === 1 ? '' : 's'} ${list} or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache.`,
      hint: null,
    });
  }
  const used = sig.args.filter((a) => given.includes(a.name));
  for (const a of used) if (!IDENT.test(a.name)) throw bad(`argument non pris en charge : ${a.name}`);
  const P = new Params();
  // Types tirés du catalogue (jamais de l'appelant) : json_to_record convertit chaque argument dans le type attendu.
  const from = used.length ? `json_to_record(${P.add(JSON.stringify(body))}::json) as _a(${used.map((a) => `${qi(a.name)} ${a.type}`).join(', ')}), lateral ` : '';
  const call = `public.${qi(name)}(${used.map((a) => `${qi(a.name)} => _a.${qi(a.name)}`).join(', ')})`;
  if (sig.rettype === 'void' && !sig.retset) {
    await tx.query(`select 1 from ${from}${call} as _f`, P.values);
    return new Response(null, { status: 204 });
  }
  if (sig.retset) {
    const r = (await tx.query<{ body: string; n: number }>(`select coalesce(json_agg(to_json(_f)), '[]'::json)::text as body, count(*)::int as n from ${from}${call} as _f`, P.values)).rows[0];
    return rowsResponse(req, r.body, r.n, 200);
  }
  const r = (await tx.query<{ body: string | null }>(`select to_json(_f)::text as body from ${from}${call} as _f`, P.values)).rows[0];
  return new Response(req.method === 'HEAD' ? null : (r?.body ?? 'null'), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
}

// ── Entrée ───────────────────────────────────────────────────────────────────
/** `path` : ce qui suit « /rest/v1 ». Les erreurs (HttpError, erreurs PostgreSQL) sont converties par l'appelant. */
export async function handleRest(db: Db, claims: Claims, req: Request, path: string, query: URLSearchParams): Promise<Response> {
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (!parts.length) return json({ demonstration: true });
  let catalog = await catalogOf(db);

  if (parts[0] === 'rpc') {
    const name = parts[1] ?? '';
    if (!catalog.fns.has(name)) catalog = await catalogOf(db, true);
    if (!['POST', 'GET', 'HEAD'].includes(req.method)) throw bad('méthode non autorisée', 'PGRST117', 405);
    return asRole(db, claims, (tx) => rpc(tx, req, name, catalog.fns.get(name), query));
  }

  const table = parts[0];
  if (parts.length > 1) throw bad('adresse non reconnue', 'PGRST125', 404);
  if (!catalog.tables.has(table)) catalog = await catalogOf(db, true);
  const cols = catalog.tables.get(table);
  if (!cols) {
    throw new HttpError(404, { code: 'PGRST205', message: `Could not find the table 'public.${table}' in the schema cache`, details: null, hint: null });
  }
  return asRole(db, claims, (tx) => {
    switch (req.method) {
      case 'GET':
      case 'HEAD':
        return read(tx, req, table, cols, query);
      case 'POST':
        return insert(tx, req, table, cols, query);
      case 'PATCH':
        return update(tx, req, table, cols, query);
      case 'DELETE':
        return remove(tx, req, table, cols, query);
      default:
        throw bad('méthode non autorisée', 'PGRST117', 405);
    }
  });
}
