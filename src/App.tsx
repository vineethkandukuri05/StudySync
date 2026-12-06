import * as React from 'react';
import { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, NavLink, useNavigate, Navigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Check,
  Video,
  Users,
  Plus,
  MessageSquare,
  Send,
  X,
  CircleCheck,
  ArrowRight
} from 'lucide-react';
import { io } from 'socket.io-client';
import { cn } from './lib/utils';
import { SUBJECTS, TIME_SLOTS } from './constants';

// --- Shared pieces ---

const EASE = [0.22, 1, 0.36, 1] as const;
const enter = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.4, ease: EASE } };

const btnBase = "inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none";
const btnPrimary = cn(btnBase, "bg-fg text-bg hover:bg-[#0a6772]");
const btnSecondary = cn(btnBase, "bg-raised text-fg border border-line hover:bg-[#e0e8e5]");
const iconBtn = "inline-flex items-center justify-center w-10 h-10 rounded-lg text-fg-2 border border-line bg-raised hover:text-fg hover:bg-[#e0e8e5] transition-colors duration-150";

const slotName = (s: string) => s.split(' (')[0];
const slotHours = (s: string) => s.match(/\((.*)\)/)?.[1].replace(' - ', '–') ?? '';

// Signature: the day split into four study blocks, shared blocks lit in lamp amber.
const DayStrip = ({ lit = [], marked = [], label }: { lit?: string[]; marked?: string[]; label?: string }) => (
  <div className="grid grid-cols-4 gap-1" role="img" aria-label={label ?? `Shared time: ${lit.map(slotName).join(', ') || 'none'}`}>
    {TIME_SLOTS.map(s => {
      const on = lit.includes(s);
      const mine = marked.includes(s);
      return (
        <div key={s} className="flex flex-col gap-2">
          <div className={cn("h-1.5 rounded-full", on ? "bg-accent" : mine ? "bg-fg-3" : "bg-raised")} />
          <span className={cn("text-xs", on ? "text-fg" : "text-fg-3")}>{slotName(s)}</span>
        </div>
      );
    })}
  </div>
);

const Avatar = ({ name }: { name?: string }) => (
  <div className="w-10 h-10 shrink-0 rounded-full bg-raised border border-line flex items-center justify-center text-fg text-sm font-medium">
    {name ? name[0].toUpperCase() : '?'}
  </div>
);

const Navbar = ({ user, onLogout }: { user: any; onLogout: () => void }) => {
  const link = ({ isActive }: { isActive: boolean }) =>
    cn("text-sm transition-colors duration-150", isActive ? "text-fg" : "text-fg-2 hover:text-fg");
  return (
    <nav className="fixed top-0 inset-x-0 z-50 h-16 bg-bg/95 border-b border-line">
      <div className="max-w-6xl h-full mx-auto px-6 flex items-center justify-between">
        <Link to="/" className="text-base font-semibold text-fg">Study Sync</Link>
        <div className="flex items-center gap-6">
          {user ? (
            <>
              <NavLink to="/dashboard" className={link}>Dashboard</NavLink>
              <NavLink to="/profile" className={link}>Profile</NavLink>
              <button onClick={onLogout} className="text-sm text-fg-2 hover:text-fg transition-colors duration-150">Log out</button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={link}>Log in</NavLink>
              <Link to="/register" className={cn(btnPrimary, "h-8 px-3")}>Get started</Link>
            </>
          )}
        </div>
      </div>
    </nav>
  );
};

