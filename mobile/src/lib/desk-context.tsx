import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { loadDesk, type DeskData } from './data';
import { evaluate, type Row } from './desk';

type State = {
  data: DeskData | null;
  rows: Row[];
  source: 'netz' | 'speicher' | null;
  error: string | null;
  loading: boolean;
  refresh: () => Promise<void>;
};

const Ctx = createContext<State | null>(null);

/** Lädt die Tagesdaten einmal für alle Reiter; Ziehen zum Aktualisieren lädt neu. */
export function DeskProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<DeskData | null>(null);
  const [source, setSource] = useState<State['source']>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const apply = useCallback((p: Promise<Awaited<ReturnType<typeof loadDesk>>>) =>
    p
      .then((r) => {
        setData(r.data);
        setSource(r.source);
        setError(r.error ?? null);
      })
      .catch((e: Error) => setError(e.message || 'Laden fehlgeschlagen'))
      .finally(() => setLoading(false)), []);

  // Erster Abruf beim Start (Zustände werden erst nach dem Laden gesetzt)
  useEffect(() => {
    apply(loadDesk());
  }, [apply]);

  const refresh = useCallback(async () => {
    setLoading(true);
    await apply(loadDesk());
  }, [apply]);

  const rows = useMemo(() => (data ? evaluate(data) : []), [data]);
  const value = useMemo(() => ({ data, rows, source, error, loading, refresh }), [data, rows, source, error, loading, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDesk() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDesk außerhalb von DeskProvider');
  return v;
}
