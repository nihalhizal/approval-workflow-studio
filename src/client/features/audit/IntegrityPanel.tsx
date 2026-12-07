import { useState } from 'react';
import type { AuditVerifyResponse } from '@shared/api';
import { verifyAuditChain, type AuditEvent, type ChainVerification } from '@shared/domain/audit';
import { Button } from '@client/components/ui/Button';
import { AlertIcon, CheckIcon } from '@client/components/ui/icons';
import { errorMessage } from '@client/lib/api';
import { shortHash } from '@client/lib/auditText';
import { useAuditRequests } from './api';

const FAILURE_TEXT: Record<Extract<ChainVerification, { valid: false }>['reason'], string> = {
  hash_mismatch: 'its content no longer matches its hash',
  broken_link: 'it does not point to the event before it',
  sequence_gap: 'an event is missing or out of order',
};

interface Checked {
  events: AuditEvent[];
  browser: ChainVerification;
  server: AuditVerifyResponse;
}

/**
 * Verifies the audit chain in the browser with Web Crypto — the same code the
 * server uses, run on the raw events — and shows the server's verdict beside
 * it. A demo button changes one event in a local copy to show detection.
 */
export function IntegrityPanel() {
  const requests = useAuditRequests();
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [tampered, setTampered] = useState<{ seq: number; result: ChainVerification } | null>(null);
  const [error, setError] = useState<unknown>(null);

  const verify = async () => {
    setChecking(true);
    setError(null);
    setTampered(null);
    try {
      const [events, server] = await Promise.all([requests.chain(), requests.serverVerdict()]);
      setChecked({ events, browser: await verifyAuditChain(events), server });
    } catch (failure) {
      setChecked(null);
      setError(failure);
    } finally {
      setChecking(false);
    }
  };

  const tamper = async () => {
    if (!checked || checked.events.length === 0) return;
    // Rewrite who did something in one event in the middle, as an attacker might.
    const index = Math.floor(checked.events.length / 2);
    const copy = checked.events.map((event, i) =>
      i === index ? { ...event, actorId: event.actorId === 'u-elif' ? 'u-ada' : 'u-elif' } : event,
    );
    setTampered({ seq: copy[index]?.seq ?? index + 1, result: await verifyAuditChain(copy) });
  };

  return (
    <section
      aria-labelledby="integrity-heading"
      className="border-border bg-surface mb-6 rounded-lg border p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-prose">
          <h2 id="integrity-heading" className="font-semibold">
            Integrity check
          </h2>
          <p className="text-ink-muted mt-1 text-sm">
            Each event stores the SHA-256 hash of the one before it. Your browser downloads the
            whole chain and recomputes every hash, so the result does not rely on the server’s word.
            This makes changes <em>evident</em>; it cannot stop someone with access to the storage
            from rewriting the whole chain.
          </p>
        </div>
        <Button
          variant="primary"
          onClick={() => void verify()}
          disabled={checking}
          className="sm:shrink-0"
        >
          {checking ? 'Verifying…' : checked ? 'Verify again' : 'Verify integrity'}
        </Button>
      </div>

      <div role="status" className="mt-4 empty:mt-0">
        {error !== null && (
          <p className="text-danger flex items-center gap-2 text-sm">
            <AlertIcon className="shrink-0" />
            The chain could not be checked: {errorMessage(error)}
          </p>
        )}
        {checked && <Verdict checked={checked} />}
        {tampered && <TamperResult seq={tampered.seq} result={tampered.result} />}
      </div>

      {checked?.browser.valid && !tampered && (
        <Button size="sm" className="mt-3" onClick={() => void tamper()}>
          Tamper with a local copy
        </Button>
      )}
    </section>
  );
}

function Verdict({ checked }: { checked: Checked }) {
  const { browser, server, events } = checked;
  if (browser.valid) {
    return (
      <div className="border-success/30 bg-success-soft rounded-lg border p-3 text-sm">
        <p className="flex items-center gap-2 font-semibold">
          <CheckIcon className="text-success shrink-0" />
          All {browser.count} events verified in your browser.
        </p>
        <p className="mt-1">
          Latest hash <code className="font-mono text-xs">{shortHash(browser.headHash)}</code>.{' '}
          {server.valid && server.headHash === browser.headHash
            ? 'The server’s own check agrees.'
            : 'The server reports a different result; trust the check made in your browser.'}
        </p>
      </div>
    );
  }
  const event = events[browser.index];
  return (
    <div className="border-danger/30 bg-danger-soft rounded-lg border p-3 text-sm">
      <p className="text-danger flex items-center gap-2 font-semibold">
        <AlertIcon className="shrink-0" />
        The chain is broken at event #{event?.seq ?? browser.index + 1}:{' '}
        {FAILURE_TEXT[browser.reason]}.
      </p>
      <p className="mt-1">Events from there on cannot be trusted.</p>
    </div>
  );
}

function TamperResult({ seq, result }: { seq: number; result: ChainVerification }) {
  return (
    <div className="border-warning/40 bg-warning-soft mt-3 rounded-lg border p-3 text-sm">
      <p className="font-semibold">Demo: event #{seq} was changed in a copy in your browser.</p>
      <p className="mt-1">
        {result.valid
          ? 'The change was not detected.'
          : `Detected at event #${result.index + 1}: ${FAILURE_TEXT[result.reason]}.`}{' '}
        The stored log was not touched; verify again to check it.
      </p>
    </div>
  );
}