const AuthLayout = ({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) => (
  <div className="min-h-screen flex items-center justify-center px-6 pt-16">
    <motion.div {...enter} className="w-full max-w-sm bg-card border border-line rounded-2xl p-8">
      <h1 className="font-serif text-3xl leading-tight text-fg mb-2">{title}</h1>
      <p className="text-sm text-fg-2 mb-8">{subtitle}</p>
      {children}
    </motion.div>
  </div>
);

const Input = ({ label, id, ...props }: any) => (
  <div className="mb-4">
    <label htmlFor={id} className="block text-sm text-fg-2 mb-2">{label}</label>
    <input
      id={id}
      {...props}
      className="w-full h-10 bg-raised border border-line rounded-lg px-3 text-sm text-fg placeholder:text-fg-3 focus:outline-none focus:border-accent/60 transition-colors duration-150"
    />
  </div>
);

const Button = ({ children, className, variant = 'primary', ...props }: any) => (
  <button {...props} className={cn(variant === 'primary' ? btnPrimary : btnSecondary, className)}>
    {children}
  </button>
);

const PageTitle = ({ title, subtitle, children }: { title: string; subtitle: string; children?: React.ReactNode }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
    <div>
      <h1 className="font-serif text-4xl leading-tight text-fg mb-2">{title}</h1>
      <p className="text-fg-2">{subtitle}</p>
    </div>
    {children}
  </div>
);

const SectionTitle = ({ title, count }: { title: string; count?: number }) => (
  <div className="flex items-baseline gap-2 mb-4">
    <h2 className="text-lg font-medium text-fg">{title}</h2>
    {count !== undefined && <span className="font-mono text-xs text-fg-3 tabular-nums">{count}</span>}
  </div>
);

const Loading = ({ label }: { label: string }) => (
  <div className="min-h-screen flex items-center justify-center text-sm text-fg-3">{label}</div>
);

// --- Pages ---

// Example students for the home page demo only (labelled as examples on screen).
const S = (i: number) => TIME_SLOTS[i];
const EXAMPLE_STUDENTS = [
  { name: 'Priya Nair', subjects: ['Physics', 'Mathematics'], slots: [S(2), S(3)] },
  { name: 'Lena Brandt', subjects: ['Physics', 'Biology'], slots: [S(1), S(2)] },
  { name: 'Tomás Ruiz', subjects: ['Mathematics', 'Economics'], slots: [S(0), S(1)] },
  { name: 'Kofi Mensah', subjects: ['Computer Science', 'Mathematics'], slots: [S(2)] },
  { name: 'Ana Lima', subjects: ['Literature', 'History'], slots: [S(0), S(2)] }
];

// Same rule as the server: 10 per shared subject, 15 per shared block.
const exampleMatches = (subject: string, mine: string[]) =>
  EXAMPLE_STUDENTS
    .map(s => ({ ...s, shared: s.slots.filter(x => mine.includes(x)) }))
    .filter(s => s.subjects.includes(subject) && s.shared.length > 0)
    .map(s => ({ ...s, score: 10 + s.shared.length * 15 }))
    .sort((a, b) => b.score - a.score);
console.assert(exampleMatches('Physics', [S(2)]).map(m => m.score).join() === '25,25', 'evening physics: two matches at 25');
console.assert(exampleMatches('Physics', [S(2), S(3)])[0].score === 40, 'two shared blocks = 40');

const MatchRow: React.FC<{ name: string; detail: string; slots: string[]; shared: string[]; score: number }> = ({ name, detail, slots, shared, score }) => (
  <div className="grid grid-cols-[40px_1fr_auto] sm:grid-cols-[40px_1fr_140px_auto] gap-3 items-center py-3 border-b border-line last:border-0">
    <Avatar name={name} />
    <div className="min-w-0">
      <p className="text-fg font-medium truncate">{name}</p>
      <p className="text-sm text-fg-2 truncate">{detail}</p>
    </div>
    <div className="hidden sm:grid grid-cols-4 gap-0.5" aria-hidden="true">
      {TIME_SLOTS.map(s => (
        <div key={s} className={cn("h-1.5", shared.includes(s) ? "bg-accent" : slots.includes(s) ? "bg-fg-3" : "bg-raised")} />
      ))}
    </div>
    <span className="font-mono text-sm text-accent tabular-nums w-6 text-right" aria-label={`Score ${score}`}>{score}</span>
  </div>
);

// The moment: pick your hours, watch partners appear and rank.
const TryIt = () => {
  const [mine, setMine] = useState<string[]>([S(2)]);
  const [subject, setSubject] = useState('Physics');
  const results = exampleMatches(subject, mine);
  const toggle = (s: string) => setMine(m => m.includes(s) ? m.filter(x => x !== s) : [...m, s]);

  return (
    <section aria-labelledby="try-title" className="bg-card border border-line rounded-2xl p-6">
      <div className="flex items-baseline justify-between mb-5">
        <h2 id="try-title" className="text-fg font-medium">Try it</h2>
        <span className="text-xs text-fg-3">Example students</span>
      </div>

      <p id="blocks-label" className="text-sm text-fg-2 mb-2">When are you free?</p>
      <div role="group" aria-labelledby="blocks-label" className="grid grid-cols-2 sm:grid-cols-4 gap-1 mb-5">
        {TIME_SLOTS.map(s => {
          const on = mine.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(s)}
              className={cn(
                "h-14 px-3 rounded-lg border text-left flex flex-col justify-center transition-colors duration-150",
                on ? "bg-accent border-accent text-deep" : "bg-raised border-line text-fg-2 hover:text-fg"
              )}
            >
              <span className="text-sm font-medium">{slotName(s)}</span>
              <span className={cn("font-mono text-[11px] tabular-nums", on ? "text-[#c1d0d2]" : "text-fg-3")}>{slotHours(s)}</span>
            </button>
          );
        })}
      </div>

      <label htmlFor="try-subject" className="block text-sm text-fg-2 mb-2">What are you studying?</label>
      <select
        id="try-subject"
        value={subject}
        onChange={e => setSubject(e.target.value)}
        className="w-full h-10 bg-raised border border-line rounded-lg px-3 text-sm text-fg focus:outline-none focus:border-accent/60 mb-4"
      >
        {SUBJECTS.map(s => <option key={s}>{s}</option>)}
      </select>

      <div aria-live="polite" className="border-t border-line min-h-[136px]">
        {mine.length === 0 ? (
          <p className="text-sm text-fg-3 py-4">Pick at least one block to see matches</p>
        ) : results.length === 0 ? (
          <p className="text-sm text-fg-3 py-4">No example student takes {subject} then. Try another block.</p>
        ) : results.map(r => (
          <MatchRow key={r.name} name={r.name} detail={`${subject} · ${r.shared.map(slotName).join(', ')}`} slots={r.slots} shared={r.shared} score={r.score} />
        ))}
      </div>
    </section>
  );
};

