// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { verifyAuditChain } from '../shared/domain/audit.ts';
import type { DocumentContent } from '../shared/documents.ts';
import type { AuditQuery, DocumentListQuery } from '../shared/queries.ts';
import { WORKSPACE_LIMITS } from './service.ts';
import { TEST_NOW, required, seededService, unwrap } from './testing.ts';

const CONTENT: DocumentContent = {
  title: 'Meeting Room Booking Guideline',
  summary: 'How to book rooms fairly.',
  body: 'Book rooms for the time you need and release them if plans change.',
  category: 'guideline',
  tags: ['office'],
};

const LIST: DocumentListQuery = {
  statuses: [],
  search: '',
  category: null,
  mine: false,
  actionable: false,
  sort: 'updated_desc',
  page: 1,
  pageSize: 100,
};

const AUDIT: AuditQuery = { type: null, actorId: null, documentId: null, page: 1, pageSize: 200 };

async function setup() {
  const ctx = await seededService();
  const [ada, leo, sofia, priya, elif, nora, tom] = await Promise.all(
    ['u-ada', 'u-leo', 'u-sofia', 'u-priya', 'u-elif', 'u-nora', 'u-tom'].map(ctx.user),
  );
  return {
    ...ctx,
    ada: required(ada),
    leo: required(leo),
    sofia: required(sofia),
    priya: required(priya),
    elif: required(elif),
    nora: required(nora),
    tom: required(tom),
  };
}

describe('documents', () => {
  it('creates a draft with its first revision and an audit event', async () => {
    const { service, repository, ada } = await setup();
    const doc = unwrap(await service.createDocument(ada, CONTENT));

    expect(doc).toMatchObject({
      ...CONTENT,
      authorId: 'u-ada',
      status: 'draft',
      version: 1,
      revision: 1,
      createdAt: TEST_NOW,
      publishedAt: null,
    });
    expect(unwrap(await service.listRevisions(ada, doc.id))).toHaveLength(1);
    expect((await repository.getAuditHead())?.payload).toEqual({
      type: 'document.created',
      documentId: doc.id,
      title: CONTENT.title,
    });
  });

  it('lets only authors create documents', async () => {
    const { service, sofia } = await setup();
    expect(await service.createDocument(sofia, CONTENT)).toEqual({
      ok: false,
      error: { code: 'forbidden', reason: 'missing_role', requiredRole: 'author' },
    });
  });

  it('stores a new revision on edit and ignores saves without changes', async () => {
    const { service, ada } = await setup();
    const doc = unwrap(await service.createDocument(ada, CONTENT));

    const unchanged = unwrap(await service.updateDocument(ada, doc.id, 1, { ...CONTENT }));
    expect(unchanged.version).toBe(1);

    const edited = unwrap(
      await service.updateDocument(ada, doc.id, 1, { ...CONTENT, body: 'New text.' }),
    );
    expect(edited).toMatchObject({ version: 2, revision: 2, body: 'New text.' });
    const revisions = unwrap(await service.listRevisions(ada, doc.id));
    expect(revisions.map((r) => [r.revision, r.body])).toEqual([
      [1, CONTENT.body],
      [2, 'New text.'],
    ]);
  });

  it('reports an edit based on an old version as a conflict', async () => {
    const { service, ada } = await setup();
    const doc = unwrap(await service.createDocument(ada, CONTENT));
    unwrap(await service.updateDocument(ada, doc.id, 1, { ...CONTENT, body: 'First edit.' }));

    expect(await service.updateDocument(ada, doc.id, 1, { ...CONTENT, body: 'Stale.' })).toEqual({
      ok: false,
      error: { code: 'version_conflict', currentVersion: 2 },
    });
  });

  it('hides drafts from other users as not found', async () => {
    const { service, ada, leo, elif } = await setup();
    const doc = unwrap(await service.createDocument(ada, CONTENT));

    expect(await service.getDocument(leo, doc.id)).toEqual({
      ok: false,
      error: { code: 'not_found' },
    });
    expect(await service.updateDocument(leo, doc.id, 1, CONTENT)).toMatchObject({
      error: { code: 'not_found' },
    });
    expect((await service.getDocument(elif, doc.id)).ok).toBe(true);
  });

  it('refuses edits by someone who is not the author', async () => {
    const { service, repository, ada, leo } = await setup();
    const published = required(
      (await repository.listDocuments()).find(
        (d) => d.authorId === 'u-leo' && d.status === 'changes_requested',
      ),
    );
    expect(
      await service.updateDocument(ada, published.id, published.version, CONTENT),
    ).toMatchObject({ error: { code: 'forbidden', reason: 'not_owner' } });
    expect((await service.updateDocument(leo, published.id, published.version, CONTENT)).ok).toBe(
      true,
    );
  });

  it('caps the number of documents per workspace', async () => {
    const { service, repository, ada } = await setup();
    const existing = (await repository.listDocuments()).length;
    for (let i = existing; i < WORKSPACE_LIMITS.documents; i++) {
      unwrap(await service.createDocument(ada, CONTENT));
    }
    expect(await service.createDocument(ada, CONTENT)).toMatchObject({
      ok: false,
      error: { code: 'limit_reached' },
    });
  });
});

