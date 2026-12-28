// Event log in Baserow, sent through a public form so no API token is ever in this code.
// Paste the form's share link between the quotes. Blank = logging off.
export const FORM_LINK = 'https://baserow.io/form/Wqmzx2w6VXCKqqiiC2UTlYdBoxFHNpboGD54yFpXnl8';
// app.js logs from the live site only; tests/log-test.html sends a test entry from a local preview
export const live = location.hostname === 'kw86er.github.io';

// The form needs fields with these names: Type, Details, Link, Version
export async function logEvent(type, details, link, form = FORM_LINK) {
  const slug = form.split(/[?#]/)[0].replace(/\/+$/, '').split('/').pop();
  if (!slug) return false;
  const url = `https://api.baserow.io/api/database/views/form/${slug}/submit/`;
  const meta = await fetch(url);
  if (!meta.ok) throw new Error(`Form not found (${meta.status})`);
  const ids = Object.fromEntries((await meta.json()).fields.map(f => [f.name, f.field.id]));
  const values = { Type: type, Details: details, Link: link, Version: '0.9' };
  const body = Object.fromEntries(
    Object.entries(values)
      .filter(([k]) => ids[k])
      .map(([k, v]) => [`field_${ids[k]}`, v])
  );
  if (!Object.keys(body).length) throw new Error('The form has none of the expected fields');
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  // Baserow names the field it refused
  if (!res.ok) throw new Error(`Log rejected (${res.status}): ${await res.text()} Fields: ${JSON.stringify(ids)}`);
  return true;
}