const Step = ({ n, title, children, className }: { n: string; title: string; children: React.ReactNode; className?: string }) => (
  <div className={cn("bg-card border border-line rounded-2xl p-6 flex flex-col", className)}>
    <div className="flex items-baseline gap-3 mb-6">
      <span className="font-mono text-xs text-accent tabular-nums">{n}</span>
      <h3 className="text-lg font-medium text-fg">{title}</h3>
    </div>
    <div className="flex-1 flex flex-col justify-end">{children}</div>
  </div>
);

const Tag: React.FC<{ children: React.ReactNode; on?: boolean }> = ({ children, on }) => (
  <span className={cn("inline-flex items-center h-8 px-3 rounded-md border text-sm",
    on ? "border-accent/40 text-fg bg-accent/10" : "border-line text-fg-2 bg-raised")}>
    {children}
  </span>
);

const Landing = () => (
  <div className="min-h-screen pt-16 px-6">
    {/* Hero */}
    <section className="max-w-6xl mx-auto grid lg:grid-cols-[1fr_minmax(0,520px)] gap-12 lg:gap-16 items-center py-16 lg:py-24">
      <motion.div {...enter}>
        <h1 className="font-serif text-5xl md:text-6xl leading-[1.05] tracking-[-0.02em] text-fg text-balance mb-6">
          Find a study partner who's free when you are
        </h1>
        <p className="text-lg leading-8 text-fg-2 max-w-[36rem] mb-8">
          Pick your subjects and the hours you can study. Study Sync shows who shares both, then sets up a call and a chat for your session.
        </p>
        <div className="flex flex-wrap items-center gap-3 mb-10">
          <Link to="/register" className={cn(btnPrimary, "h-12 px-5 text-base")}>Create an account</Link>
          <Link to="/login" className={cn(btnSecondary, "h-12 px-5 text-base")}>Log in</Link>
        </div>
        <dl className="grid grid-cols-3 gap-6 max-w-md border-t border-line pt-6">
          <div><dt className="text-xs text-fg-3 mb-1">Subjects</dt><dd className="font-mono text-2xl text-fg tabular-nums">{SUBJECTS.length}<span className="text-fg-3">+</span></dd></div>
          <div><dt className="text-xs text-fg-3 mb-1">Study blocks a day</dt><dd className="font-mono text-2xl text-fg tabular-nums">{TIME_SLOTS.length}</dd></div>
          <div><dt className="text-xs text-fg-3 mb-1">Points per shared block</dt><dd className="font-mono text-2xl text-accent tabular-nums">15</dd></div>
        </dl>
      </motion.div>
      <motion.div {...enter} transition={{ ...enter.transition, delay: 0.05 }}>
        <TryIt />
      </motion.div>
    </section>

    {/* How it works: three steps, each showing the real UI piece */}
    <section className="max-w-6xl mx-auto py-16 border-t border-line">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <h2 className="font-serif text-4xl leading-tight text-fg max-w-xl text-balance">From your timetable to a study session in three steps</h2>
        <p className="text-fg-2 max-w-sm">More shared subjects and blocks rank a partner higher: 10 for each subject, 15 for each block.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <Step n="01" title="Add what you study and when you're free" className="md:col-span-5">
          <div className="flex flex-wrap gap-2 mb-6">
            <Tag on>Physics</Tag><Tag on>Mathematics</Tag><Tag>Chemistry</Tag><Tag>Biology</Tag>
          </div>
          <DayStrip lit={[S(1), S(2)]} label="Example: free in the afternoon and evening" />
        </Step>

        <Step n="02" title="See who shares both" className="md:col-span-7">
          <div aria-hidden="true">
            <MatchRow name="Lena Brandt" detail="Physics · Afternoon, Evening" slots={[S(1), S(2)]} shared={[S(1), S(2)]} score={40} />
            <MatchRow name="Priya Nair" detail="Physics, Mathematics · Evening" slots={[S(2), S(3)]} shared={[S(2)]} score={35} />
          </div>
        </Step>

        <Step n="03" title="Start a session with a call and a chat" className="md:col-span-12">
          <div className="grid md:grid-cols-2 gap-4" aria-hidden="true">
            <div className="rounded-xl border border-line bg-raised/40 p-4">
              <p className="text-sm text-fg-2">Physics</p>
              <p className="text-lg font-medium text-fg mb-1">Lena Brandt</p>
              <p className="text-sm text-fg-2 mb-4">Evening <span className="font-mono text-xs text-fg-3">16:00–20:00</span></p>
              <div className="flex gap-2">
                <span className={cn(btnPrimary, "flex-1 pointer-events-none")}><Video className="w-4 h-4" strokeWidth={1.5} />Join call</span>
                <span className={cn(iconBtn, "pointer-events-none")}><MessageSquare className="w-[18px] h-[18px]" strokeWidth={1.5} /></span>
              </div>
            </div>
            <div className="rounded-xl border border-line bg-raised/40 p-4 flex flex-col gap-3 justify-end">
              <div className="self-start max-w-[80%] px-3 py-2 rounded-xl rounded-bl-sm bg-raised border border-line text-sm text-fg">Chapter 4 problems first?</div>
              <div className="self-end max-w-[80%] px-3 py-2 rounded-xl rounded-br-sm bg-fg text-bg text-sm">Yes, I'm stuck on 4.7</div>
              <div className="self-start max-w-[80%] px-3 py-2 rounded-xl rounded-bl-sm bg-raised border border-line text-sm text-fg">Joining the call now</div>
            </div>
          </div>
        </Step>
      </div>
    </section>

    {/* Subjects */}
    <section className="max-w-6xl mx-auto py-16 border-t border-line grid md:grid-cols-[1fr_2fr] gap-8 items-start">
      <div>
        <h2 className="font-serif text-3xl leading-tight text-fg mb-2">Pick from the list or add your own</h2>
        <p className="text-fg-2">Any subject you type becomes something you can be matched on.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {SUBJECTS.map(s => <Tag key={s}>{s}</Tag>)}
        <span className="inline-flex items-center gap-1 h-8 px-3 rounded-md border border-dashed border-fg-3/50 text-sm text-fg-3">
          <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />Your subject
        </span>
      </div>
    </section>

    {/* Closing */}
    <section className="max-w-6xl mx-auto py-24 border-t border-line flex flex-col md:flex-row md:items-center justify-between gap-8">
      <div>
        <h2 className="font-serif text-4xl md:text-5xl leading-tight text-fg mb-4 text-balance max-w-2xl">Add your free hours and see who matches</h2>
        <DayStrip lit={[S(2)]} marked={[S(1)]} label="Example day strip" />
      </div>
      <Link to="/register" className={cn(btnPrimary, "h-12 px-6 text-base shrink-0")}>Create an account</Link>
    </section>
  </div>
);