describe('transitions', () => {
  it('moves a document through review and records each step', async () => {
    const { service, repository, ada, sofia, priya } = await setup();
    const doc = unwrap(await service.createDocument(ada, CONTENT));

    unwrap(await service.transition(ada, doc.id, { action: 'submit', expectedVersion: 1 }));
    unwrap(await service.transition(sofia, doc.id, { action: 'approve', expectedVersion: 2 }));
    const done = unwrap(
      await service.transition(priya, doc.id, { action: 'publish', expectedVersion: 3 }),
    );

    expect(done).toMatchObject({ status: 'published', version: 4, publishedAt: TEST_NOW });
    const activity = unwrap(await service.listActivity(ada, doc.id));
    expect(activity.map((e) => e.payload.type)).toEqual([
      'document.created',
      'document.transitioned',
      'document.transitioned',
      'document.transitioned',
    ]);
    expect(await verifyAuditChain(await repository.listAudit())).toMatchObject({ valid: true });
  });

  it('rejects unknown actions, stale versions and forbidden steps', async () => {
    const { service, ada } = await setup();
    const doc = unwrap(await service.createDocument(ada, CONTENT));

    expect(await service.transition(ada, doc.id, { action: 'delete', expectedVersion: 1 })).toEqual(
      { ok: false, error: { code: 'invalid_action' } },
    );
    expect(
      await service.transition(ada, doc.id, { action: 'submit', expectedVersion: 7 }),
    ).toMatchObject({ error: { code: 'version_conflict', currentVersion: 1 } });
    expect(
      await service.transition(ada, doc.id, { action: 'approve', expectedVersion: 1 }),
    ).toMatchObject({ error: { code: 'forbidden', reason: 'invalid_status' } });
  });

  it('does not write anything when a transition fails', async () => {
    const { service, repository, ada, sofia } = await setup();
    const doc = unwrap(await service.createDocument(ada, CONTENT));
    unwrap(await service.transition(ada, doc.id, { action: 'submit', expectedVersion: 1 }));
    const before = await repository.listAudit();

    const result = await service.transition(sofia, doc.id, {
      action: 'request_changes',
      expectedVersion: 2,
      comment: '  ',
    });
    expect(result).toMatchObject({ error: { code: 'comment_required' } });
    expect(await repository.listAudit()).toEqual(before);
    expect((await repository.getDocument(doc.id))?.version).toBe(2);
  });
});

describe('comments', () => {
  it('adds a comment and an audit event', async () => {
    const { service, repository, sofia } = await setup();
    const doc = required((await repository.listDocuments()).find((d) => d.status === 'in_review'));
    const comment = unwrap(await service.addComment(sofia, doc.id, 'Looks good so far.'));

    expect(comment).toMatchObject({ authorId: 'u-sofia', body: 'Looks good so far.' });
    expect(unwrap(await service.listComments(sofia, doc.id)).at(-1)).toEqual(comment);
    expect((await repository.getAuditHead())?.payload).toEqual({
      type: 'comment.added',
      documentId: doc.id,
      commentId: comment.id,
    });
  });

  it('refuses comments from users without a role and on archived documents', async () => {
    const { service, repository, nora, elif } = await setup();
    const docs = await repository.listDocuments();
    const published = required(docs.find((d) => d.status === 'published'));
    const archived = required(docs.find((d) => d.status === 'archived'));

    expect(await service.addComment(nora, published.id, 'Hi')).toMatchObject({
      error: { code: 'forbidden', reason: 'missing_role' },
    });
    expect(await service.addComment(elif, archived.id, 'Hi')).toMatchObject({
      error: { code: 'forbidden', reason: 'invalid_status' },
    });
  });
});

