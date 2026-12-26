import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
export type Role = 'reader' | 'admin';
const tokenKey = 'cws-access-token';
const originalFetch = window.fetch.bind(window);

// Attach credentials only to this application's API.
window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.origin);
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/') || url.pathname === '/api/login') {
    return originalFetch(input, init);
  }
  const token = sessionStorage.getItem(tokenKey);
  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  if (token) headers.set('Authorization', 'Bearer ' + token);
  const response = await originalFetch(input, { ...init, headers });
  if (response.status === 401 && token) {
    sessionStorage.removeItem(tokenKey);
    window.dispatchEvent(new Event('cws-signout'));
  }
  return response;
};

export function AuthGate({ children }: { children: (role: Role, signOut: () => void) => ReactNode }) {
  const [role, setRole] = useState<Role | null>(null);
  const [checking, setChecking] = useState(Boolean(sessionStorage.getItem(tokenKey)));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  function signOut() { sessionStorage.removeItem(tokenKey); setRole(null); }
  useEffect(() => {
    const clear = () => { setRole(null); setChecking(false); };
    window.addEventListener('cws-signout', clear);
    if (sessionStorage.getItem(tokenKey)) {
      fetch('/api/session').then(async r => {
        if (!r.ok) { signOut(); return; }
        const session = await r.json();
        setRole(session.role);
      }).catch(() => signOut()).finally(() => setChecking(false));
    }
    return () => window.removeEventListener('cws-signout', clear);
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: data.get('email'), password: data.get('password'), role: data.get('role') }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Sign in failed.');
      sessionStorage.setItem(tokenKey, result.access_token);
      setRole(result.role);
    } catch (e) { setError(e instanceof Error ? e.message : 'Sign in failed.'); }
    finally { setBusy(false); }
  }
  if (checking) return <p className="p-8">Checking session…</p>;
  if (role) return children(role, signOut);
  return <main className="min-h-screen flex items-center justify-center p-6">
    <form onSubmit={submit} className="w-full max-w-sm bg-white rounded-lg border border-slate-200 p-6 space-y-4">
      <img src="/cws-logo.png" alt="CWS" className="w-14 h-14" />
      <h1 className="text-2xl font-bold text-teal-800">Sign in to CWS Finder</h1>
      <label className="block">Sign in as
        <select name="role" defaultValue="reader" required className="block w-full border rounded p-2 bg-white">
          <option value="reader">User</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      <label className="block">Email<input name="email" type="email" autoComplete="username" required className="block w-full border rounded p-2" /></label>
      <label className="block">Password<input name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required className="block w-full border rounded p-2" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showPassword} onChange={e => setShowPassword(e.target.checked)} /> Show password</label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button disabled={busy} className="bg-teal-800 text-white rounded px-4 py-2">{busy ? 'Signing in…' : 'Sign in'}</button>
      <p className="text-xs text-slate-600">Contact your CWS administrator for an account.</p>
    </form>
  </main>;
}
