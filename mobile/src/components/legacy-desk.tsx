'use dom';

// Der bisherige Web-Desk (Chart, Chat, Board, Quellen, Simulation) als DOM-Komponente.
// Wird Reiter für Reiter durch native Bildschirme ersetzt; siehe migration-progress.md.
import { useEffect, useRef } from 'react';

import { LEGACY_BODY, LEGACY_CSS, LEGACY_SCRIPT } from '@/legacy/legacy-web.generated';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Desk = require('@/lib/engine.js');

type Props = {
  dataBase: string;
  sym?: string;
  view?: string;
  dom?: import('expo/dom').DOMProps;
};

// "Übersicht" ist nativ (Reiter Heute); im Desk nur die übrigen Ansichten
const EXTRA_CSS = `.tabs a[href="#heute"]{display:none}#appBtn{display:none!important}`;

export default function LegacyDesk({ dataBase, sym, view }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !host.current) return;
    started.current = true;
    const w = window as any;
    w.Desk = Desk;
    w.__DESK_DATA__ = dataBase;
    if (!location.hash || location.hash === '#heute') history.replaceState(null, '', '#' + (view || 'chart'));
    const style = document.createElement('style');
    style.textContent = LEGACY_CSS + EXTRA_CSS;
    document.head.appendChild(style);
    const font = document.createElement('link');
    font.rel = 'stylesheet';
    font.href = 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap';
    document.head.appendChild(font);
    host.current.innerHTML = LEGACY_BODY;
    new Function(LEGACY_SCRIPT)();
  }, [dataBase, view]);

  // Aus "Heute" angetippter Wert: im Desk auswählen und Chart zeigen
  useEffect(() => {
    if (!sym) return;
    let tries = 0;
    const go = () => {
      const pick = document.getElementById('pick') as HTMLSelectElement | null;
      if (pick && [...pick.options].some((o) => o.value === sym)) {
        pick.value = sym;
        pick.dispatchEvent(new Event('change', { bubbles: true }));
        location.hash = view || 'chart';
        window.scrollTo(0, 0);
      } else if (tries++ < 100) setTimeout(go, 150);
    };
    go();
  }, [sym, view]);

  return <div ref={host} />;
}
