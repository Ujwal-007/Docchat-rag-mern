import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { errMsg } from '../api.js';

export default function Auth() {
  const { user, login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const switchTo = (m) => {
    setMode(m);
    setError('');
  };

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') await login(form.email, form.password);
      else await register(form.name, form.email, form.password);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-hero">
        <div className="brand"><span className="mark">D</span> DocChat</div>
        <div>
          <h1>Ask your documents.<br />Get answers with receipts.</h1>
          <ul className="points">
            <li><span>1</span> Upload PDFs, notes or Markdown</li>
            <li><span>2</span> Every answer cites the exact passages it used</li>
            <li><span>3</span> Your files stay private to your account</li>
          </ul>
        </div>
        <p className="fine">Retrieval-augmented generation · React · Express · MongoDB</p>
      </section>

      <section className="auth-side">
        <form className="auth-form" onSubmit={submit}>
          <div className="seg">
            <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => switchTo('login')}>Log in</button>
            <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => switchTo('register')}>Sign up</button>
          </div>
          <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          {mode === 'register' && (
            <label>Name<input value={form.name} onChange={set('name')} required autoComplete="name" /></label>
          )}
          <label>Email<input type="email" value={form.email} onChange={set('email')} required autoComplete="email" /></label>
          <label>
            Password
            <input
              type="password"
              value={form.password}
              onChange={set('password')}
              required
              minLength={mode === 'register' ? 8 : undefined}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
            {mode === 'register' && <small>At least 8 characters</small>}
          </label>
          {error && <p className="error">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>
      </section>
    </div>
  );
}