describe('listDocuments', () => {
  it('lists only documents the user may see', async () => {
    const { service, repository, ada, sofia } = await setup();
    const all = await repository.listDocuments();
    const othersDrafts = all.filter((d) => d.status === 'draft' && d.authorId !== 'u-ada');

    const forAda = await service.listDocuments(ada, LIST);
    expect(forAda.total).toBe(all.length - othersDrafts.length);
    const forSofia = await service.listDocuments(sofia, LIST);
    expect(forSofia.items.some((d) => d.status === 'draft')).toBe(false);
  });

  it('filters by status and still counts every status', async () => {
    const { service, elif } = await setup();
    const all = await service.listDocuments(elif, LIST);
    const inReview = await service.listDocuments(elif, { ...LIST, statuses: ['in_review'] });

    expect(inReview.items.every((d) => d.status === 'in_review')).toBe(true);
    expect(inReview.total).toBe(all.statusCounts.in_review);
    expect(inReview.statusCounts).toEqual(all.statusCounts);
  });

  it('searches title, summary and tags, case-insensitively', async () => {
    const { service, elif } = await setup();
    const byTitle = await service.listDocuments(elif, { ...LIST, search: 'PARENTAL' });
    const byTag = await service.listDocuments(elif, { ...LIST, search: 'vendors' });

    expect(byTitle.items.map((d) => d.title)).toEqual(['Parental Leave Policy']);
    expect(byTag.items.map((d) => d.title)).toEqual(['Vendor Security Assessment Procedure']);
  });

  it('finds what is waiting for the user', async () => {
    const { service, sofia, priya } = await setup();
    const forSofia = await service.listDocuments(sofia, { ...LIST, actionable: true });
    const forPriya = await service.listDocuments(priya, { ...LIST, actionable: true });

    expect(forSofia.total).toBeGreaterThan(0);
    expect(forSofia.items.every((d) => d.status === 'in_review')).toBe(true);
    expect(forPriya.items.every((d) => d.status === 'approved')).toBe(true);
  });

  it('sorts and paginates', async () => {
    const { service, elif } = await setup();
    const sorted = await service.listDocuments(elif, { ...LIST, sort: 'title_asc' });
    const titles = sorted.items.map((d) => d.title);
    expect(titles).toEqual(titles.toSorted((a, b) => a.localeCompare(b, 'en')));

    const page2 = await service.listDocuments(elif, {
      ...LIST,
      sort: 'title_asc',
      page: 2,
      pageSize: 5,
    });
    expect(page2.items.map((d) => d.title)).toEqual(titles.slice(5, 10));
    expect(page2.total).toBe(sorted.total);
  });
});

describe('roles', () => {
  it('lets an admin change roles and records it', async () => {
    const { service, repository, elif } = await setup();
    const nora = unwrap(await service.changeRoles(elif, 'u-nora', ['reviewer', 'author']));

    expect(nora.roles).toEqual(['reviewer', 'author']);
    expect((await repository.getAuditHead())?.payload).toEqual({
      type: 'user.roles_changed',
      userId: 'u-nora',
      from: [],
      to: ['reviewer', 'author'],
    });
  });

  it('refuses non-admins, unknown users and removing the last admin', async () => {
    const { service, ada, elif } = await setup();
    expect(await service.changeRoles(ada, 'u-nora', ['author'])).toMatchObject({
      error: { code: 'forbidden', reason: 'missing_role' },
    });
    expect(await service.changeRoles(elif, 'u-ghost', ['author'])).toMatchObject({
      error: { code: 'not_found' },
    });
    expect(await service.changeRoles(elif, 'u-elif', ['author'])).toMatchObject({
      error: { code: 'last_admin' },
    });
  });
});

describe('audit', () => {
  it('is for admins only', async () => {
    const { service, sofia } = await setup();
    expect(await service.listAudit(sofia, AUDIT)).toMatchObject({
      error: { code: 'forbidden', reason: 'missing_role' },
    });
    expect((await service.verifyAudit(sofia)).ok).toBe(false);
    expect((await service.auditChain(sofia)).ok).toBe(false);
  });

  it('lists newest first with filters', async () => {
    const { service, elif } = await setup();
    const page = unwrap(await service.listAudit(elif, AUDIT));
    const seqs = page.items.map((e) => e.seq);
    expect(seqs).toEqual(seqs.toSorted((a, b) => b - a));

    const byActor = unwrap(await service.listAudit(elif, { ...AUDIT, actorId: 'u-priya' }));
    expect(byActor.total).toBeGreaterThan(0);
    expect(byActor.items.every((e) => e.actorId === 'u-priya')).toBe(true);

    const comments = unwrap(await service.listAudit(elif, { ...AUDIT, type: 'comment.added' }));
    expect(comments.items.every((e) => e.payload.type === 'comment.added')).toBe(true);
  });

  it('verifies the chain', async () => {
    const { service, elif } = await setup();
    expect(unwrap(await service.verifyAudit(elif))).toMatchObject({ valid: true });
  });
});
