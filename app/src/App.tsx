import { useEffect, useLayoutEffect } from 'react';
import { useStore } from './store/store';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { Toaster } from './components/Toast';
import { isFixtureMode } from './data/fixtureMockup';
import { AppRoutes } from './routes';

/** Marks <html> in mockup-fixture mode so tokens.css restores the production colours for the pixel diff. */
function FixtureFlag() {
  const { search } = useLocation();
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-fixture', isFixtureMode(search));
  }, [search]);
  return null;
}

/** A new page starts at the top (the router keeps the old scroll position, so a job page opened mid-list hid its title). */
function ScrollToTop() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo?.(0, 0);
  }, [pathname]);
  return null;
}

/**
 * Stands in for the mail server's scheduler: every minute, send the panel reminders that fell due (24 hours before a
 * round, and 24 hours after it to members without a scorecard). The mockup fixture keeps its data untouched.
 */
function ReminderClock() {
  const { search } = useLocation();
  const fixture = isFixtureMode(search);
  useEffect(() => {
    if (fixture) return;
    const run = () => void useStore.getState().sendDueReminders();
    run();
    const timer = setInterval(run, 60_000);
    return () => clearInterval(timer);
  }, [fixture]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <FixtureFlag />
      <ScrollToTop />
      <ReminderClock />
      <div data-app>
        <AppRoutes />
        <Toaster />
      </div>
    </BrowserRouter>
  );
}