// Google Identity Services button; renders nothing until the server has a GOOGLE_CLIENT_ID
const GoogleButton = ({ onLogin, text }: { onLogin: (user: any, token: string) => void; text: 'signin_with' | 'signup_with' }) => {
  const ref = React.useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    fetch('/api/config').then(r => r.json()).then(c => setClientId(c.googleClientId)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!clientId || !ref.current) return;
    const render = () => {
      const g = (window as any).google;
      g.accounts.id.initialize({
        client_id: clientId,
        callback: async ({ credential }: { credential: string }) => {
          setError('');
          try {
            const res = await fetch('/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential }) });
            const data = await res.json();
            if (!res.ok) return setError(data.message || 'Google sign-in failed');
            onLogin(data.user, data.token);
            navigate('/dashboard');
          } catch {
            setError("Couldn't reach the server. Try again.");
          }
        },
      });
      g.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', text, shape: 'rectangular', width: ref.current!.offsetWidth || 320 });
    };
    if ((window as any).google?.accounts) return render();
    const el = document.createElement('script');
    el.src = 'https://accounts.google.com/gsi/client';
    el.async = true;
    el.onload = render;
    el.onerror = () => setError("Couldn't load Google sign-in.");
    document.head.appendChild(el);
  }, [clientId]);

  if (!clientId) return null;
  return (
    <div className="mb-6">
      <div ref={ref} className="w-full min-h-10" />
      {error && <p role="alert" className="text-negative text-sm mt-3">{error}</p>}
      <div className="flex items-center gap-3 mt-6 text-xs text-fg-3"><span className="h-px flex-1 bg-line" />or with email<span className="h-px flex-1 bg-line" /></div>
    </div>
  );
};

