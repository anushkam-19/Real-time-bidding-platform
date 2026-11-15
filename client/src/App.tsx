import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api, dateTime, remaining, usd, type Auction, type Bid, type BidEvent, type User } from './api';
import { LEGAL_VERSION, PrivacyPage, TermsPage } from './LegalPages';
import './legal.css';

const AuthContext = createContext<{ user: User | null; setUser: (user: User | null) => void; loading: boolean }>({ user: null, setUser: () => {}, loading: true });
const useAuth = () => useContext(AuthContext);

function Notice({ children, kind = 'error' }: { children: ReactNode; kind?: 'error' | 'success' }) { return <div className={`notice ${kind}`} role="status">{children}</div>; }
function Empty({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) { return <div className="empty"><span className="empty-icon">◇</span><h3>{title}</h3><p>{detail}</p>{action}</div>; }

function Shell({ children }: { children: ReactNode }) {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  async function logout() { await api('/auth/logout', { method: 'POST' }); setUser(null); navigate('/'); }
  return <><header className="site-header"><div className="nav-wrap"><Link className="brand" to="/"><span className="brand-mark">g<span>.</span></span><span>going, going</span></Link><nav><NavLink to="/">Explore</NavLink>{user && <NavLink to="/my">My activity</NavLink>}{user && <NavLink to="/create">Sell an item</NavLink>}{user && <NavLink to="/account">Account</NavLink>}{user?.isOperator && <NavLink to="/operator">Operator</NavLink>}</nav><div className="account">{user ? <><span className="hello">Hi, {user.name.split(' ')[0]}</span><button className="text-button" onClick={logout}>Log out</button></> : <><Link className="text-link" to="/login">Log in</Link><Link className="button small" to="/register">Sign up</Link></>}</div></div></header><main>{children}</main><footer><div className="footer-wrap"><strong>going, going<span className="accent">.</span></strong><span>Demo marketplace · USD · No payments or shipping</span><span className="footer-links"><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link></span></div></footer></>;
}

function AuctionCard({ auction }: { auction: Auction }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  return <Link to={`/auctions/${auction.id}`} className="card"><div className="card-image"><img src={auction.imageUrl} alt={auction.title} loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.opacity = '0'; }} /><span className={`badge ${auction.status === 'closed' || new Date(auction.endsAt).getTime() <= now ? 'closed' : ''}`}>{auction.status === 'closed' || new Date(auction.endsAt).getTime() <= now ? 'Closed' : 'Live auction'}</span>{auction.isDemo && <span className="demo-mark">FICTIONAL DEMO</span>}</div><div className="card-content"><div className="card-kicker">BY {auction.sellerName.toUpperCase()}</div><h3>{auction.title}</h3><div className="card-bottom"><div><span className="muted-label">{auction.currentHighestBidCents == null ? 'STARTING PRICE' : 'CURRENT BID'}</span><strong>{usd(auction.currentHighestBidCents ?? auction.startingPriceCents)}</strong></div><span className="time-left">{remaining(auction.endsAt, now)}</span></div></div></Link>;
}

function Listing({ scope = 'active' }: { scope?: 'active' | 'all' | 'mine' | 'bids' }) {
  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => { setLoading(true); api<{ auctions: Auction[] }>(`/auctions?scope=${scope}`).then(data => setAuctions(data.auctions)).catch(e => setError(e.message)).finally(() => setLoading(false)); }, [scope]);
  return <>{error && <Notice>{error}</Notice>}{loading ? <div className="loading">Loading auctions…</div> : auctions.length ? <div className="auction-grid">{auctions.map(a => <AuctionCard key={a.id} auction={a} />)}</div> : <Empty title="Nothing here yet" detail={scope === 'active' ? 'Check back soon for new auctions.' : 'Your auctions will appear here when you get started.'} action={scope === 'mine' ? <Link className="button" to="/create">Create an auction</Link> : null} />}</>;
}

