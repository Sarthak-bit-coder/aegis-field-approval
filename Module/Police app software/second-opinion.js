// Page side of the LLM second opinion. Sends the call text and the scored model's result to the server function and returns
// plain text to show. Advisory only: the page never uses the answer to approve or block anything.
export async function askSecondOpinion(text, a, fetchImpl = globalThis.fetch, url = '/api/second-opinion') {
  const summary = { type: a.type, name: a.name, confidence: a.confidence, evidence: a.evidence, notes: a.notes, flightGo: a.flight.go, canApprove: a.canApprove };
  try {
    const r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, summary }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && typeof j.text === 'string') return { ok: true, text: j.text };
    return { ok: false, reason: r.status === 503 ? 'Not set up on this server (no model key).' : r.status === 404 ? 'Not available on this host.' : String(j.error ?? `server returned ${r.status}`) };
  } catch { return { ok: false, reason: 'Could not reach the server.' }; }
}
