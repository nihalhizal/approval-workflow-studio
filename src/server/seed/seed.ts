/**
 * Fills an empty workspace with the demo content.
 *
 * Every document is created and moved through the workflow by the same
 * service methods the API uses, at back-dated times. So the seed obeys every
 * rule — a step the policy forbids fails the seed — and the audit chain it
 * produces is genuine and verifies.
 */
import { documentContentSchema, type DocumentContentInput } from '../../shared/documents.ts';
import type { WorkspaceRepository } from '../repository/types.ts';
import { WorkflowService, type ServiceResult } from '../service.ts';
import { SEED_DOCUMENTS, SEED_ROLE_CHANGES, SEED_USERS, type SeedStep } from './content.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Time between consecutive steps on one document. */
const STEP_GAP_MS = 5 * 60 * 60 * 1000;
/** Offsets documents created on the same day from each other. */
const DOCUMENT_STAGGER_MS = 7 * 60 * 1000;

interface Operation {
  at: number;
  run: (service: WorkflowService) => Promise<void>;
}

export async function seedWorkspace(repository: WorkspaceRepository, now: Date): Promise<void> {
  if ((await repository.listUsers()).length > 0) throw new Error('Workspace is not empty');

  await repository.transaction(async (tx) => {
    for (const user of SEED_USERS) await tx.saveUser(user);
  });

  // Whole minutes keep the timestamps readable.
  const end = Math.floor(now.getTime() / 60_000) * 60_000;
  const operations: Operation[] = [];
  const documentIds = new Map<number, string>();

  for (const change of SEED_ROLE_CHANGES) {
    operations.push({
      at: end - change.daysAgo * DAY_MS,
      run: async (service) => {
        expectOk(
          await service.changeRoles(await user(service, change.by), change.userId, [
            ...change.roles,
          ]),
          `role change for ${change.userId}`,
        );
      },
    });
  }

  SEED_DOCUMENTS.forEach((seed, index) => {
    const start = end - seed.daysAgo * DAY_MS + index * DOCUMENT_STAGGER_MS;
    operations.push({
      at: start,
      run: async (service) => {
        const created = expectOk(
          await service.createDocument(
            await user(service, seed.author),
            documentContentSchema.parse(seed.content),
          ),
          `create "${seed.content.title}"`,
        );
        documentIds.set(index, created.id);
      },
    });
    seed.steps.forEach((step, stepIndex) => {
      operations.push({
        at: start + (stepIndex + 1) * STEP_GAP_MS,
        run: async (service) => {
          const id = documentIds.get(index);
          if (id === undefined) throw new Error(`Document ${index} was not created`);
          await runStep(service, id, step, `"${seed.content.title}" step ${stepIndex + 1}`);
        },
      });
    });
  });

  // Run in time order across documents, so the audit log is chronological.
  operations.sort((a, b) => a.at - b.at);
  const last = operations.at(-1);
  if (last !== undefined && last.at > end) throw new Error('Seed schedule runs past "now"');

  let clock = 0;
  const service = new WorkflowService(repository, { clock: () => new Date(clock).toISOString() });
  for (const operation of operations) {
    clock = operation.at;
    await operation.run(service);
  }
}

async function runStep(
  service: WorkflowService,
  documentId: string,
  step: SeedStep,
  label: string,
): Promise<void> {
  const actor = await user(service, step.by);
  if ('transition' in step) {
    const doc = expectOk(await service.getDocument(actor, documentId), label);
    expectOk(
      await service.transition(actor, documentId, {
        action: step.transition,
        expectedVersion: doc.version,
        comment: step.comment,
      }),
      label,
    );
  } else if ('edit' in step) {
    const doc = expectOk(await service.getDocument(actor, documentId), label);
    const merged: DocumentContentInput = {
      title: doc.title,
      summary: doc.summary,
      body: doc.body,
      category: doc.category,
      tags: [...doc.tags],
      ...step.edit,
    };
    expectOk(
      await service.updateDocument(
        actor,
        documentId,
        doc.version,
        documentContentSchema.parse(merged),
      ),
      label,
    );
  } else {
    expectOk(await service.addComment(actor, documentId, step.comment), label);
  }
}

async function user(service: WorkflowService, id: string) {
  const found = await service.getUser(id);
  if (!found) throw new Error(`Unknown seed user ${id}`);
  return found;
}

function expectOk<T>(result: ServiceResult<T>, label: string): T {
  if (!result.ok) throw new Error(`Seed failed at ${label}: ${JSON.stringify(result.error)}`);
  return result.value;
}
