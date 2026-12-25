import type {
  AccountError,
  ProposalCategory,
  ProposalComment,
  ProposalDetailResponse,
  ProposalItem,
  ProposalsResponse,
  ProposalStatus,
  ProposalVoteResponse,
} from '../account-contract';

export interface ProposalEnv {
  ACCOUNTS_DB: D1Database;
}

export interface ProposalDeps {
  sameOrigin: (request: Request) => boolean;
  readBody: (request: Request, maxBytes?: number) => Promise<Record<string, unknown> | null>;
  sessionUser: (request: Request, db: D1Database) => Promise<{ id: string; username: string } | null>;
  requireActiveUser: (request: Request, db: D1Database) => Promise<{ id: string; username: string } | Response>;
  failure: (error: AccountError, status: number, headers?: HeadersInit) => Response;
}

interface ProposalRow {
  id: string;
  code: string;
  category: ProposalCategory;
  status: ProposalStatus;
  title: string;
  body: string;
  author_name: string;
  upvotes: number;
  downvotes: number;
  comment_count: number;
  created_at: number;
  my_vote: number | null;
}

interface CommentRow {
  id: string;
  author_name: string;
  body: string;
  created_at: number;
}

const VALID_CATEGORIES = new Set<ProposalCategory>(['gameplay', 'map', 'weapon', 'ui', 'other']);

function toProposalItem(row: ProposalRow): ProposalItem {
  const mv = row.my_vote === 1 ? 1 : row.my_vote === -1 ? -1 : 0;
  return {
    id: String(row.id),
    code: String(row.code),
    category: VALID_CATEGORIES.has(row.category) ? row.category : 'other',
    status: row.status || 'open',
    title: String(row.title),
    body: String(row.body),
    authorName: String(row.author_name),
    upvotes: Number(row.upvotes) || 0,
    downvotes: Number(row.downvotes) || 0,
    commentCount: Number(row.comment_count) || 0,
    myVote: mv,
    createdAt: Number(row.created_at) || 0,
  };
}

