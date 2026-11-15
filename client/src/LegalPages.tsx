import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

export const LEGAL_VERSION = '2026-11-15';
const contact = 'anushkamookim2005@gmail.com';

function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return <section className="content-section legal-page"><Link className="back-link" to="/">← Back to auctions</Link>
    <span className="section-overline">GOING, GOING · COLLEGE DEMONSTRATION</span>
    <h1 className="page-title">{title}</h1><p className="legal-date">Effective 15 November 2026 · Version {LEGAL_VERSION}</p>
    <div className="notice">This project is a demonstration. Review these terms and the hosting details before any public launch or change to real transactions.</div>
    <article className="legal-content">{children}</article>
  </section>;
}

export function PrivacyPage() {
  return <LegalLayout title="Privacy Policy">
    <p>Going, Going is operated by Anushka Mookim in Bengaluru, Karnataka, India. For privacy questions or requests, email <a href={`mailto:${contact}`}>{contact}</a>.</p>
    <h2>Information we collect</h2>
    <ul>
      <li>When you register: your name, email address, password hash, and the date and version of your Terms acknowledgement. We never store your plaintext password.</li>
      <li>When you use the demo: auction titles, descriptions, image URLs, bids, account identifiers, and server timestamps. Names and bid activity appear publicly on auction pages.</li>
      <li>For security and operation: an essential session cookie and limited connection information such as IP address used for rate limiting and server diagnostics.</li>
    </ul>
    <h2>How we use it</h2>
    <p>We use this information to create and secure accounts, show auctions and bid history, decide which bids are valid, provide live updates, respond to support or privacy requests, and protect the service from abuse. The operator can view registered names, email addresses, registration dates, last successful sign-ins, and valid session counts in a private account page. We do not use this information for advertising or sell personal data.</p>
    <h2>Cookies and external images</h2>
    <p>The session cookie is HTTP-only and used to keep you signed in; it expires after seven days or when you log out. Newly uploaded auction images are resized, re-encoded without photo metadata, and served from this app rather than a seller-selected host. Older listings with external image URLs display a local placeholder. We do not use advertising or analytics cookies.</p>
    <h2>Where information is stored and shared</h2>
    <p>In local development, account, auction, bid, and session records are stored in PostgreSQL on the operator’s computer; uploaded images are stored on the same computer. Before public deployment, the selected hosting and database providers and their data location will be added here. We share information with service providers only as needed to run the app, and may disclose information where required by law.</p>
    <h2>Retention and your choices</h2>
    <p>You can download your account, auction, and bid records or delete your account from <Link to="/account">Account settings</Link>. Deletion removes your name, email, password access, and sessions, and removes content from your listings. Bid amounts and timestamps remain with an anonymized name to preserve the demo’s sequence. Uploaded image files may remain in backups until those backups expire; the public listing stops linking to them. Email <a href={`mailto:${contact}`}>{contact}</a> to request correction or help with content that contains personal information. We keep active account and auction records while the demo operates.</p>
    <h2>Security and children</h2>
    <p>We use password hashing, access controls, encrypted connections in production, and limited session lifetimes. No online system is risk free. This service is intended for people aged 18 or older; please do not register a child’s account.</p>
    <h2>Changes and contact</h2>
    <p>We may update this policy as the project changes. The current version and effective date appear at the top of this page. Email <a href={`mailto:${contact}`}>{contact}</a> with questions or concerns.</p>
  </LegalLayout>;
}

export function TermsPage() {
  return <LegalLayout title="Terms and Conditions">
    <p>These terms govern use of Going, Going, a college demonstration operated by Anushka Mookim in Bengaluru, Karnataka, India. Contact: <a href={`mailto:${contact}`}>{contact}</a>. By registering, you confirm that you are at least 18 and agree to these terms. Read our <Link to="/privacy">Privacy Policy</Link> for information about personal data.</p>
    <h2>Demonstration only</h2>
    <p>This platform shows how real-time bidding works. No item is sold or transferred through the platform. Bids do not create a purchase contract, payment obligation, or right to receive an item. We do not collect payments, arrange shipping, or verify ownership or condition of listed items.</p>
    <h2>Accounts</h2>
    <p>Provide accurate account information, keep your credentials private, and notify us if you suspect unauthorized use. You are responsible for activity in your account. You may log out at any time and contact us about access or deletion.</p>
    <h2>Auctions and bids</h2>
    <p>Registered users may create auctions and bid on auctions created by others. Sellers cannot bid on their own listings. The server and database decide whether a bid meets the minimum amount and arrives before closing. The displayed countdown and price may briefly lag behind the saved state. The highest accepted bidder is shown as the demo winner when the auction closes; this has no commercial effect.</p>
    <h2>Content and conduct</h2>
    <p>Only post content and images you have the right to use. Do not post unlawful, misleading, infringing, abusive, or privacy-invasive content; personal contact details in listings; malicious links; or material intended to manipulate the demo. Do not attempt to bypass bid rules, access other accounts, overload the service, or disrupt other users. We may remove content or restrict accounts to protect the demo or comply with law.</p>
    <h2>Availability and responsibility</h2>
    <p>The service is provided for learning and may be interrupted, changed, or discontinued. We do not guarantee that a listing, image, countdown, or live connection is always available. Nothing in these terms excludes rights or liabilities that cannot lawfully be excluded.</p>
    <h2>Changes and disputes</h2>
    <p>We may update these terms and will show the current version and date here. Indian law applies, subject to any mandatory rights you have. Please contact us first at <a href={`mailto:${contact}`}>{contact}</a> about a concern; any court proceedings are subject to the jurisdiction applicable in Bengaluru, Karnataka.</p>
  </LegalLayout>;
}
