import { t } from 'ttag';
import { Chips, Field, Notice } from '../ui.jsx';
import postModtools from '../api.js';
import { USERLVL } from '../../../core/constants.js';

function Options({ opt, setOpt, area }) {
  return (
    <>
      <Field label={t`File`}>
        <input
          type="file"
          accept="image/*"
          onChange={(e) => setOpt({ file: e.target.files[0] })}
        />
      </Field>
      <Chips
        value={opt.mode || 'build'}
        onChange={(mode) => setOpt({ mode })}
        options={[
          ['build', t`Build`],
          ['protect', t`Build + protect`],
          ['wipe', t`Wipe`],
        ]}
      />
      <Notice kind="info">
        {t`Placed at the Work Area top-left:`} {area.tl || '—'}
      </Notice>
    </>
  );
}

export default {
  id: 'image',
  icon: 'image',
  label: () => t`Image`,
  hint: () => t`Build an image on the canvas.`,
  lvl: USERLVL.MOD,
  needs: 'corner',
  /* the image is wiped over the whole area too, so ask for it */
  danger: ({ opt }) => opt.mode === 'wipe',
  Options,
  ready: ({ opt }) => !!opt.file,
  run: ({
    canvasId, area, opt,
  }) => postModtools({
    imageaction: opt.mode || 'build',
    image: opt.file,
    canvasid: canvasId,
    coords: area.tl,
  }),
};
