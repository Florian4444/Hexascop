import { Database, Sparkles } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { HashRouter, Link, Route, Routes } from 'react-router-dom';
import { loadDemo } from './db/demo';
import { CommandPalette, EditorProvider, MobileNav, SearchCtx, Sidebar, useEditors } from './components/layout';
import { ToastProvider } from './components/ui';
import { Onboarding, LockScreen } from './components/gate';
import { checkReminders } from './lib/notifications';
import { requestPersistence } from './lib/security';
import { setPrefs, usePrefs } from './lib/settings';
import Dashboard from './pages/Dashboard';
import Today from './pages/Today';

// Pages secondaires chargées à la demande : démarrage plus rapide.
const CalendarPage = lazy(() => import('./pages/Calendar'));
const Goals = lazy(() => import('./pages/Goals'));
const Habits = lazy(() => import('./pages/Habits'));
const Health = lazy(() => import('./pages/Health'));
const Growth = lazy(() => import('./pages/Growth'));
const Journal = lazy(() => import('./pages/Journal'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Coach = lazy(() => import('./pages/Coach'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const HistoryPage = lazy(() => import('./pages/History'));

export default function App() {
  return (
    <HashRouter>
      <ToastProvider>
        <EditorProvider>
          <Shell />
        </EditorProvider>
      </ToastProvider>
    </HashRouter>
  );
}

function Shell() {
  const prefs = usePrefs();
  const { open } = useEditors();
  const [palette, setPalette] = useState(false);
  const [locked, setLocked] = useState(true);
  const lastActivity = useRef(Date.now());

  // Thème appliqué à la racine (le sombre est la valeur par défaut avant lecture des préférences).
  useEffect(() => {
    document.documentElement.dataset.theme = prefs?.theme ?? 'dark';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', prefs?.theme === 'light' ? '#f3f4fa' : '#070a13');
  }, [prefs?.theme]);

  // Raccourcis clavier globaux.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((v) => !v); }
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) || (e.target as HTMLElement).isContentEditable;
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === 'n' && !document.querySelector('.overlay')) { e.preventDefault(); open({ kind: 'task' }); }
      if (!typing && e.key === '/' && !document.querySelector('.overlay')) { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Rappels : vérification régulière tant que l'application est ouverte.
  useEffect(() => {
    checkReminders();
    const id = setInterval(checkReminders, 30000);
    return () => clearInterval(id);
  }, []);

  // Verrouillage automatique après inactivité.
  const lockOn = !!prefs?.lock.enabled && !!prefs.lock.hash;
  useEffect(() => {
    if (!lockOn) return;
    const bump = () => { lastActivity.current = Date.now(); };
    const evts = ['pointerdown', 'keydown', 'scroll'];
    evts.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const id = setInterval(() => {
      if (Date.now() - lastActivity.current > (prefs!.lock.autoLockMin || 10) * 60000) setLocked(true);
    }, 15000);
    return () => { evts.forEach((e) => window.removeEventListener(e, bump)); clearInterval(id); };
  }, [lockOn, prefs]);

  const openSearch = useCallback(() => setPalette(true), []);

  if (!prefs) return null;
  if (!prefs.onboarded) {
    return (
      <Onboarding onDone={async (name, demo) => {
        if (demo) await loadDemo();
        await setPrefs({ name, onboarded: true, demo });
        requestPersistence();
      }} />
    );
  }
  if (lockOn && locked) return <LockScreen salt={prefs.lock.salt!} hash={prefs.lock.hash!} onUnlock={() => { lastActivity.current = Date.now(); setLocked(false); }} />;

  return (
    <SearchCtx.Provider value={openSearch}>
      <div className="app">
        <Sidebar onSearch={openSearch} onLock={() => setLocked(true)} canLock={lockOn} />
        <main className="main">
          {prefs.demo && (
            <div className="content">
              <div className="demo-banner mt-16" role="note">
                <Database size={16} />
                <span className="grow">Vous explorez des <strong>données d'exemple</strong><span className="long">. Elles n'ont rien à voir avec vous et s'effacent en un clic</span>.</span>
                <Link className="btn sm" to="/settings#data">Effacer et commencer</Link>
              </div>
            </div>
          )}
          <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/today" element={<Today />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/goals" element={<Goals />} />
            <Route path="/habits" element={<Habits />} />
            <Route path="/health" element={<Health />} />
            <Route path="/growth" element={<Growth />} />
            <Route path="/journal" element={<Journal />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/coach" element={<Coach />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="*" element={<div className="content empty mt-24"><Sparkles /><strong>Page introuvable</strong><Link className="btn" to="/">Retour au tableau de bord</Link></div>} />
          </Routes>
          </Suspense>
        </main>
        <MobileNav />
        {palette && <CommandPalette onClose={() => setPalette(false)} />}
      </div>
    </SearchCtx.Provider>
  );
}
