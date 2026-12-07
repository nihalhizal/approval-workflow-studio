import { cn } from '@client/lib/cn';
import { initials } from '@client/lib/labels';

const PALETTE = [
  'bg-teal-100 text-teal-900',
  'bg-sky-100 text-sky-900',
  'bg-violet-100 text-violet-900',
  'bg-amber-100 text-amber-900',
  'bg-rose-100 text-rose-900',
  'bg-lime-100 text-lime-900',
];

function paletteFor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length] ?? PALETTE[0] ?? '';
}

/** Initials in a coloured circle. Decorative: the name is always shown or labelled nearby. */
export function Avatar({
  id,
  name,
  size = 'md',
}: {
  id: string;
  name: string;
  size?: 'sm' | 'md';
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full font-semibold',
        size === 'sm' ? 'size-6 text-[0.625rem]' : 'size-8 text-xs',
        paletteFor(id),
      )}
    >
      {initials(name)}
    </span>
  );
}