export async function getProposals(
  request: Request,
  env: ProposalEnv,
  deps: Pick<ProposalDeps, 'sessionUser'>,
): Promise<Response> {
  const user = await deps.sessionUser(request, env.ACCOUNTS_DB).catch(() => null);
  const uid = user?.id ?? '';
  const rows = await env.ACCOUNTS_DB.prepare(
    `SELECT p.id, p.code, p.category, p.status, p.title, p.body, p.author_name,
            p.upvotes, p.downvotes, p.comment_count, p.created_at,
            v.vote AS my_vote
     FROM proposals p
     LEFT JOIN proposal_votes v ON v.proposal_id = p.id AND v.user_id = ?1
     ORDER BY (p.upvotes - p.downvotes) DESC, p.created_at DESC
     LIMIT 60`,
  ).bind(uid).all<ProposalRow>();
  const payload: ProposalsResponse = {
    items: (rows.results || []).map(toProposalItem),
    serverTime: Date.now(),
  };
  return Response.json(payload, {
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

export async function getProposalDetail(
  request: Request,
  env: ProposalEnv,
  id: string,
  deps: Pick<ProposalDeps, 'sessionUser' | 'failure'>,
): Promise<Response> {
  const user = await deps.sessionUser(request, env.ACCOUNTS_DB).catch(() => null);
  const uid = user?.id ?? '';
  const row = await env.ACCOUNTS_DB.prepare(
    `SELECT p.id, p.code, p.category, p.status, p.title, p.body, p.author_name,
            p.upvotes, p.downvotes, p.comment_count, p.created_at,
            v.vote AS my_vote
     FROM proposals p
     LEFT JOIN proposal_votes v ON v.proposal_id = p.id AND v.user_id = ?2
     WHERE p.id = ?1`,
  ).bind(id, uid).first<ProposalRow>();
  if (!row) return deps.failure('invalid_request', 404);
  const cRows = await env.ACCOUNTS_DB.prepare(
    `SELECT id, author_name, body, created_at
     FROM proposal_comments
     WHERE proposal_id = ?1
     ORDER BY created_at ASC
     LIMIT 100`,
  ).bind(id).all<CommentRow>();
  const comments: ProposalComment[] = (cRows.results || []).map(c => ({
    id: String(c.id),
    authorName: String(c.author_name),
    body: String(c.body),
    createdAt: Number(c.created_at) || 0,
  }));
  const payload: ProposalDetailResponse = { proposal: toProposalItem(row), comments };
  return Response.json(payload, {
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

export async function createProposal(request: Request, env: ProposalEnv, deps: ProposalDeps): Promise<Response> {
  if (!deps.sameOrigin(request)) return deps.failure('invalid_request', 403);
  const user = await deps.requireActiveUser(request, env.ACCOUNTS_DB);
  if (user instanceof Response) return user;
  const body = await deps.readBody(request, 4096);
  const rawCat = typeof body?.category === 'string' ? body.category.trim() : 'gameplay';
  const category: ProposalCategory = VALID_CATEGORIES.has(rawCat as ProposalCategory) ? rawCat as ProposalCategory : 'other';
  const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 80) : '';
  const content = typeof body?.body === 'string' ? body.body.trim().slice(0, 1200) : '';
  if (title.length < 3 || content.length < 6) return deps.failure('invalid_request', 400);

  const countRow = await env.ACCOUNTS_DB.prepare('SELECT COUNT(*) AS n FROM proposals').first<{ n: number }>();
  const seq = (Number(countRow?.n) || 0) + 1;
  const code = 'PROP-' + String(seq).padStart(3, '0');
  const id = crypto.randomUUID();
  const now = Date.now();

  await env.ACCOUNTS_DB.prepare(
    `INSERT INTO proposals (id, code, category, status, title, body, author_id, author_name, upvotes, downvotes, comment_count, created_at)
     VALUES (?1, ?2, ?3, 'open', ?4, ?5, ?6, ?7, 1, 0, 0, ?8)`,
  ).bind(id, code, category, title, content, user.id, user.username, now).run();
  await env.ACCOUNTS_DB.prepare(
    `INSERT INTO proposal_votes (proposal_id, user_id, vote, updated_at) VALUES (?1, ?2, 1, ?3)`,
  ).bind(id, user.id, now).run();

  const item: ProposalItem = {
    id, code, category, status: 'open', title, body: content,
    authorName: user.username, upvotes: 1, downvotes: 0, commentCount: 0, myVote: 1, createdAt: now,
  };
  return Response.json({ proposal: item }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}

export async function voteProposal(
  request: Request,
  env: ProposalEnv,
  id: string,
  deps: ProposalDeps,
): Promise<Response> {
  if (!deps.sameOrigin(request)) return deps.failure('invalid_request', 403);
  const user = await deps.requireActiveUser(request, env.ACCOUNTS_DB);
  if (user instanceof Response) return user;
  const body = await deps.readBody(request, 256);
  const vote = body?.vote === 1 ? 1 : body?.vote === -1 ? -1 : body?.vote === 0 ? 0 : null;
  if (vote === null) return deps.failure('invalid_request', 400);

  const exists = await env.ACCOUNTS_DB.prepare('SELECT id FROM proposals WHERE id = ?1').bind(id).first<{ id: string }>();
  if (!exists) return deps.failure('invalid_request', 404);

  const now = Date.now();
  if (vote === 0) {
    await env.ACCOUNTS_DB.prepare('DELETE FROM proposal_votes WHERE proposal_id = ?1 AND user_id = ?2').bind(id, user.id).run();
  } else {
    await env.ACCOUNTS_DB.prepare(
      `INSERT INTO proposal_votes (proposal_id, user_id, vote, updated_at)
       VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(proposal_id, user_id) DO UPDATE SET vote = excluded.vote, updated_at = excluded.updated_at`,
    ).bind(id, user.id, vote, now).run();
  }

  const agg = await env.ACCOUNTS_DB.prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN vote = 1 THEN 1 ELSE 0 END), 0) AS up,
       COALESCE(SUM(CASE WHEN vote = -1 THEN 1 ELSE 0 END), 0) AS down
     FROM proposal_votes WHERE proposal_id = ?1`,
  ).bind(id).first<{ up: number; down: number }>();
  const upvotes = Number(agg?.up) || 0;
  const downvotes = Number(agg?.down) || 0;
  await env.ACCOUNTS_DB.prepare('UPDATE proposals SET upvotes = ?1, downvotes = ?2 WHERE id = ?3')
    .bind(upvotes, downvotes, id).run();

  const payload: ProposalVoteResponse = { upvotes, downvotes, myVote: vote };
  return Response.json(payload, { headers: { 'Cache-Control': 'no-store' } });
}

export async function commentProposal(
  request: Request,
  env: ProposalEnv,
  id: string,
  deps: ProposalDeps,
): Promise<Response> {
  if (!deps.sameOrigin(request)) return deps.failure('invalid_request', 403);
  const user = await deps.requireActiveUser(request, env.ACCOUNTS_DB);
  if (user instanceof Response) return user;
  const body = await deps.readBody(request, 2048);
  const content = typeof body?.body === 'string' ? body.body.trim().slice(0, 600) : '';
  if (content.length < 2) return deps.failure('invalid_request', 400);

  const exists = await env.ACCOUNTS_DB.prepare('SELECT id FROM proposals WHERE id = ?1').bind(id).first<{ id: string }>();
  if (!exists) return deps.failure('invalid_request', 404);

  const cid = crypto.randomUUID();
  const now = Date.now();
  await env.ACCOUNTS_DB.prepare(
    `INSERT INTO proposal_comments (id, proposal_id, author_id, author_name, body, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
  ).bind(cid, id, user.id, user.username, content, now).run();
  await env.ACCOUNTS_DB.prepare('UPDATE proposals SET comment_count = comment_count + 1 WHERE id = ?1').bind(id).run();

  const comment: ProposalComment = { id: cid, authorName: user.username, body: content, createdAt: now };
  return Response.json({ comment }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
