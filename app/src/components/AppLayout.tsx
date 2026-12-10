import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useApplyTheme } from './ThemeToggle';
import { useLocation } from 'react-router-dom';
import { isFixtureMode } from '../data/fixtureMockup';
import { useAiQueue } from '../features/pipeline/useAiQueue';
import { useT } from '../i18n/i18n';
import { useCan } from '../store/session';
import { AiButton } from './AiButton';
import { Header, type Back } from './Header';
import { Sidebar } from './Sidebar';

type Props = {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  /** A round back arrow left of the title, for child pages such as editors. */
  back?: Back;
  /** The page renders its own header inside `children` (e.g. the candidate profile breadcrumb). */
  bare?: boolean;
  /** Pinned under the scrolling content, e.g. a form's Save bar. */
  footer?: ReactNode;
  children: ReactNode;
};

const MAIN_ID = 'main-content';

/** Height of the pinned footer (Save bar), so the floating AI button can sit above it instead of beside Save. */
function useHeight(el: HTMLElement | null): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    if (!el) return setH(0);
    setH(el.offsetHeight);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return h;
}

export function AppLayout({ title, subtitle, actions, back, bare, footer, children }: Props) {
  useAiQueue();
  useApplyTheme();
  const t = useT();
  const { pathname } = useLocation();
  const fixture = isFixtureMode();
  const mainRef = useRef<HTMLElement>(null);
  const [footerEl, setFooterEl] = useState<HTMLDivElement | null>(null);
  const footerH = useHeight(footerEl);
  // The static mockup only shows the floating AI button on the candidate screens.
  // AI Search is a Talent Pool tool: roles without pool access would only land on "No access".
  const canPool = useCan()('pool');
  const showAi = canPool && (!fixture || pathname.startsWith('/candidates'));
  const skip = (e: MouseEvent) => {
    // Focus the content directly: a bare "#main-content" would be routed as a location change.
    e.preventDefault();
    mainRef.current?.focus();
  };
  return (
    <div className="flex h-screen overflow-hidden bg-background-light dark:bg-dark-canvas">
      {/* First stop for keyboard users: jump past the sidebar and header (visible only when focused). */}
      <a
        href={`#${MAIN_ID}`}
        onClick={skip}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-white focus:text-slate-900 focus:shadow-lg focus:ring-2 focus:ring-primary focus:text-sm focus:font-semibold"
      >
        {t('app.skipToContent')}
      </a>
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        {!bare && <Header title={title} subtitle={subtitle} actions={actions} back={back} />}
        {/* App mode: room under the last box so the floating AI button never covers a row's actions at the end
            (40px button + 12px gap; with the page's own 32px). */}
        <main
          id={MAIN_ID}
          ref={mainRef}
          tabIndex={-1}
          className={`flex-1 overflow-y-auto custom-scrollbar focus:outline-none ${showAi && !fixture && !footer ? 'pb-[36px]' : ''}`}
        >
          {children}
        </main>
        {footer && <div ref={setFooterEl} className="shrink-0">{footer}</div>}
      </div>
      {showAi && <AiButton search={fixture ? '?fixture=mockup' : ''} bottom={!fixture && footer && footerH ? footerH + 12 : undefined} />}
    </div>
  );
}
