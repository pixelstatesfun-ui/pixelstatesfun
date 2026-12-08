/**
 * Help window organized into Info, Rules, Controls, IID, and Terms categories.
 */

import { useCallback, useState } from 'preact/hooks';
import { Fragment } from 'preact';
import { useSelector, useDispatch } from '../../store/react-redux/index.js';
import { c, t, jt } from 'ttag';

import GiMouse from '../../icons/GiMouse.svg';
import MdTouchApp from '../../icons/MdTouchApp.svg';
import GetIID from '../GetIID.jsx';
import ClipboardCopyField from '../ClipboardCopyField.jsx';
import useLongPress from '../hooks/useLongPress.js';
import { toggleEasterEgg } from '../../store/actions/index.js';
import { notify } from '../../store/actions/thunks.js';
import { cdn, u } from '../../utils/utag.js';
import useLink from '../hooks/link.js';

/* eslint-disable max-len */

const Help = () => {
  const [activeTab, setActiveTab] = useState('info');
  const keyBindings = useSelector((state) => state.gui.keyBindings || {});
  const formatBinding = (binding, fallback) => {
    const code = keyBindings[binding] || fallback;
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
    const labels = {
      ArrowUp: '↑',
      ArrowDown: '↓',
      ArrowLeft: '←',
      ArrowRight: '→',
      Space: 'Space',
    };
    return labels[code] || code;
  };
  const bindG = <kbd>{formatBinding('grid', 'KeyG')}</kbd>;
  const bindX = <kbd>{formatBinding('pixelNotify', 'KeyX')}</kbd>;
  const bindH = <kbd>{formatBinding('historicalView', 'KeyH')}</kbd>;
  const bindR = <kbd>{formatBinding('copyCoordinates', 'KeyR')}</kbd>;
  const bindQ = <kbd>{formatBinding('zoomOut', 'KeyQ')}</kbd>;
  const bindE = <kbd>{formatBinding('zoomIn', 'KeyE')}</kbd>;
  const mouseSymbol = <kbd><GiMouse /></kbd>;
  const touchSymbol = <kbd><MdTouchApp /></kbd>;
  const bindShift = <kbd>⇧ {c('keybinds').t`Shift`}</kbd>;

  const contactAddress = window.ssv?.contactAddress || 'contact@pixelstates.fun';
  const pkgName = process.env.PKG_NAME || 'pixelstates';
  const pkgVersion = process.env.PKG_VERSION || '1.0.0';
  const starhouseLink = <a href="https://twitter.com/starhousedev">starhouse</a>;
  const vinikLink = <a href="https://twitter.com/Vinikdev">Vinikdev</a>;
  const donendoLink = <a href="https://lospec.com/palette-list/lava-gb">Do-Nendo</a>;
  const guildedLink = <a href="/guilded">matrix space</a>;
  const mailLink = <a href={`mailto:${contactAddress}`}>{contactAddress}</a>;
  const gitLink = <a href="https://git.pixelplanet.fun" target="_blank" rel="noopener noreferrer">git.pixelplanet.fun</a>;
  const sourceUrl = `${cdn`/legal/` + pkgName}-${pkgVersion}-source.zip`;
  const downloadHereLink = <a href={sourceUrl} target="_blank" rel="noopener noreferrer">{t`download here`}</a>;
  const agplLink = <a href="http://www.gnu.org/licenses/agpl-3.0.html">AGPLv3</a>;

  const dispatch = useDispatch();
  const easterEgg = useSelector((state) => state.gui.easterEgg);
  const userId = useSelector((state) => state.user.id);

  const link = useLink();
  const modlogLink = (
    <span
      role="button"
      tabIndex={0}
      className="modallink"
      onClick={() => link('MODLOG')}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          link('MODLOG');
        }
      }}
    >{t`Moderation Log`}</span>
  );

  const onLongPress = useCallback(() => {
    dispatch(toggleEasterEgg());
    dispatch(notify((easterEgg)
      ? t`Easter Egg OFF`
      : t`Easter Egg ON`));
  }, [easterEgg, dispatch]);
  const refCallback = useLongPress(null, onLongPress, 1000);

  const tabs = [
    ['info', t`Info`],
    ['rules', t`Rules`],
    ['controls', t`Controls`],
    ['iid', t`IID`],
    ['terms', t`Terms`],
  ];

  return (
    <div className="content userarea help-area">
      <nav className="userarea-tabs help-tabs" aria-label={t`Help sections`}>
        {tabs.map(([tab, label]) => (
          <button
            type="button"
            key={tab}
            className={`userarea-tab${activeTab === tab ? ' active' : ''}`}
            aria-pressed={activeTab === tab}
            onClick={() => setActiveTab(tab)}
          >
            {label}
          </button>
        ))}
      </nav>

      {activeTab === 'info' && (
        <section className="userarea-panel help-section help-info-section">
          <div className="help-welcome-head">
            <img
              className="help-logo"
              alt="PixelStates"
              src={cdn`/logo.svg`}
              ref={refCallback}
            />
            <h2>Welcome to Pixelstates</h2>
          </div>

          <p>
            A pixel game to conquer, build and make your arts, be friends with people. Pixelstates is a revolutionary site.
          </p>

          <p>
            Pixelstates stands out from other games by redefining the criterias, our criterias are:
          </p>
          <ul className="help-list">
            <li>Our staff represents PSF, any wrongdoing will not be tolerated.</li>
            <li>Anybody tries to abuse their powers, will lose these powers. Justness is the principle.</li>
            <li>PSF is not a politically correct site.</li>
            <li>We actually listen to our community. And develop the game.</li>
          </ul>

          <p>Our game has two limits on painting:</p>
          <ul className="help-list">
            <li>Painting Children is not allowed, Pedos can get the fuck out.</li>
            <li>NSFW paintings are not allowed.</li>
          </ul>

          <p>
            Our game is a visionary site and we have a lot of unique features of our own, Soundtracks, In-game YT music feature, Coin system, advanced diplomacy and warfare are our top notch features. Our main canvas is my favourite one, pixel cooldown there is 1/0,5 means that painted pixels will cost 1 second per pixel and virgin pixels will cost half a second per pixel to paint.
          </p>
        </section>
      )}

      {activeTab === 'rules' && (
        <div className="help-rules-stack">
          <section className="userarea-panel help-section help-rule-section">
            <h3 className="help-rule-category">🌐 WEBSITE RULES</h3>

            <div className="help-rule-item">
              <h4>Proxy, VPN &amp; Bot Usage</h4>
              <p>The usage of proxies, VPNs and automated bots is strictly prohibited.</p>
              <ul className="help-list">
                <li>Proxy Usage: 28-day ban (appeal available after 7 days).</li>
                <li>Bot Usage: 15-day ban.</li>
              </ul>
            </div>

            <div className="help-rule-item">
              <h4>NSFW Content</h4>
              <p>NSFW content is strictly prohibited. Any artwork created solely for pornographic purposes is considered NSFW.</p>
              <ul className="help-list">
                <li>Punishment: 1 day – 1 week ban, depending on severity.</li>
              </ul>
            </div>

            <div className="help-rule-item">
              <h4>Doxxing</h4>
              <p>Doxxing is strictly prohibited both in-game and within the server.</p>
              <ul className="help-list">
                <li>Punishment: Permanent ban. An appeal may be considered only with the victim&apos;s consent.</li>
              </ul>
            </div>

            <div className="help-rule-item">
              <h4>Multi-Device Limit</h4>
              <p>Using more than 3 devices is prohibited.</p>
              <ul className="help-list">
                <li>Punishment: 1 week – 1 month ban, depending on severity.</li>
              </ul>
            </div>

            <div className="help-rule-item">
              <h4>Sinking</h4>
              <p>Sinking is prohibited.</p>
              <ul className="help-list">
                <li>Punishment: Rollback.</li>
              </ul>
            </div>

            <div className="help-rule-item">
              <h4>Gore</h4>
              <p>Gore content is prohibited.</p>
              <ul className="help-list">
                <li>Punishment: 3-day ban.</li>
              </ul>
            </div>

            <div className="help-rule-item">
              <h4>Historical Figures</h4>
              <p>All historical figures are allowed without exceptions.</p>
            </div>
          </section>

          <section className="userarea-panel help-section help-rule-section">
            <h3 className="help-rule-category">💬 GAME CHAT RULES</h3>

            <div className="help-rule-item">
              <h4>Inappropriate Content</h4>
              <p>Gore, CSAM and pedophilic jokes are strictly prohibited.</p>
              <ul className="help-list">
                <li>Punishment: Depends on severity.</li>
              </ul>
            </div>

            <div className="help-rule-item">
              <h4>Spamming</h4>
              <p>Spamming is prohibited. Advertising your faction is allowed, provided it does not become spam.</p>
              <ul className="help-list">
                <li>Punishment: 15-minute mute.</li>
              </ul>
            </div>

            <div className="help-rule-item">
              <h4>Language Restrictions</h4>
              <p>Using languages other than the designated language in the wrong channels is prohibited.</p>
              <ul className="help-list">
                <li>First violation: 10-minute mute.</li>
                <li>Repeated violations: 1-hour mute.</li>
              </ul>
            </div>
          </section>

          <section className="userarea-panel help-section help-rule-section">
            <h3 className="help-rule-category">©️ COPYRIGHT RULES</h3>

            <div className="help-rule-item">
              <h4>Claiming Copyright</h4>
              <p>To claim copyright over your artwork, submit it in 🎨│templates-and-arts.</p>
            </div>

            <div className="help-rule-item">
              <h4>Copyleft Artwork</h4>
              <p>We want PixelStates to remain visually appealing. Miscellaneous artwork (artwork without a direct connection to a specific city, state or historical figure) should be copyleft (free to use).</p>
              <p className="help-rule-note">The final decision remains at the author&apos;s discretion.</p>
            </div>

            <div className="help-rule-item">
              <h4>Copyright Permissions</h4>
              <p>To request or grant permission to use copyrighted artwork, use 🖼️│art-use-request.</p>
            </div>

            <div className="help-rule-item">
              <h4>Revoking Permission</h4>
              <p>To revoke previously granted permission to use your artwork, you must provide at least 3 days&apos; notice.</p>
            </div>

            <div className="help-rule-item">
              <h4>Copyright Violations</h4>
              <p>Using copyrighted artwork without permission will result in a rollback.</p>
            </div>
          </section>

          <section className="userarea-panel help-section help-rule-section">
            <h3 className="help-rule-category">🤝 NAP RULES</h3>

            <div className="help-rule-item">
              <h4>What is a NAP?</h4>
              <p>NAP (Non-Aggression Pact) is an agreement between player factions establishing terms of non-aggression to prevent future conflicts or end existing ones.</p>
            </div>

            <div className="help-rule-item">
              <h4>What is an Armistice?</h4>
              <p>Armistice is an agreement to temporarily freeze ongoing conflicts. Armistices are more limited in scope and duration compared to NAPs.</p>
            </div>

            <div className="help-rule-item">
              <h4>NAP Regulations</h4>
              <p>NAPs apply to conflicts across all canvases and territories. Any mutually agreed terms are permitted, provided they do not violate the general game rules.</p>
              <p className="help-rule-note">Examples of permitted terms:</p>
              <ul className="help-list">
                <li>Restricting expansion into specific regions or locations.</li>
                <li>Requiring a faction to dissolve diplomatic relations with specific states.</li>
              </ul>
            </div>

            <div className="help-rule-item">
              <h4>Additional NAP Regulations</h4>
              <ul className="help-list">
                <li>Land Transfers: Transferring land through pastes as part of peace agreements is allowed, provided the receiving faction controls the territory.</li>
                <li>Extension Clauses: NAPs may include clauses allowing extensions through renegotiation on a specified date or after a specified period.</li>
                <li>Returning previously ceded territory in exchange for an extension is also permitted.</li>
                <li>Minimum Duration: 7 days.</li>
                <li>Maximum Duration: 2 months.</li>
              </ul>
              <p className="help-rule-note">Each extension is treated as a separate agreement period.</p>
            </div>

            <div className="help-rule-item">
              <h4>Armistice Regulations</h4>
              <ul className="help-list">
                <li>Armistices apply exclusively within the original territories of the participating factions.</li>
                <li>Armistices cannot extend into territories belonging to third parties.</li>
                <li>Minimum Duration: 1 day.</li>
                <li>Maximum Duration: 14 days.</li>
              </ul>
            </div>
          </section>

          <section className="userarea-panel help-section help-rule-section">
            <h3 className="help-rule-category">🗺️ MAIN MAP ANTI-BLOBBING</h3>
            <p>Blobbing on the Main Map is strictly prohibited.</p>

            <div className="help-rule-item">
              <h4>What is a Blob?</h4>
              <p>A blob is an area of land characterized by a lack of artwork, borders or meaningful effort.</p>
              <p className="help-rule-note">Examples:</p>
              <ul className="help-list">
                <li>Painting large areas without using an artwork template.</li>
                <li>Creating large, solid-colour patches of territory.</li>
                <li>Expanding territory without any intention of implementing proper artwork.</li>
              </ul>
            </div>

            <div className="help-rule-item">
              <h4>Enforcement</h4>
              <p>Any blob exceeding 10,000 pixels will receive a 3-day notice before being rolled back.</p>
            </div>

            <div className="help-rule-item">
              <h4>Exceptions</h4>
              <p>An exception may be granted to factions currently participating in a war, provided that:</p>
              <ul className="help-list">
                <li>They already have a template or are actively creating one.</li>
                <li>They can provide sufficient proof of the template&apos;s existence or development.</li>
              </ul>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'controls' && (
        <div className="help-rules-stack">
          <section className="userarea-panel help-section">
            <h3>2D {t`Controls`}</h3>
            <div className="help-controls-list">
              <div>{t`Click a color in palette to select it`}</div>
              <div>{jt`Press ${bindG} to toggle grid`}</div>
              <div>{jt`Press ${bindX} to toggle showing of pixel activity`}</div>
              <div>{jt`Press ${bindH} to toggle historical view`}</div>
              <div>{jt`Press ${bindR} to copy coordinates`}</div>
              <div>{jt`Press ${bindE} to zoom in and ${bindQ} to zoom out`}</div>
              <div>{jt`Drag ${mouseSymbol} mouse or ${touchSymbol} pan to move`}</div>
              <div>{jt`Scroll ${mouseSymbol} mouse wheel or ${touchSymbol} pinch to zoom`}</div>
              <div>{jt`Hold left ${bindShift} for pencil (to place while moving mouse)`}</div>
              <div>{jt`${mouseSymbol} Left click or ${touchSymbol} tap to place a pixel`}</div>
              <div>{jt`Click ${mouseSymbol} middle mouse button or ${touchSymbol} long-tap to select current hovering color`}</div>
            </div>
          </section>

          <section className="userarea-panel help-section">
            <h3>3D {t`Controls`}</h3>
            <div className="help-controls-list">
              <div>{jt`${mouseSymbol} Hold left mouse button and drag mouse to rotate`}</div>
              <div>{jt`${mouseSymbol} Scroll mouse wheel or hold ${mouseSymbol} middle mouse button and drag to zoom`}</div>
              <div>{jt`${mouseSymbol} Right click and drag mouse to pan`}</div>
              <div>{jt`${mouseSymbol} Left click or ${touchSymbol} tap to place a pixel`}</div>
              <div>{jt`${mouseSymbol} Right click or ${touchSymbol} double-tap to remove a pixel`}</div>
              <div>{jt`Click ${mouseSymbol} middle mouse button or ${touchSymbol} long-tap to select current hovering color`}</div>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'iid' && (
        <section className="userarea-panel help-section">
          <h3>{t`Identifiers`}</h3>
          <p>{t`If you talk to moderators or administrators, you might get asked for one of the following identifiers:`}</p>
          <div className="help-rule-item">
            <h4>IID</h4>
            <GetIID />
          </div>
          {(userId > 0) && (
            <Fragment key="cui">
              <div className="help-rule-item">
                <h4>UID</h4>
                <p><ClipboardCopyField text={userId} /></p>
              </div>
            </Fragment>
          )}
        </section>
      )}

      {activeTab === 'terms' && (
        <div className="help-rules-stack">
          <section className="userarea-panel help-section">
            <h3>{t`Legal Requests`}</h3>
            <p>{jt`For any legal issues, please contact ${mailLink}. If you want to delete your data, simply delete your account, this in fact wipes all privacy relevant traces. Your placed pixels will of course not be deleted.`}</p>
            <p>{t`You are a teacher and a pupil is playing this game, despite it not being suitable for them? Send us an email.`}</p>
            <p className="modalinfo">Matrix ({t`recommended`}): <a href="./guilded" target="_blank" rel="noopener noreferrer">{t`Invited to Chat`}</a></p>
            <p className="modalinfo">{jt`PixelStates is a community canvas based on PixelPlanet. View the source on ${gitLink} or ${downloadHereLink}.`}</p>
            <p className="modalinfo">{jt`We are Libre Software under the ${agplLink}, `}<a href="/legal/summarized.html" target="_blank" rel="noopener noreferrer">{t`check compliance here`}</a>.</p>
          </section>

          <section className="userarea-panel help-section">
            <h3>{t`Banned? Detected as Proxy?`}</h3>
            <p>{jt`If you got detected as proxy, but you aren't using one, or think that you got wrongfully banned, please go to our ${guildedLink} or send us an e-mail to ${mailLink} and, in case of a ban, include the BID you got in the ban message.`}</p>
            <p>{
              /* t: modlogLink has the text "Moderation Log" */
              jt`Actions taken by moderators on the canvas can be seen in the ${modlogLink}.`
            }</p>
          </section>

          <section className="userarea-panel help-section">
            <h3>{t`Map Data`}</h3>
            <p>{t`The bare map data that we use, together with converted OpenStreetMap tiles for orientation, can be downloaded from mega.nz here: `}<a href="https://pixelplanet.fun/pixelplanetmap.zip">pixelplanetmap.zip</a> (422MB)</p>
            <h3>{t`For Developers`}</h3>
            <p>{t`You can connect other applications to PixelStates for OAuth / OIDC login. See here: `}<a href={u`/oidc/register`}>{t`OpenID Connect Client registration`}</a></p>
          </section>

          <section className="userarea-panel help-section">
            <h3>Palette Credits</h3>
            <p>
              {jt`We thank the following artists, who made their palettes available to the public on`}&nbsp;
              <a href="https://lospec.com/">lospec.com</a>
            </p>
            <p>{jt`Credit for the Palette of the Moon goes to ${starhouseLink}.`}</p>
            <p>{jt`Credit for the Palette of the Top10 canvas goes to ${vinikLink}.`}</p>
            <p>{jt`Credit for the Palette of the 2bit canvas goes to ${donendoLink}.`}</p>
          </section>
        </div>
      )}
    </div>
  );
};

export default Help;