function Home() {
  const [view, setView] = useState<'active' | 'all'>('active');
  return <><section className="hero"><div className="hero-inner"><div className="eyebrow"><span className="live-dot"/> THE THRILL OF THE FIND</div><h1>Find it. Love it.<br/><em>Bid on it.</em></h1><p>Explore fictional finds and follow every bid as it happens. No items are sold.</p><Link className="button light" to="/register">Join the demo <span>↗</span></Link><div className="hero-ornament" aria-hidden="true">g.</div></div></section><section className="content-section"><div className="section-heading"><div><span className="section-overline">THE MARKETPLACE</span><h2>Explore auctions</h2></div><div className="segmented"><button className={view === 'active' ? 'selected' : ''} onClick={() => setView('active')}>Live now</button><button className={view === 'all' ? 'selected' : ''} onClick={() => setView('all')}>All auctions</button></div></div><Listing scope={view}/></section></>;
}

function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const navigate = useNavigate(); const { setUser } = useAuth();
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(''); setBusy(true);
    const values = Object.fromEntries(new FormData(e.currentTarget));
    const body = mode === 'register' ? { ...values, ageConfirmed: values.ageConfirmed === 'true' } : values;
    try { const data = await api<{ user: User }>(`/auth/${mode}`, { method: 'POST', body: JSON.stringify(body) }); setUser(data.user); navigate(data.user.acceptedLegalVersion === LEGAL_VERSION ? '/' : '/accept-terms'); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <section className="form-page"><div className="form-panel"><span className="section-overline">{mode === 'login' ? 'WELCOME BACK' : 'JOIN THE ROOM'}</span><h1>{mode === 'login' ? 'Log in.' : 'Make it yours.'}</h1><p>{mode === 'login' ? 'Your next find is waiting.' : 'Create an account to sell and bid live.'}</p>{error && <Notice>{error}</Notice>}<form onSubmit={submit}>{mode === 'register' && <label>Full name<input name="name" required maxLength={80} autoComplete="name" placeholder="Your name"/></label>}<label>Email address<input name="email" type="email" required autoComplete="email" placeholder="you@example.com"/></label><label>Password<input name="password" type="password" required minLength={mode === 'register' ? 8 : undefined} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="At least 8 characters"/></label>{mode === 'register' && <div className="legal-checks"><label><input type="checkbox" name="ageConfirmed" value="true" required/> I confirm that I am at least 18.</label><label><input type="checkbox" name="acceptedLegalVersion" value={LEGAL_VERSION} required/> I agree to the <Link to="/terms" target="_blank">Terms</Link> and acknowledge the <Link to="/privacy" target="_blank">Privacy Policy</Link>.</label></div>}<button className="button wide" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'} <span>↗</span></button></form><p className="form-switch">{mode === 'login' ? <>New here? <Link to="/register">Create an account</Link></> : <>Already a member? <Link to="/login">Log in</Link></>}</p></div></section>;
}

function AcceptTerms() {
  const { user, setUser, loading } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (loading) return <div className="loading">Loading…</div>;
  if (!user) return <section className="content-section"><Empty title="Log in first" detail="Your account must be signed in to accept the current terms." action={<Link className="button" to="/login">Log in</Link>}/></section>;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const data = await api<{ user: User }>('/auth/accept-legal', { method: 'POST', body: JSON.stringify({ acceptedLegalVersion: LEGAL_VERSION, ageConfirmed: true }) });
      setUser(data.user); navigate('/');
    } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  return <section className="form-page"><div className="form-panel"><span className="section-overline">ACCOUNT UPDATE</span><h1>Review our terms.</h1><p>Please read the current <Link to="/terms" target="_blank">Terms</Link> and <Link to="/privacy" target="_blank">Privacy Policy</Link> before creating auctions or bidding.</p>{error && <Notice>{error}</Notice>}<form onSubmit={submit}><div className="legal-checks"><label><input type="checkbox" required/> I confirm that I am at least 18.</label><label><input type="checkbox" required/> I agree to the current Terms and acknowledge the Privacy Policy.</label></div><button className="button wide" disabled={busy}>Continue <span>↗</span></button></form></div></section>;
}

