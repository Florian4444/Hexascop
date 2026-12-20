import { Delete, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { verifyPin } from '../lib/security';

export function Onboarding({ onDone }: { onDone: (name: string, demo: boolean) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (demo: boolean) => { setBusy(true); await onDone(name.trim(), demo); };
  return (
    <div className="fullscreen">
      <div className="onboard">
        <span className="brand-mark"><Sparkles size={26} /></span>
        <h1>Bienvenue dans <span className="gradient-text">Life OS</span></h1>
        <p className="muted">Votre tableau de bord personnel pour piloter journées, objectifs, habitudes et équilibre.</p>
        <input className="input" style={{ maxWidth: 320, textAlign: 'center' }} placeholder="Votre prénom" value={name} autoFocus
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go(false); }} aria-label="Votre prénom" />
        <div className="choice">
          <button disabled={busy} onClick={() => go(false)}>
            <strong>Commencer</strong>
            <span className="small muted">Une base vide, prête pour vos propres données.</span>
          </button>
          <button disabled={busy} onClick={() => go(true)}>
            <strong>Explorer avec un exemple</strong>
            <span className="small muted">Six semaines de données fictives, effaçables en un clic.</span>
          </button>
        </div>
        <p className="tiny faint row" style={{ justifyContent: 'center' }}><ShieldCheck size={14} />Vos données restent sur cet appareil. Aucun compte, aucun envoi.</p>
      </div>
    </div>
  );
}

export function LockScreen({ salt, hash, onUnlock }: { salt: string; hash: string; onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (p: string) => {
    setBusy(true);
    const ok = await verifyPin(p, salt, hash);
    setBusy(false);
    if (ok) onUnlock();
    else { setErr(true); setPin(''); setTimeout(() => setErr(false), 400); }
  };
  const press = (d: string) => {
    if (busy) return;
    const p = (pin + d).slice(0, 8);
    setPin(p);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
      if (e.key === 'Enter' && pin.length >= 4) submit(pin);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className="fullscreen">
      <div className="onboard">
        <span className="brand-mark"><Lock size={24} /></span>
        <h1 style={{ fontSize: 22 }}>Life OS est verrouillé</h1>
        <p className="muted small">Saisissez votre code, puis Entrée.</p>
        <div className={`pin-dots ${err ? 'shake' : ''}`} aria-live="polite" aria-label={`${pin.length} chiffres saisis`}>
          {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}
        </div>
        <div className="pin-pad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} onClick={() => press(d)}>{d}</button>)}
          <button onClick={() => setPin((p) => p.slice(0, -1))} aria-label="Effacer"><Delete size={20} /></button>
          <button onClick={() => press('0')}>0</button>
          <button onClick={() => pin.length >= 4 && submit(pin)} disabled={pin.length < 4} aria-label="Valider" style={{ fontSize: 14 }}>OK</button>
        </div>
      </div>
    </div>
  );
}
