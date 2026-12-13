/*
 * Everything the modtools say to the server goes through /api/modtools
 * as multipart form data.
 */
import { api } from '../../utils/utag.js';

function toFormData(fields) {
  const body = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== undefined && value !== null) body.append(key, value);
  });
  return body;
}

async function send(fields) {
  const resp = await fetch(api`/api/modtools`, {
    method: 'POST',
    credentials: 'include',
    body: toFormData(fields),
  });
  return { resp, text: await resp.text() };
}

/* text answer, throws with the server's message when the request failed */
export default async function postModtools(fields) {
  const { resp, text } = await send(fields);
  if (!resp.ok) throw new Error(text || `Request failed (${resp.status})`);
  return text;
}

/* JSON answer, errors come back as { error } instead of being thrown */
export async function postModtoolsJson(fields) {
  try {
    const { resp, text } = await send(fields);
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return { error: text || `Request failed (${resp.status})` };
    }
    if (!resp.ok && !data?.error && !data?.info) {
      return { error: `Request failed (${resp.status})` };
    }
    return data;
  } catch (error) {
    return { error: error.message };
  }
}
