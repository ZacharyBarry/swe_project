import { useState, type FormEvent } from 'react';
import { Brand } from '../../components/WorkspaceShell';
import { demoDirectory, DEMO_PASSWORD, demoRoleLabels, demoSession, type DemoUser } from './demoAuth';

export function DemoLogin({ signedOut = false }: { signedOut?: boolean } = {}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  function login(event: FormEvent) {
    event.preventDefault();
    try { demoSession.login(email, password); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not sign in.'); }
  }
  return <>
    <header className="masthead"><div className="masthead-inner"><Brand /></div></header>
    <main className="login-layout">
      <div className="login-photo"><img src="/brand/library-pond.webp" alt="UMBC Library Pond in autumn" /></div>
      <section className="login-content">
        {signedOut && <p className="notice" role="status">You’re logged out.</p>}
        <h1>Demo sign in</h1>
        <p className="muted">Use a public demo account for this project.</p>
        <form className="stack" onSubmit={login}>
          <label>Demo email<input type="email" autoComplete="off" required value={email} onChange={event => { setEmail(event.target.value); setError(''); }} /></label>
          <label>Demo password<input type="password" autoComplete="off" required value={password} onChange={event => { setPassword(event.target.value); setError(''); }} /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" className="primary">Sign in</button>
        </form>
        <details className="demo-accounts"><summary>Demo accounts</summary>
          <p>Simulated authentication. These are not Supabase users.</p>
          <p>Password for all accounts <code>{DEMO_PASSWORD}</code></p>
          <ul>{demoDirectory.list().map(account => <li key={account.id}><strong>{demoRoleLabels[account.role]}</strong><br />{account.email}</li>)}</ul>
          <p>Accounts share this tab’s demo projects. Refreshing clears projects. Profile changes are saved in this browser.</p>
        </details>
      </section>
    </main>
  </>;
}

export function DemoUserBar({ user, onLogout }: { user: DemoUser; onLogout: () => void }) {
  return <div className="account">
    <details className="menu"><summary><strong>{user.name.replace(/ \(demo\)$/, '')}</strong><small>{demoRoleLabels[user.role]} · Demo</small></summary><div className="menu-panel">{user.email}</div></details>
    <button type="button" onClick={onLogout}>Log out</button>
  </div>;
}
