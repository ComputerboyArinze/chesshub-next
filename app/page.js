'use client';
import { useEffect, useState } from 'react';
import { db } from '../lib/supabase';

const kinds = { brilliant: '!! Brilliant', good: '! Good move', blunder: '?? Blunder' };
const tabs = ['all', 'openings', 'memes', 'gallery'];
const imageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const maxImageBytes = 5 * 1024 * 1024;

export default function Home() {
  const [user, setUser] = useState(null);
  const [posts, setPosts] = useState([]);
  const [tab, setTab] = useState('all');
  const [error, setError] = useState('');

  const ok = ({ data, error }) => { if (error) throw error; return data; };

  // Every action goes through here, so a failure is shown instead of left uncaught.
  async function run(action) {
    setError('');
    try { await action(); } catch (e) { setError(e.message || 'Something went wrong.'); }
  }

  async function load() {
    setPosts(ok(await db.from('posts')
      .select('*, profiles!posts_user_id_fkey(username), reactions(user_id,kind), comments(id,user_id,body,profiles!comments_user_id_fkey(username))')
      .order('created_at').order('id', { referencedTable: 'comments' })));
  }

  useEffect(() => {
    run(load);
    const { data } = db.auth.onAuthStateChange((_, s) => setUser(s?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  function signIn(e) {
    e.preventDefault();
    const up = e.nativeEvent.submitter.value === 'up';
    const { email, password, username } = Object.fromEntries(new FormData(e.target));
    run(async () => {
      let res;
      if (up) {
        res = await db.auth.signUp({ email, password, options: { data: { username: username.trim() } } });
        // The database reports a taken username as a generic "Database error saving new user".
        if (res.error?.message.includes('Database error')) throw new Error('Could not create account. That username may be taken.');
      } else {
        res = await db.auth.signInWithPassword({ email, password });
      }
      if (!ok(res).session) setError('Check your email to confirm your account.');
    });
  }

  function createPost(e) {
    e.preventDefault();
    const form = e.target, btn = e.nativeEvent.submitter;
    const { body, topic, file } = Object.fromEntries(new FormData(form));
    run(async () => {
      if (file.size && !imageTypes.includes(file.type)) throw new Error('Use a JPG, PNG, GIF or WebP image.');
      if (file.size > maxImageBytes) throw new Error('Image must be 5 MB or smaller.');
      btn.disabled = true;
      try {
        let image_url = null;
        if (file.size) {
          const path = `${user.id}/${crypto.randomUUID()}`;
          ok(await db.storage.from('images').upload(path, file));
          image_url = db.storage.from('images').getPublicUrl(path).data.publicUrl;
        }
        ok(await db.from('posts').insert({ body: body.trim(), topic, image_url }));
        form.reset();
        await load();
      } finally { btn.disabled = false; }
    });
  }

  function react(post_id, kind) {
    if (!user) return setError('Log in to react.');
    run(async () => {
      ok(await db.from('reactions').upsert({ post_id, user_id: user.id, kind }));
      await load();
    });
  }

  function comment(e, post_id) {
    e.preventDefault();
    const form = e.target;
    run(async () => {
      ok(await db.from('comments').insert({ post_id, body: form.body.value.trim() }));
      form.reset();
      await load();
    });
  }

  const list = posts.filter(p => tab === 'all' || (tab === 'gallery' ? p.image_url : p.topic === tab));

  return (
    <main>
      <header>
        <h1>ChessHub</h1>
        {user && <button onClick={() => db.auth.signOut()}>Log out</button>}
      </header>
      {error && <p role="alert">{error}</p>}
      {user ? (
        <form className="card" onSubmit={createPost}>
          <textarea name="body" rows="3" placeholder="Share a hot take or write-up" required maxLength="5000" />
          <select name="topic"><option value="general">General</option><option value="openings">Openings</option><option value="memes">Memes</option></select>
          <input name="file" type="file" accept={imageTypes.join()} />
          <button className="main">Create post</button>
        </form>
      ) : (
        <form className="card" onSubmit={signIn}>
          <input name="username" placeholder="Username (new accounts only)" />
          <input name="email" type="email" placeholder="Email" required />
          <input name="password" type="password" placeholder="Password" required minLength="6" />
          <button className="main" value="in">Log in</button> <button value="up">Create account</button>
        </form>
      )}
      <nav className="row">
        {tabs.map(t => <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      </nav>
      {!list.length && <p>No posts here yet.</p>}
      {list.map(p => (
        <article className="card" key={p.id}>
          <b>{p.profiles.username}</b> <small>{new Date(p.created_at).toLocaleString()}</small>
          <p>{p.body}</p>
          {p.image_url && <img src={p.image_url} alt="Post image" />}
          <div className="row">
            {Object.entries(kinds).map(([k, label]) => (
              <button key={k} onClick={() => react(p.id, k)}
                className={p.reactions.some(r => r.user_id === user?.id && r.kind === k) ? 'on' : ''}>
                {label} {p.reactions.filter(r => r.kind === k).length}
              </button>
            ))}
          </div>
          {p.comments.map(c => (
            <p key={c.id}>
              <b>{c.profiles.username}</b> <small>{kinds[p.reactions.find(r => r.user_id === c.user_id)?.kind]}</small><br />{c.body}
            </p>
          ))}
          {user && <form onSubmit={e => comment(e, p.id)}><input name="body" placeholder="Add a comment" required maxLength="1000" /></form>}
        </article>
      ))}
    </main>
  );
}