const Login = ({ onLogin }: { onLogin: (user: any, token: string) => void }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      let data;
      const contentType = res.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        data = await res.json();
      } else {
        throw new Error('Server returned non-JSON response');
      }

      if (res.ok) {
        onLogin(data.user, data.token);
        navigate('/dashboard');
      } else {
        setError(data.message || 'Login failed');
      }
    } catch (err) {
      console.error('Login error:', err);
      setError("Couldn't reach the server. Try again.");
    }
  };

  return (
    <AuthLayout title="Log in" subtitle="Use the email you signed up with">
      <GoogleButton onLogin={onLogin} text="signin_with" />
      <form onSubmit={handleSubmit}>
        <Input id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(e: any) => setEmail(e.target.value)} required />
        <Input id="password" label="Password" type="password" autoComplete="current-password" value={password} onChange={(e: any) => setPassword(e.target.value)} required />
        {error && <p role="alert" className="text-negative text-sm mb-4">{error}</p>}
        <Button type="submit" className="w-full mt-2">Log in</Button>
        <p className="text-sm text-fg-2 mt-6">
          No account yet? <Link to="/register" className="text-fg underline underline-offset-4 decoration-line hover:decoration-fg-2">Create one</Link>
        </p>
      </form>
    </AuthLayout>
  );
};

const Register = ({ onLogin }: { onLogin: (user: any, token: string) => void }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password })
      });

      let data;
      const contentType = res.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        data = await res.json();
      } else {
        throw new Error('Server returned non-JSON response');
      }

      if (res.ok) {
        setSuccess(true);
        setTimeout(() => navigate('/login'), 2000);
      } else {
        setError(data.message || 'Registration failed');
      }
    } catch (err) {
      console.error('Register error:', err);
      setError("Couldn't reach the server. Try again.");
    }
  };

  return (
    <AuthLayout title="Create an account" subtitle="Then add your subjects and free hours">
      {success ? (
        <div role="status" className="flex items-start gap-3 py-2">
          <CircleCheck className="w-[18px] h-[18px] text-positive mt-0.5" strokeWidth={1.5} />
          <div>
            <p className="text-fg font-medium">Account created</p>
            <p className="text-sm text-fg-2">Taking you to log in</p>
          </div>
        </div>
      ) : (
        <>
        <GoogleButton onLogin={onLogin} text="signup_with" />
        <form onSubmit={handleSubmit}>
          <Input id="name" label="Name" type="text" autoComplete="name" value={name} onChange={(e: any) => setName(e.target.value)} required />
          <Input id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(e: any) => setEmail(e.target.value)} required />
          <Input id="password" label="Password" type="password" autoComplete="new-password" minLength={6} value={password} onChange={(e: any) => setPassword(e.target.value)} required />
          {error && <p role="alert" className="text-negative text-sm mb-4">{error}</p>}
          <Button type="submit" className="w-full mt-2">Create account</Button>
          <p className="text-sm text-fg-2 mt-6">
            Already have an account? <Link to="/login" className="text-fg underline underline-offset-4 decoration-line hover:decoration-fg-2">Log in</Link>
          </p>
        </form>
        </>
      )}
    </AuthLayout>
  );
};

const CheckRow: React.FC<{ label: string; meta?: string; checked: boolean; onClick: () => void }> = ({ label, meta, checked, onClick }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    onClick={onClick}
    className={cn(
      "w-full h-11 flex items-center gap-3 px-3 rounded-lg text-left transition-colors duration-150",
      checked ? "bg-raised text-fg" : "text-fg-2 hover:bg-raised/60 hover:text-fg"
    )}
  >
    <span className={cn(
      "w-4 h-4 shrink-0 rounded flex items-center justify-center border transition-colors duration-150",
      checked ? "bg-accent border-accent" : "border-fg-3"
    )}>
      {checked && <Check className="w-3 h-3 text-deep" strokeWidth={2.5} />}
    </span>
    <span className="flex-1 text-sm">{label}</span>
    {meta && <span className="font-mono text-xs text-fg-3 tabular-nums">{meta}</span>}
  </button>
);