function AccountPage() {
  const { user, setUser, loading } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (loading) return <div className="loading">Loading…</div>;
  if (!user) return <section className="content-section"><Empty title="Log in to manage your account" detail="Sign in to download or delete your account data." action={<Link className="button" to="/login">Log in</Link>}/></section>;
  async function remove(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api('/account/delete', { method: 'POST', body: JSON.stringify({ password, confirm }) });
      setUser(null); navigate('/');
    } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  return <section className="content-section narrow"><span className="section-overline">YOUR DATA</span><h1 className="page-title">Account settings</h1><p className="page-intro">Signed in as {user.name} ({user.email}). Account ID: {user.id}.</p><div className="account-panel"><h2>Download your data</h2><p>Get a JSON copy of your account details, auctions, and bids.</p><a className="button" href="/api/account/export">Download my data</a></div><div className="account-panel danger-panel"><h2>Delete your account</h2><p>We remove your name, email, password access, and active sessions. Your listings are closed and their content is removed. Bid amounts and timestamps remain in anonymized history so the demo stays consistent.</p>{error && <Notice>{error}</Notice>}<form onSubmit={remove}><label>Current password<input type="password" required value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password"/></label><label>Type DELETE to confirm<input required value={confirm} onChange={e => setConfirm(e.target.value)} pattern="DELETE"/></label><button className="button" disabled={busy}>{busy ? 'Deleting…' : 'Delete account'}</button></form></div></section>;
}

type OperatorUser = { id: string; name: string; email: string; registeredAt: string;
  lastLoginAt: string | null; validSessionCount: number };

function OperatorPage() {
  const { user, loading: authLoading } = useAuth();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ users: OperatorUser[]; page: number; pageSize: number; total: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user?.isOperator) return;
    let live = true;
    setLoading(true); setError('');
    api<{ users: OperatorUser[]; page: number; pageSize: number; total: number }>(`/operator/users?page=${page}`)
      .then(result => { if (live) setData(result); })
      .catch(error => { if (live) setError((error as Error).message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [user?.isOperator, page]);
  if (authLoading) return <div className="loading">Loading…</div>;
  if (!user?.isOperator) return <section className="content-section"><Notice>Operator access is required.</Notice></section>;
  return <section className="content-section"><span className="section-overline">PRIVATE OPERATOR VIEW</span>
    <h1 className="page-title">Accounts</h1>
    <p className="page-intro">Registered users and successful sign-ins. A valid session may remain after someone closes their browser, so it does not show who is online right now.</p>
    {error && <Notice>{error}</Notice>}
    {loading ? <div className="loading">Loading accounts…</div> : data && <>
      <p className="operator-count">{data.total} registered account{data.total === 1 ? '' : 's'}</p>
      {data.users.length ? <div className="operator-table-wrap"><table className="operator-table"><thead><tr><th>Name</th><th>Email</th><th>Registered</th><th>Last sign-in</th><th>Valid sessions</th></tr></thead><tbody>
        {data.users.map(account => <tr key={account.id}><td>{account.name}</td><td>{account.email}</td><td>{dateTime(account.registeredAt)}</td><td>{account.lastLoginAt ? dateTime(account.lastLoginAt) : 'Not recorded'}</td><td>{account.validSessionCount}</td></tr>)}
      </tbody></table></div> : <Empty title="No accounts yet" detail="Registered users will appear here."/>}
      {data.total > data.pageSize && <div className="operator-pages"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.ceil(data.total / data.pageSize)}</span><button disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Next</button></div>}
    </>}
  </section>;
}

