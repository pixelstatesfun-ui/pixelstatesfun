/*
 * Modtools: general tab. Add a section by adding a line to SECTIONS.
 */
import { useState } from 'preact/hooks';
import { t } from 'ttag';
import ManageVip from '../ManageVip.jsx';
import ChaosTools from '../ChaosTools.jsx';
import CooldownTools from '../CooldownTools.jsx';
import Admintools from '../Admintools.jsx';
import { RunButton } from './ui.jsx';
import postModtools from './api.js';

function Announcement() {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      setStatus(await postModtools({ textaction: 'announce', text }));
      setText('');
    } catch (error) {
      setStatus(error.message);
    }
    setBusy(false);
  }

  return (
    <div className="content">
      <textarea
        rows="4"
        value={text}
        aria-label={t`Announcement text`}
        placeholder={t`Message to everyone online (at least 7 characters)`}
        onInput={(e) => setText(e.target.value)}
      />
      <RunButton
        label={busy ? '…' : t`Send announcement`}
        confirm={t`Tap again to send to everyone`}
        disabled={busy || text.trim().length < 7}
        onRun={send}
      />
      <p aria-live="polite">{status}</p>
    </div>
  );
}

const SECTIONS = [
  ['announce', () => t`Announcements`, Announcement],
  ['vip', () => t`Manage VIP`, ManageVip],
  ['chaos', () => t`Chaos Event`, ChaosTools],
  ['cooldown', () => t`Cooldown`, CooldownTools],
  ['admin', () => t`Administration`, Admintools],
];

function General() {
  const [open, setOpen] = useState(null);

  return (
    <div className="content mt">
      {SECTIONS.map(([id, title, Body]) => (
        <section key={id} className="mt-card mt-fold">
          <button
            type="button"
            className="mt-head"
            aria-expanded={open === id}
            onClick={() => setOpen(open === id ? null : id)}
          >
            {title()} <span aria-hidden="true">{open === id ? '⌄' : '›'}</span>
          </button>
          {open === id && <Body />}
        </section>
      ))}
    </div>
  );
}

export default General;
