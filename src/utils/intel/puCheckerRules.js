/*
 * pure rules for PuChecker integration
 */

export const CSV_HEADER = 'ip,class,source,labeled_at\n';

export function csvRow(ip, label, source) {
  return `${ip},${label},${source},${new Date().toISOString().slice(0, 19)}Z\n`;
}

/*
 * @param result /check response
 * @param mode 'auto' (count only after the model was trained), 'on', 'off'
 */
export function buildPuCheckerVote(result, mode = 'auto') {
  const trained = String(result?.model?.version || '').startsWith('m-');
  const counts = mode === 'on' || (mode === 'auto' && trained);
  const kind = result?.classification || 'unknown';
  let status = 'unavailable';
  if (result?.is_proxy) {
    status = 'proxy';
  } else if (kind === 'clean' && result.confidence >= 0.6) {
    status = 'clean';
  } else if (kind === 'datacenter') {
    status = 'context';
  }
  const detail = `classification=${kind} risk=${result?.risk_score ?? '?'}`
    + ` model=${result?.model?.version || '?'}`;
  return {
    name: 'PuChecker',
    status: counts ? status : 'unavailable',
    flagged: counts && status === 'proxy',
    type: counts && status === 'proxy' ? kind : null,
    detail: counts ? detail : `shadow: ${detail}`,
  };
}

/*
 * A label only when independent providers agree, so one inaccurate database
 * cannot teach the model its mistakes.
 * @return class string or null if in doubt
 */
export function deriveTeacherLabel(votes) {
  const count = (status) => votes.filter((v) => v.status === status);
  const proxy = count('proxy');
  const clean = count('clean');
  const context = count('context');

  if (proxy.length >= 2 && !clean.length) {
    const types = votes.filter((v) => v.status !== 'unavailable')
      .map((v) => String(v.type || '').toLowerCase());
    if (types.includes('tor')) return 'tor';
    if (types.some((t) => t === 'vpn' || t === 'privacy_relay')) return 'vpn';
    if (types.some((t) => t.includes('residential'))) {
      return 'residential_proxy';
    }
    if (types.some((t) => /mobile|wireless|cellular/.test(t))) {
      return 'mobile_proxy';
    }
    return 'open_proxy';
  }
  if (proxy.length) return null;
  if (clean.length >= 3 && !context.length) return 'clean';
  if (context.length >= 2 && context.every(
    (v) => /hosting|data ?center/i.test(v.type || ''),
  )) {
    return 'datacenter';
  }
  return null;
}
