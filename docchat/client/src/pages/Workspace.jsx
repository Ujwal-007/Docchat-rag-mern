import { useEffect, useRef, useState } from 'react';
import api, { errMsg } from '../api.js';
import { useAuth } from '../auth.jsx';

const fmtSize = (b) =>
  b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;

// Turns "[1]" markers in an answer into clickable citation chips
function Answer({ text, onCite }) {
  return (
    <p className="answer">
      {text.split(/(\[\d+\])/g).map((part, i) => {
        const m = part.match(/^\[(\d+)\]$/);
        return m ? (
          <button key={i} className="cite" onClick={() => onCite(Number(m[1]))}>{m[1]}</button>
        ) : (
          <span key={i}>{part}</span>
        );
      })}
    </p>
  );
}

export default function Workspace() {
  const { user, logout } = useAuth();
  const [docs, setDocs] = useState([]);
  const [chats, setChats] = useState([]);
  const [active, setActive] = useState(null);
  const [scope, setScope] = useState('');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  const [drawer, setDrawer] = useState(null);
  const [dragging, setDragging] = useState(false);
  const endRef = useRef(null);
  const fileRef = useRef(null);
  const taRef = useRef(null);

  useEffect(() => {
    Promise.all([api.get('/documents'), api.get('/chats')])
      .then(([d, c]) => {
        setDocs(d.data.documents);
        setChats(c.data.chats);
      })
      .catch((e) => setError(errMsg(e)));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [active?.messages?.length, busy]);

  async function uploadFile(file) {
    if (!file) return;
    setUploading(true);
    setError('');
    const fd = new FormData();
    fd.append('file', file);
    try {
      const r = await api.post('/documents', fd);
      setDocs((l) => [r.data.document, ...l]);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setUploading(false);
    }
  }

  async function removeDoc(id) {
    if (!window.confirm('Delete this document and the chats about it?')) return;
    try {
      await api.delete(`/documents/${id}`);
      setDocs((l) => l.filter((d) => d._id !== id));
      setChats((l) => l.filter((c) => c.document !== id));
      if (active?.document === id) setActive(null);
      if (scope === id) setScope('');
    } catch (err) {
      setError(errMsg(err));
    }
  }

  function newChat() {
    setActive(null);
    setDrawer(null);
    setError('');
    setMenu(false);
  }

  async function openChat(id) {
    try {
      const r = await api.get(`/chats/${id}`);
      setActive(r.data.conversation);
      setDrawer(null);
      setError('');
      setMenu(false);
    } catch (err) {
      setError(errMsg(err));
    }
  }

  async function removeChat(id) {
    try {
      await api.delete(`/chats/${id}`);
      setChats((l) => l.filter((c) => c._id !== id));
      if (active?._id === id) setActive(null);
    } catch (err) {
      setError(errMsg(err));
    }
  }

  async function send(e) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setError('');
    setBusy(true);
    setInput('');
    if (taRef.current) taRef.current.style.height = 'auto';
    let conv = active;
    try {
      if (!conv) {
        const c = await api.post('/chats', { documentId: scope || null });
        conv = c.data.conversation;
        setChats((l) => [conv, ...l]);
      }
      setActive({ ...conv, messages: [...conv.messages, { _id: 'pending', role: 'user', content: text }] });
      const r = await api.post(`/chats/${conv._id}/messages`, { content: text });
      setActive(r.data.conversation);
      setChats((l) => l.map((c) => (c._id === conv._id ? { ...c, title: r.data.conversation.title } : c)));
    } catch (err) {
      setError(errMsg(err));
      setInput(text);
      if (conv) setActive(conv);
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) send(e);
  }

  function onInput(e) {
    setInput(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
  }

  const scopeName = active?.document
    ? docs.find((d) => d._id === active.document)?.filename || 'a deleted document'
    : 'All documents';
  const hasMessages = active?.messages?.length > 0;

  return (
    <div className="shell">
      {/* ---------- Sidebar ---------- */}
      <aside className={`rail ${menu ? 'open' : ''}`}>
        <div className="brand"><span className="mark">D</span> DocChat</div>
        <button className="new" onClick={newChat}>＋ New chat</button>

        <div className="rail-scroll">
          <h4>Chats</h4>
          <ul className="list">
            {chats.map((c) => (
              <li key={c._id} className={active?._id === c._id ? 'current' : ''}>
                <button className="row-main" onClick={() => openChat(c._id)}>{c.title}</button>
                <button className="icon" title="Delete chat" onClick={() => removeChat(c._id)}>×</button>
              </li>
            ))}
            {!chats.length && <li className="empty-note">No chats yet</li>}
          </ul>

          <h4>
            Library
            <button className="add" onClick={() => fileRef.current?.click()} disabled={uploading}>
              {uploading ? 'Indexing…' : '＋ Add'}
            </button>
          </h4>
          <ul className="list">
            {docs.map((d) => (
              <li key={d._id}>
                <div className="row-main doc">
                  <span className="file">📄</span>
                  <span className="grow">
                    {d.filename}
                    <small>{fmtSize(d.size)} · {d.chunkCount} passages</small>
                  </span>
                </div>
                <button className="icon" title="Delete document" onClick={() => removeDoc(d._id)}>×</button>
              </li>
            ))}
            {!docs.length && <li className="empty-note">No documents yet</li>}
          </ul>
        </div>

        <div className="me">
          <span className="avatar sm">{user.name?.[0]?.toUpperCase()}</span>
          <span className="grow">{user.name}</span>
          <button className="icon" title="Log out" onClick={logout}>⎋</button>
        </div>
      </aside>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}

      <input ref={fileRef} type="file" accept=".pdf,.txt,.md" hidden onChange={(e) => { uploadFile(e.target.files[0]); e.target.value = ''; }} />

      {/* ---------- Conversation ---------- */}
      <main
        className="stage"
        onDragEnter={(e) => e.dataTransfer?.types?.includes('Files') && setDragging(true)}
        onDragOver={(e) => e.preventDefault()}
      >
        {dragging && (
          <div
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); uploadFile(e.dataTransfer.files[0]); }}
          >
            Drop a PDF, TXT or MD file to add it to your library
          </div>
        )}

        <header className="stage-head">
          <button className="burger" onClick={() => setMenu(true)} aria-label="Open menu">☰</button>
          <span className="title">{active?.title || 'New conversation'}</span>
        </header>

        <div className="scroll">
          <div className="column">
            {!docs.length && !hasMessages && (
              <button className="dropzone" onClick={() => fileRef.current?.click()}>
                <span className="big">📄</span>
                <strong>{uploading ? 'Indexing your document…' : 'Drop a document here, or click to browse'}</strong>
                <span className="muted">PDF, TXT or Markdown · up to 5 MB</span>
              </button>
            )}

            {docs.length > 0 && !hasMessages && (
              <div className="hello">
                <h1>What would you like to know?</h1>
                <p className="muted">
                  Ask about a specific fact, name, number or policy. Answers cite the passages they came from.
                </p>
                <div className="chips">
                  {docs.slice(0, 4).map((d) => <span key={d._id} className="chip">📄 {d.filename}</span>)}
                </div>
              </div>
            )}

            {active?.messages.map((m) =>
              m.role === 'user' ? (
                <div key={m._id} className="turn user"><div className="usermsg">{m.content}</div></div>
              ) : (
                <div key={m._id} className="turn">
                  <span className="avatar">D</span>
                  <div className="body">
                    <Answer text={m.content} onCite={(n) => setDrawer({ sources: m.sources || [], focus: n })} />
                    {m.mode === 'extractive' && (
                      <div className="note">Retrieval-only mode: no AI key is configured, so these are the best-matching sentences.</div>
                    )}
                    {m.sources?.length > 0 && (
                      <button className="src-btn" onClick={() => setDrawer({ sources: m.sources, focus: null })}>
                        View {m.sources.length} sources
                      </button>
                    )}
                  </div>
                </div>
              )
            )}

            {busy && (
              <div className="turn">
                <span className="avatar">D</span>
                <div className="body"><span className="dots"><i /><i /><i /></span></div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>

        <div className="composer-wrap">
          {error && <p className="error">{error}</p>}
          <form className="composer" onSubmit={send}>
            <textarea
              ref={taRef}
              rows={1}
              value={input}
              maxLength={1000}
              placeholder={docs.length ? 'Ask about your documents…' : 'Add a document to start asking'}
              onChange={onInput}
              onKeyDown={onKeyDown}
              disabled={!docs.length}
            />
            <button className="send" disabled={busy || !input.trim() || !docs.length} aria-label="Send">↑</button>
          </form>
          <div className="scope">
            {active ? (
              <span className="muted">Searching: {scopeName}</span>
            ) : (
              <label className="muted">
                Searching:{' '}
                <select value={scope} onChange={(e) => setScope(e.target.value)}>
                  <option value="">All documents</option>
                  {docs.map((d) => <option key={d._id} value={d._id}>{d.filename}</option>)}
                </select>
              </label>
            )}
          </div>
        </div>
      </main>

      {/* ---------- Sources panel ---------- */}
      {drawer && (
        <aside className="drawer">
          <div className="drawer-head">
            <h3>Sources</h3>
            <button className="icon" onClick={() => setDrawer(null)} aria-label="Close">×</button>
          </div>
          <div className="drawer-body">
            {drawer.sources.map((s, i) => (
              <article key={i} className={`source ${drawer.focus === i + 1 ? 'focus' : ''}`}>
                <div className="src-top"><span className="cite static">{i + 1}</span><strong>{s.filename}</strong></div>
                <small className="muted">Part {s.index + 1}</small>
                <p>{s.snippet}…</p>
              </article>
            ))}
            {!drawer.sources.length && <p className="muted">No sources for this message.</p>}
          </div>
        </aside>
      )}
    </div>
  );
}