const Profile = () => {
  const [subjects, setSubjects] = useState<string[]>([]);
  const [timeSlots, setTimeSlots] = useState<string[]>([]);
  const [customSubject, setCustomSubject] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('study_sync_token');
    const headers: any = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    fetch('/api/profile', { headers })
      .then(res => res.json())
      .then(data => {
        setSubjects(data.subjects || []);
        setTimeSlots(data.time_slots || []);
        setLoading(false);
      });
  }, []);

  const toggleItem = (item: string, list: string[], setList: any) => {
    if (list.includes(item)) {
      setList(list.filter(i => i !== item));
    } else {
      setList([...list, item]);
    }
  };

  const addCustomSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (customSubject.trim() && !subjects.includes(customSubject.trim())) {
      setSubjects([...subjects, customSubject.trim()]);
      setCustomSubject('');
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    const token = localStorage.getItem('study_sync_token');
    const headers: any = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers,
        body: JSON.stringify({ subjects, time_slots: timeSlots })
      });
      if (res.ok) {
        setMessage({ ok: true, text: 'Profile saved' });
        setTimeout(() => setMessage(null), 3000);
      } else {
        setMessage({ ok: false, text: "Couldn't save your profile" });
      }
    } catch (err) {
      console.error(err);
      setMessage({ ok: false, text: "Couldn't reach the server" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading label="Loading profile" />;

  const customSubjects = subjects.filter(s => !SUBJECTS.includes(s));

  return (
    <div className="min-h-screen pt-16 px-6 pb-24">
      <motion.div {...enter} className="max-w-6xl mx-auto pt-16">
        <PageTitle title="Your profile" subtitle="What you study and when you're free decides who you're matched with">
          <div className="flex items-center gap-4">
            <AnimatePresence>
              {message && (
                <motion.p
                  role="status"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className={cn("text-sm", message.ok ? "text-positive" : "text-negative")}
                >
                  {message.text}
                </motion.p>
              )}
            </AnimatePresence>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? 'Saving' : 'Save changes'}
            </Button>
          </div>
        </PageTitle>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <section className="bg-card border border-line rounded-2xl p-6">
            <SectionTitle title="Subjects" count={subjects.length} />
            <div className="flex flex-col gap-1">
              {[...SUBJECTS, ...customSubjects].map(subject => (
                <CheckRow
                  key={subject}
                  label={subject}
                  checked={subjects.includes(subject)}
                  onClick={() => toggleItem(subject, subjects, setSubjects)}
                />
              ))}
            </div>
            <form onSubmit={addCustomSubject} className="flex gap-2 mt-4">
              <label htmlFor="custom-subject" className="sr-only">Add a subject</label>
              <input
                id="custom-subject"
                type="text"
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                placeholder="Add a subject"
                className="flex-1 h-10 bg-raised border border-line rounded-lg px-3 text-sm text-fg placeholder:text-fg-3 focus:outline-none focus:border-accent/60 transition-colors duration-150"
              />
              <button type="submit" className={iconBtn} aria-label="Add subject">
                <Plus className="w-[18px] h-[18px]" strokeWidth={1.5} />
              </button>
            </form>
          </section>

          <section className="bg-card border border-line rounded-2xl p-6 self-start">
            <SectionTitle title="Free hours" count={timeSlots.length} />
            <div className="mb-6 px-3">
              <DayStrip lit={timeSlots} label={`Free: ${timeSlots.map(slotName).join(', ') || 'none'}`} />
            </div>
            <div className="flex flex-col gap-1">
              {TIME_SLOTS.map(slot => (
                <CheckRow
                  key={slot}
                  label={slotName(slot)}
                  meta={slotHours(slot)}
                  checked={timeSlots.includes(slot)}
                  onClick={() => toggleItem(slot, timeSlots, setTimeSlots)}
                />
              ))}
            </div>
          </section>
        </div>
      </motion.div>
    </div>
  );
};

class ErrorBoundary extends React.Component<any, any> {
  state = { hasError: false };
  constructor(props: any) {
    super(props);
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="bg-card border border-line rounded-2xl p-8 max-w-sm">
            <h2 className="font-serif text-3xl text-fg mb-2">Something went wrong</h2>
            <p className="text-fg-2 mb-8">
              The page hit an error, often a dropped connection. Reloading usually fixes it.
            </p>
            <button onClick={() => window.location.reload()} className={cn(btnPrimary, "w-full")}>
              Reload
            </button>
          </div>
        </div>
      );
    }

    return (this as any).props.children;
  }
}

