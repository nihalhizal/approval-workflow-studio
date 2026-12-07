import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

const AnnounceContext = createContext<(message: string) => void>(() => undefined);

/**
 * One polite live region for status messages that have no visible place of
 * their own, such as "Now acting as …" after switching persona.
 */
export function AnnouncerProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState({ text: '', id: 0 });
  const announce = useCallback((text: string) => {
    // A changing key re-creates the node, so repeating a message is announced again.
    setMessage((previous) => ({ text, id: previous.id + 1 }));
  }, []);
  return (
    <AnnounceContext value={announce}>
      {children}
      <div aria-live="polite" role="status" className="sr-only" data-testid="announcer">
        <span key={message.id}>{message.text}</span>
      </div>
    </AnnounceContext>
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- hook belongs with its provider
export function useAnnounce(): (message: string) => void {
  return useContext(AnnounceContext);
}
