/*
 * Modtools: general tab, admin only. Add a section by adding a line to
 * SECTIONS: [id, title(), component].
 */
import { useState } from 'preact/hooks';
import { t } from 'ttag';

import ManageVip from '../../ManageVip.jsx';
import ChaosTools from '../../ChaosTools.jsx';
import CooldownTools from '../../CooldownTools.jsx';
import Admintools from '../../Admintools.jsx';
import AnnouncementTools from '../../AnnouncementTools.jsx';
import postModtools from '../api.js';
import { Fold, Notice, RunButton } from '../ui.jsx';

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
        label={t`Send announcement`}
        confirm={t`Tap again to send to everyone`}
        busy={busy}
        disabled={text.trim().length < 7}
        onRun={send}
      />
      <Notice kind="info">{status}</Notice>
    </div>
  );
}

const SECTIONS = [
  ['announce', () => t`Announcements`, Announcement],
  ['announcement-management', () => t`Manage Announcements`, AnnouncementTools],
  ['vip', () => t`Manage VIP`, ManageVip],
  ['chaos', () => t`Chaos Event`, ChaosTools],
  ['cooldown', () => t`Cooldown`, CooldownTools],
  ['admin', () => t`Administration`, Admintools],
];

function GeneralTab() {
  return (
    <div className="content mt">
      {SECTIONS.map(([id, title, Body]) => (
        <Fold key={id} title={title()}><Body /></Fold>
      ))}
    </div>
  );
}

export default GeneralTab;