const Chat = ({ sessionId, user, onClose }: { sessionId: string; user: any; onClose: () => void }) => {
  const [messages, setMessages] = useState<any[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [socket, setSocket] = useState<any>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    let newSocket: any;
    try {
      newSocket = io();
      setSocket(newSocket);

      newSocket.emit('join_session', sessionId);

      newSocket.on('receive_message', (message: any) => {
        setMessages(prev => Array.isArray(prev) ? [...prev, message] : [message]);
      });
    } catch (err) {
      console.error('Socket initialization error:', err);
    }

    // Fetch history
    const token = localStorage.getItem('study_sync_token');
    const headers: any = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    fetch(`/api/chat/${sessionId}`, { headers })
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) {
          setMessages(data);
        } else {
          console.error('Invalid chat history data:', data);
          setMessages([]);
        }
      })
      .catch(err => {
        console.error('Chat history error:', err);
        setMessages([]);
      });

    return () => {
      if (newSocket) newSocket.disconnect();
    };
  }, [sessionId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !socket || !user) return;

    socket.emit('send_message', {
      sessionId,
      userId: user.id,
      userName: user.name || 'Unknown',
      content: newMessage
    });

    setNewMessage('');
  };

  return (
    <motion.div
      role="dialog"
      aria-label="Session chat"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.2, ease: EASE }}
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[360px] h-[500px] max-h-[calc(100vh-96px)] bg-card border border-line rounded-2xl shadow-[0_16px_48px_rgba(6,82,92,0.18)] z-[100] flex flex-col overflow-hidden"
    >
      <div className="h-14 px-4 border-b border-line flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <h3 className="text-fg font-medium">Session chat</h3>
          <span className="w-1.5 h-1.5 rounded-full bg-positive" aria-hidden="true" />
          <span className="text-xs text-fg-3">Live</span>
        </div>
        <button onClick={onClose} className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-fg-2 hover:text-fg hover:bg-raised transition-colors duration-150" aria-label="Close chat">
          <X className="w-[18px] h-[18px]" strokeWidth={1.5} />
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        {Array.isArray(messages) && messages.length === 0 && (
          <p className="m-auto text-sm text-fg-3">No messages yet</p>
        )}
        {Array.isArray(messages) && messages.map((msg, i) => {
          const mine = msg.userId === user?.id;
          return (
            <div key={i} className={cn("flex flex-col gap-1", mine ? "items-end" : "items-start")}>
              <div className={cn(
                "max-w-[85%] px-3 py-2 rounded-xl text-sm leading-5 break-words",
                mine ? "bg-fg text-bg rounded-br-sm" : "bg-raised text-fg border border-line rounded-bl-sm"
              )}>
                {msg.content}
              </div>
              <span className="text-xs text-fg-3 px-1 tabular-nums">
                {mine ? 'You' : msg.userName} · {new Date(msg.created_at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          );
        })}
      </div>

      <form onSubmit={handleSend} className="p-3 border-t border-line flex gap-2 shrink-0">
        <label htmlFor="chat-input" className="sr-only">Message</label>
        <input
          id="chat-input"
          type="text"
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder="Message"
          className="flex-1 h-10 bg-raised border border-line rounded-lg px-3 text-sm text-fg placeholder:text-fg-3 focus:outline-none focus:border-accent/60 transition-colors duration-150"
        />
        <button type="submit" disabled={!newMessage.trim()} className={cn(btnPrimary, "w-10 px-0")} aria-label="Send">
          <Send className="w-4 h-4" strokeWidth={1.5} />
        </button>
      </form>
    </motion.div>
  );
};