function CreateAuction() {
  const { user, loading } = useAuth(); const navigate = useNavigate();
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  if (loading) return <div className="loading">Loading…</div>;
  if (!user) return <section className="content-section"><Empty title="Log in to sell" detail="An account is required to create an auction." action={<Link className="button" to="/login">Log in</Link>}/></section>;
  if (user.acceptedLegalVersion !== LEGAL_VERSION) return <section className="content-section"><Empty title="Review the current terms" detail="Accept the current Terms and Privacy Policy before creating an auction." action={<Link className="button" to="/accept-terms">Review terms</Link>}/></section>;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(''); setBusy(true);
    const values = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const file = values.image as File;
      if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        throw new Error('Choose a PNG, JPEG, or WebP image up to 5 MB.');
      }
      const endsAt = new Date(String(values.endsAt)).toISOString();
      const uploaded = await api<{ imageUrl: string }>('/images', { method: 'POST', body: file, headers: { 'Content-Type': file.type } });
      const { image: _image, ...fields } = values;
      const result = await api<{ id: string }>('/auctions', { method: 'POST', body: JSON.stringify({ ...fields, imageUrl: uploaded.imageUrl, endsAt }) });
      navigate(`/auctions/${result.id}`);
    }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <section className="content-section narrow"><Link className="back-link" to="/">← Back to auctions</Link><span className="section-overline">SELL SOMETHING SPECIAL</span><h1 className="page-title">Create an auction</h1><p className="page-intro">Give buyers the details they need. Your auction goes live as soon as you create it.</p>{error && <Notice>{error}</Notice>}<form className="create-form" onSubmit={submit}><label>Item title<input name="title" required maxLength={120} placeholder="e.g. Vintage film camera"/></label><label>Description<textarea name="description" required maxLength={5000} rows={5} placeholder="What makes this item special?"/></label><label>Item image (PNG, JPEG, or WebP; up to 5 MB)<input name="image" type="file" accept="image/png,image/jpeg,image/webp" required/></label><div className="form-row"><label>Starting price (USD)<input name="startingPrice" type="number" min="0.01" max="90000000000" step="0.01" required placeholder="75.00"/></label><label>Minimum increment (USD)<input name="minimumIncrement" type="number" min="0.01" max="90000000000" step="0.01" required placeholder="5.00"/></label></div><label>Closing date and time<input name="endsAt" type="datetime-local" required min={new Date(Date.now() + 60_000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0,16)}/></label><button className="button" disabled={busy}>{busy ? 'Creating…' : 'Start auction'} <span>↗</span></button></form></section>;
}

