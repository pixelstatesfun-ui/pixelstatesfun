/*
 * Canvas tools, in the order they are shown. To add one, create a file here
 * and add it to the list. A tool is an object:
 *   id, icon, label()   how the button looks (icon: see ../icons.jsx)
 *   hint()              one line of help under the title
 *   lvl                 minimal user level
 *   needs               'area' (both corners), 'corner' (top-left) or 'none'
 *   danger              true, or a function(ctx), asks to tap twice
 *   Options             settings UI, receives the context, writes ctx.setOpt
 *   ready(ctx)          false keeps the run button disabled
 *   run(ctx)            sends the request, resolves with the server's answer
 *   Panel               instead of Options + run: draws everything itself
 */
import select from './select.jsx';
import watch from './watch.jsx';
import protect from './protect.jsx';
import image from './image.jsx';
import fill from './fill.jsx';
import replace from './replace.jsx';
import rollback from './rollback.jsx';
import clean from './clean.jsx';

export default [
  select, watch, protect, image, fill, replace, rollback, clean,
];