const Dashboard = ({ user }: { user: any }) => {
  const [matches, setMatches] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeChat, setActiveChat] = useState<string | null>(null);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    const token = localStorage.getItem('study_sync_token');
    const headers: any = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const [matchesRes, sessionsRes] = await Promise.all([
        fetch('/api/matches', { headers }),
        fetch('/api/sessions', { headers })
      ]);

      if (!matchesRes.ok) {
        const errData = await matchesRes.json().catch(() => ({}));
        throw new Error(`Matches error: ${errData.message || matchesRes.statusText}`);
      }
      if (!sessionsRes.ok) {
        const errData = await sessionsRes.json().catch(() => ({}));
        throw new Error(`Sessions error: ${errData.message || sessionsRes.statusText}`);
      }

      const matchesData = await matchesRes.json();
      const sessionsData = await sessionsRes.json();

      setMatches(Array.isArray(matchesData) ? matchesData : []);
      setSessions(Array.isArray(sessionsData) ? sessionsData : []);
    } catch (err: any) {
      console.error('Dashboard fetch error:', err);
      setError(err.message || 'Could not load your dashboard. Try again later.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const startSession = async (partner: any) => {
    const subject = partner.commonSubjects[0];
    const timeSlot = partner.commonSlots[0];

    const token = localStorage.getItem('study_sync_token');
    const headers: any = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch('/api/session/create', {
        method: 'POST',
        headers,
        body: JSON.stringify({ partnerId: partner.id, subject, timeSlot })
      });
      if (res.ok) {
        fetchData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const deleteSession = async (sessionId: string) => {
    const token = localStorage.getItem('study_sync_token');
    const headers: any = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch(`/api/session/${sessionId}`, {
        method: 'DELETE',
        headers
      });
      if (res.ok) {
        setSessions(sessions.filter(s => s.id !== sessionId));
      }
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) return <Loading label="Finding partners" />;

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center gap-6">
        <p className="text-fg-2">{error}</p>
        <Button onClick={fetchData} variant="secondary">Try again</Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen pt-16 px-6 pb-24">
      <motion.div {...enter} className="max-w-6xl mx-auto pt-16">
        <PageTitle title="Dashboard" subtitle="Students who share a subject and a free block with you" />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <section className="lg:col-span-8">
            <SectionTitle title="Suggested partners" count={matches.length} />

            {!Array.isArray(matches) || matches.length === 0 ? (
              <div className="bg-card border border-line rounded-2xl p-8">
                <p className="text-fg font-medium mb-2">No matches yet</p>
                <p className="text-fg-2 mb-6 max-w-md">Matches appear when another student shares a subject and a free block with you. Adding more of either widens the pool.</p>
                <Link to="/profile" className={btnSecondary}>
                  Edit profile <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {matches.map(match => (
                  <article key={match.id} className="bg-card border border-line rounded-2xl p-6">
                    <div className="flex flex-col md:flex-row md:items-start gap-6">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3 mb-4">
                          <Avatar name={match.name} />
                          <div className="flex-1 min-w-0">
                            <h3 className="text-fg font-medium truncate">{match.name || 'Student'}</h3>
                            <p className="text-sm text-fg-2 truncate">
                              {Array.isArray(match.commonSubjects) ? match.commonSubjects.join(', ') : ''}
                            </p>
                          </div>
                          <span className="text-xs text-fg-3" title="10 per shared subject, 15 per shared block">
                            Score <span className="font-mono text-sm text-accent tabular-nums">{match.score || 0}</span>
                          </span>
                        </div>
                        <DayStrip lit={Array.isArray(match.commonSlots) ? match.commonSlots : []} />
                      </div>
                      <Button onClick={() => startSession(match)} className="md:mt-0 shrink-0">
                        Start session
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="lg:col-span-4">
            <SectionTitle title="Active sessions" count={sessions.length} />

            <div className="flex flex-col gap-3">
              {!Array.isArray(sessions) || sessions.length === 0 ? (
                <div className="bg-card border border-line rounded-2xl p-6">
                  <p className="text-sm text-fg-3">No active sessions</p>
                </div>
              ) : (
                sessions.map(session => (
                  <article key={session.id} className="bg-card border border-line rounded-2xl p-5">
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div className="min-w-0">
                        <p className="text-sm text-fg-2 truncate">{session.subject || 'Study session'}</p>
                        <h3 className="text-lg font-medium text-fg truncate">
                          {Array.isArray(session.participants) ? session.participants.join(' & ') : 'Study partner'}
                        </h3>
                      </div>
                      <span className="font-mono text-xs text-fg-3 tabular-nums pt-1 shrink-0">
                        {session.createdAt ? new Date(session.createdAt).toLocaleDateString([], { day: 'numeric', month: 'short' }) : ''}
                      </span>
                    </div>
                    {session.timeSlot && (
                      <p className="text-sm text-fg-2 mb-4">
                        {slotName(session.timeSlot)} <span className="font-mono text-xs text-fg-3 tabular-nums">{slotHours(session.timeSlot)}</span>
                      </p>
                    )}
                    <div className="flex gap-2">
                      <a href={session.meetingLink} target="_blank" rel="noopener noreferrer" className={cn(btnPrimary, "flex-1")}>
                        <Video className="w-4 h-4" strokeWidth={1.5} />
                        Join call
                      </a>
                      <button onClick={() => setActiveChat(session.id)} className={iconBtn} aria-label="Open chat" title="Open chat">
                        <MessageSquare className="w-[18px] h-[18px]" strokeWidth={1.5} />
                      </button>
                      <button onClick={() => deleteSession(session.id)} className={iconBtn} aria-label="Mark session complete" title="Mark complete">
                        <Check className="w-[18px] h-[18px]" strokeWidth={1.5} />
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
      </motion.div>
      <AnimatePresence>
        {activeChat && (
          <Chat
            sessionId={activeChat}
            user={user}
            onClose={() => setActiveChat(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      const token = localStorage.getItem('study_sync_token');
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const res = await fetch('/api/profile', {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          setUser(data);
        } else {
          localStorage.removeItem('study_sync_token');
        }
      } catch (err) {
        console.error('Auth check failed:', err);
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, []);

  const handleLogin = (userData: any, token: string) => {
    setUser(userData);
    localStorage.setItem('study_sync_token', token);
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/logout', { method: 'POST' });
    } catch (err) {
      console.error('Logout error:', err);
    }
    setUser(null);
    localStorage.removeItem('study_sync_token');
  };

  if (loading) return <Loading label="Loading" />;

  return (
    <ErrorBoundary>
      <Router>
        <div className="min-h-screen bg-bg">
          <Navbar user={user} onLogout={handleLogout} />
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={user ? <Navigate to="/dashboard" /> : <Login onLogin={handleLogin} />} />
            <Route path="/register" element={user ? <Navigate to="/dashboard" /> : <Register onLogin={handleLogin} />} />
            <Route path="/profile" element={user ? <Profile /> : <Navigate to="/login" />} />
            <Route path="/dashboard" element={user ? <Dashboard user={user} /> : <Navigate to="/login" />} />
          </Routes>
        </div>
      </Router>
    </ErrorBoundary>
  );
}