function Detail() {
  const { id } = useParams(); const { user } = useAuth();
  const [auction, setAuction] = useState<Auction | null>(null); const [bids, setBids] = useState<Bid[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [message, setMessage] = useState('');
  const [amount, setAmount] = useState(''); const [busy, setBusy] = useState(false); const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    let live = true;
    const refresh = async () => { try { const data = await api<{ auction: Auction; bids: Bid[] }>(`/auctions/${id}`); if (live) { setAuction(previous => previous?.id === data.auction.id && (previous.currentHighestBidCents ?? 0) > (data.auction.currentHighestBidCents ?? 0) ? { ...data.auction, currentHighestBidCents: previous.currentHighestBidCents, minimumNextBidCents: previous.minimumNextBidCents, highestBidderId: previous.highestBidderId } : data.auction); setBids(previous => [...new Map([...data.bids, ...previous].map(bid => [bid.id, bid])).values()].sort((a, b) => Number(BigInt(b.id) - BigInt(a.id)))); setError(''); } } catch (e) { if (live) setError((e as Error).message); } finally { if (live) setLoading(false); } };
    refresh();
    const socket = io({ autoConnect: false });
    socket.on('connect', () => { socket.emit('auction:join', id); refresh(); });
    socket.on('bid:accepted', (event: BidEvent) => { if (String(event.auctionId) !== id) return; setAuction(a => a && event.currentHighestBidCents > (a.currentHighestBidCents ?? 0) ? { ...a, currentHighestBidCents: event.currentHighestBidCents, minimumNextBidCents: event.minimumNextBidCents, highestBidderId: event.bid.bidderId } : a); setBids(items => items.some(b => b.id === event.bid.id) ? items : [event.bid, ...items].sort((a, b) => Number(BigInt(b.id) - BigInt(a.id)))); });
    socket.on('auction:closed', (event: { auctionId: string }) => { if (String(event.auctionId) === id) refresh(); });
    socket.connect();
    return () => { live = false; socket.emit('auction:leave', id); socket.disconnect(); };
  }, [id]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setMessage(''); setError(''); setBusy(true);
    try { const event = await api<BidEvent>(`/auctions/${id}/bids`, { method: 'POST', body: JSON.stringify({ amount, requestId: crypto.randomUUID() }) }); setAuction(a => a && event.currentHighestBidCents > (a.currentHighestBidCents ?? 0) ? { ...a, currentHighestBidCents: event.currentHighestBidCents, minimumNextBidCents: event.minimumNextBidCents, highestBidderId: event.bid.bidderId } : a); setBids(items => items.some(b => b.id === event.bid.id) ? items : [event.bid, ...items].sort((a, b) => Number(BigInt(b.id) - BigInt(a.id)))); setMessage('Your bid was accepted.'); setAmount(''); }
    catch (e) { setError((e as Error).message); const data = await api<{ auction: Auction; bids: Bid[] }>(`/auctions/${id}`).catch(() => null); if (data) { setAuction(previous => previous && (previous.currentHighestBidCents ?? 0) > (data.auction.currentHighestBidCents ?? 0) ? { ...data.auction, currentHighestBidCents: previous.currentHighestBidCents, minimumNextBidCents: previous.minimumNextBidCents, highestBidderId: previous.highestBidderId } : data.auction); setBids(previous => [...new Map([...data.bids, ...previous].map(bid => [bid.id, bid])).values()].sort((a, b) => Number(BigInt(b.id) - BigInt(a.id)))); } }
    finally { setBusy(false); }
  }
  if (loading) return <div className="loading">Loading auction…</div>;
  if (!auction) return <section className="content-section"><Notice>{error || 'Auction not found.'}</Notice></section>;
  const closed = auction.status === 'closed' || new Date(auction.endsAt).getTime() <= now;
  return <section className="content-section detail-section"><Link className="back-link" to="/">← Back to auctions</Link><div className="detail-grid"><div><div className="detail-image"><img src={auction.imageUrl} alt={auction.title}/></div><div className="item-description"><span className="section-overline">ABOUT THIS ITEM</span><p>{auction.description}</p></div></div><div className="detail-info"><span className="section-overline">AUCTION #{auction.id} · BY {auction.sellerName.toUpperCase()}</span><h1>{auction.title}</h1><div className="detail-meta"><span className={`status-pill ${closed ? 'is-closed' : ''}`}>{closed ? 'Closed' : 'Live auction'}</span><span>{closed ? 'Ended' : 'Ends'} {dateTime(auction.endsAt)}</span></div><div className="price-panel"><div className="price-top"><span>{auction.currentHighestBidCents == null ? 'STARTING PRICE' : 'CURRENT HIGHEST BID'}</span><span className="countdown">{remaining(auction.endsAt, now)}</span></div><div className="big-price">{usd(auction.currentHighestBidCents ?? auction.startingPriceCents)}</div><div className="price-rule"/><div className="next-bid">Minimum next bid <strong>{usd(auction.minimumNextBidCents)}</strong></div></div>{closed ? <div className="result-panel"><strong>Auction ended</strong><p>{auction.winnerName ? `Winner: ${auction.winnerName}` : 'No bids were placed. There is no winner.'}</p></div> : !user ? <div className="result-panel"><strong>Want to join the bidding?</strong><p><Link to="/login">Log in</Link> or <Link to="/register">create an account</Link> to place a bid.</p></div> : user.acceptedLegalVersion !== LEGAL_VERSION ? <div className="result-panel"><strong>Review the current terms</strong><p><Link to="/accept-terms">Accept the Terms and Privacy Policy</Link> before bidding.</p></div> : String(user.id) === String(auction.sellerId) ? <div className="result-panel"><strong>Your auction is live</strong><p>Watch bids arrive here. Sellers cannot bid on their own items.</p></div> : <form className="bid-form" onSubmit={submit}><label>Your bid (USD)<div className="bid-input-wrap"><span>$</span><input type="number" min={(auction.minimumNextBidCents / 100).toFixed(2)} step="0.01" required value={amount} onChange={e => setAmount(e.target.value)} placeholder={(auction.minimumNextBidCents / 100).toFixed(2)}/></div></label><button className="button wide" disabled={busy}>{busy ? 'Submitting…' : 'Place bid'} <span>↗</span></button><small>Accepted bids stay in the demo history. No payment is collected.</small></form>}{message && <Notice kind="success">{message}</Notice>}{error && <Notice>{error}</Notice>}<div className="history"><div className="history-head"><span className="section-overline">THE ACTION</span><h2>Bid history <span>{bids.length}</span></h2></div>{bids.length ? <ol>{bids.map((bid, index) => <li key={bid.id}><div className="bid-avatar">{bid.bidderName[0]}</div><div><strong>{bid.bidderName}</strong><small>{dateTime(bid.createdAt)}</small></div><strong className="bid-value">{usd(bid.amountCents)}</strong>{index === 0 && <span className="leading-tag">LEADING</span>}</li>)}</ol> : <p className="no-bids">No bids yet. Be the first to bid.</p>}</div></div></div></section>;
}

