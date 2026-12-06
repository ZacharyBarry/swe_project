import { useState, type FormEvent } from 'react';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, demoRoleLabels, demoSession, type DemoUser } from './demoAuth';

export function DemoLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  function login(event: FormEvent) {
    event.preventDefault();
    try { demoSession.login(email, password); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not log in to the demo.'); }
  }
  return <section className="demo-login">
    <h1>Local demo login</h1>
    <p>Simulated authentication for CMSC 447 testing. These public accounts are not Supabase users and provide no production security.</p>
    <form onSubmit={login}>
      <label>Demo email<input type="email" autoComplete="off" required value={email} onChange={event => setEmail(event.target.value)} /></label>
      <label>Demo password<input type="password" autoComplete="off" required value={password} onChange={event => setPassword(event.target.value)} /></label>
      <button type="submit">Log in to demo</button>
      {error && <p role="alert">{error}</p>}
    </form>
    <h2>Public test accounts</h2>
    <p>Password for every account: <code>{DEMO_PASSWORD}</code></p>
    <table><thead><tr><th>Email</th><th>Role</th></tr></thead><tbody>
      {DEMO_ACCOUNTS.map(account => <tr key={account.id}><td>{account.email}</td><td>{demoRoleLabels[account.role]}</td></tr>)}
    </tbody></table>
    <p>All test accounts share this tab's demo projects. Logging out keeps temporary data for the next test account; refreshing clears it.</p>
  </section>;
}

export function DemoUserBar({ user, onLogout }: { user: DemoUser; onLogout: () => void }) {
  return <aside className="demo-user-bar" aria-label="Simulated demo session">
    <span><strong>{demoRoleLabels[user.role]}</strong> · {user.email} · Simulated login</span>
    <button type="button" onClick={onLogout}>Log out / Switch account</button>
  </aside>;
}
