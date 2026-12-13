/*
 * The table the watch tool answers with. The server sends the columns, the
 * type of each column and the rows, CELLS decides how a type is drawn.
 * Column 0 is only the row key and is not shown.
 */
import { Fragment } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { t } from 'ttag';

import copyTextToClipboard from '../../../utils/clipboard.js';
import { cdn } from '../../../utils/utag.js';

const NONE = 'N/A';

function codeColor(code) {
  if (code === 9) return 'yellow'; // stack used up
  if (code === 10) return 'orange'; // captcha
  if (code > 0) return 'red'; // other error
  return '#8eff8e';
}

function Copyable({ text, shown = text, title }) {
  return (
    <span
      role="button"
      tabIndex={0}
      className="modallink"
      title={title || t`Copy to Clipboard`}
      onClick={() => copyTextToClipboard(text)}
      onKeyDown={(e) => e.key === 'Enter' && copyTextToClipboard(text)}
    >{shown}</span>
  );
}

function Selectable({ value, ctx, children }) {
  return (
    <div className="checkcontainer">
      <input
        type="checkbox"
        value={value}
        checked={ctx.checked.has(value)}
        onChange={ctx.toggle}
      />
      {children}
    </div>
  );
}

/* type: (value, row, ctx) => table cell content */
const CELLS = {
  ts: (val) => {
    const date = new Date(val);
    const pad = (n, len = 2) => String(n).padStart(len, '0');
    const clock = [date.getHours(), date.getMinutes(), date.getSeconds()]
      .map((n, i) => (i ? pad(n) : n)).join(':');
    return (
      <td title={date.toLocaleDateString()}>
        {`${clock}.${pad(date.getMilliseconds(), 3)}`}
      </td>
    );
  },
  clr: (val, cid, ctx) => {
    const rgb = ctx.canvases[cid]?.colors?.[val];
    if (!rgb) return <td>{val}</td>;
    return (
      <td style={{ backgroundColor: `rgb(${rgb[0]},${rgb[1]},${rgb[2]})` }}>
        {val}
      </td>
    );
  },
  coord: (val, cid, ctx) => (
    <td><a href={`./#${ctx.canvases[cid]?.ident},${val},47`}>{val}</a></td>
  ),
  flag: (val) => (
    <td title={val}>
      <img
        className="mt-flag"
        alt={val}
        src={cdn`/cf/${val.toLowerCase()}.gif`}
      />
    </td>
  ),
  cid: (val, cid, ctx) => <td>{ctx.canvases[val]?.ident}</td>,
  code: (val) => (
    <td style={{ backgroundColor: codeColor(Number(val)) }}>{val}</td>
  ),
  cidr: (val) => (
    <td>
      <Copyable text={val.slice(0, val.indexOf('/'))} shown={val} />
    </td>
  ),
  uuid: (val, cid, ctx) => (
    <td>
      <Selectable value={val} ctx={ctx}>
        <Copyable text={val} />
      </Selectable>
    </td>
  ),
  user: (val, cid, ctx) => {
    const sep = val.lastIndexOf(',');
    if (sep === -1) return <td><span>{val}</span></td>;
    const uid = val.slice(sep + 1);
    return (
      <td>
        <Selectable value={uid} ctx={ctx}>
          <Copyable
            text={uid}
            shown={`${val.slice(0, sep)} [${uid}]`}
            title={t`Copy UserId to Clipboard`}
          />
        </Selectable>
      </td>
    );
  },
};

function compare(a, b) {
  if (typeof a === 'string' && typeof b === 'string') {
    return a.localeCompare(b);
  }
  const x = !a || a === NONE ? 0 : a;
  const y = !b || b === NONE ? 0 : b;
  if (x < y) return -1;
  return x > y ? 1 : 0;
}

export default function WatchTable({ table, canvasId, canvases }) {
  const { columns, types, rows } = table;
  const [sortBy, setSortBy] = useState(0);
  const [ascending, setAscending] = useState(true);
  const [checked, setChecked] = useState(() => new Set());

  const sorted = useMemo(() => {
    const out = [...rows].sort((a, b) => compare(a[sortBy], b[sortBy]));
    return ascending ? out : out.reverse();
  }, [rows, sortBy, ascending]);

  const cidColumn = types.indexOf('cid');
  const ctx = {
    canvases,
    checked,
    toggle: ({ target }) => {
      const next = new Set(checked);
      if (target.checked) next.add(target.value);
      else next.delete(target.value);
      setChecked(next);
    },
  };

  const sortColumn = (index) => {
    if (sortBy === index) setAscending(!ascending);
    else setSortBy(index);
  };

  return (
    <div className="mt-table-wrap">
      <table className="watchtable">
        <thead>
          <tr>
            {columns.slice(1).map((col, i) => (
              <th
                key={col}
                aria-sort={sortBy === i + 1
                  ? (ascending ? 'ascending' : 'descending') : 'none'}
                onClick={() => sortColumn(i + 1)}
              >{col}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const cid = cidColumn > 0 ? row[cidColumn] : canvasId;
            return (
              <tr key={row[0]}>
                {row.slice(1).map((val, i) => {
                  const type = types[i + 1];
                  const key = `${row[0]}-${columns[i + 1]}`;
                  if (val === null) return <td key={key}>{NONE}</td>;
                  const cell = CELLS[type]?.(val, cid, ctx);
                  return (
                    <Fragment key={key}>{cell || <td>{val}</td>}</Fragment>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <button
        type="button"
        disabled={!checked.size}
        onClick={() => copyTextToClipboard([...checked].join('\n'))}
      >{t`Copy Selected to Clipboard`}</button>
    </div>
  );
}