function MyActivity() {
  const { user, loading } = useAuth(); const [tab, setTab] = useState<'mine' | 'bids'>('mine');
  if (loading) return <div className="loading">Loading…</div>;
  if (!user) return <section className="content-section"><Empty title="Log in to see your activity" detail="Your created auctions and bids will appear here." action={<Link className="button" to="/login">Log in</Link>}/></section>;
  return <section className="content-section"><span className="section-overline">YOUR MARKETPLACE</span><div className="section-heading"><h1 className="page-title">My activity</h1><Link className="button" to="/create">Sell an item ↗</Link></div><div className="tabs"><button className={tab === 'mine' ? 'active' : ''} onClick={() => setTab('mine')}>Created by me</button><button className={tab === 'bids' ? 'active' : ''} onClick={() => setTab('bids')}>Auctions I bid on</button></div><Listing scope={tab}/></section>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null); const [loading, setLoading] = useState(true);
  useEffect(() => { api<{ user: User | null }>('/auth/me').then(data => setUser(data.user)).finally(() => setLoading(false)); }, []);
  return <AuthContext.Provider value={{ user, setUser, loading }}><Shell><Routes><Route path="/" element={<Home/>}/><Route path="/login" element={<AuthPage mode="login"/>}/><Route path="/register" element={<AuthPage mode="register"/>}/><Route path="/accept-terms" element={<AcceptTerms/>}/><Route path="/terms" element={<TermsPage/>}/><Route path="/privacy" element={<PrivacyPage/>}/><Route path="/account" element={<AccountPage/>}/><Route path="/operator" element={<OperatorPage/>}/><Route path="/create" element={<CreateAuction/>}/><Route path="/auctions/:id" element={<Detail/>}/><Route path="/my" element={<MyActivity/>}/><Route path="*" element={<section className="content-section"><Empty title="Page not found" detail="That page doesn't exist." action={<Link className="button" to="/">Explore auctions</Link>}/></section>}/></Routes></Shell></AuthContext.Provider>;
}
