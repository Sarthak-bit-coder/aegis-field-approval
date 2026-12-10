// Ties one call to one module on one drone, and says what is still missing. Pure functions, so tests run with no page.
// Order of trust: keyword rules read the call, the call AI gives a second reading (call-ai.js), the fleet rules pick the pair, and a named person approves. Nothing in this file can
// approve or move anything. "Set aside" only means the app has chosen the slot: the dock stays still until a signed approval arrives.

// Things worth telling the officer. They never change the pick. Our own word list, not a trained model.
const HEARD = [
  ['a weapon', /\b(gun|knife|shots?|shooting|shooter|armed|weapon)\b/i],
  ['fire or smoke', /\b(on fire|flames|smoke|burning|explosion)\b/i],
  ['power lines', /\b(power ?lines?|electrocut\w+|live wire)\b/i],
  ['moving traffic', /\b(highway|freeway|motorway|traffic)\b/i],
  ['a child', /\b(child|kid|baby|infant|toddler)\b/i],
];
export const heard = (text) => HEARD.filter(([, re]) => re.test(text)).map(([name]) => name);

/**
 * a: result of assess(), or null before a call is read. pick: result of matchFleet(). Returns the five links, in order:
 * { state: 'todo' | 'ok' | 'warn' | 'bad', title, detail }.
 */
export function chain({ incident, a = null, pick = null, slot = -1, droneName = (d) => d, tagOk = false, officer = '', mayApprove = true, done = null, hint = '' }) {
  const best = a && !a.abstain ? pick?.best : null, go = a?.flight?.go;
  return [
    { state: 'ok', title: incident ?? 'Call', detail: 'This call is on the record from here to the approval' },
    !a ? { state: 'todo', title: 'Read the call', detail: 'Keyword rules first, then our call AI' }
      : a.abstain ? { state: 'warn', title: 'Needs a person', detail: hint ? `The AI suggests ${hint}. You choose` : 'The words are not clear enough. Choose a module' }
        : { state: 'ok', title: a.name, detail: a.byPerson ? 'Chosen by a person' : `Request accepted on ${a.evidence.map((w) => `"${w}"`).join(', ')}` },
    best ? { state: best.verdict === 'warn' ? 'warn' : 'ok', title: best.module, detail: done === 'approved' ? `Released to the dock${slot >= 0 ? ` from slot ${slot + 1}` : ''}` : `Set aside${slot >= 0 ? ` in slot ${slot + 1}` : ''}. ${done ? 'It stays in the dock' : 'Nothing moves yet'}` }
      : a && !a.abstain ? { state: 'bad', title: 'No module', detail: 'Nothing of this type can launch' } : { state: 'todo', title: 'Pick a module', detail: 'Checked for date, charge, seat and weight' },
    best && go === false ? { state: 'bad', title: droneName(best.drone), detail: 'The weather is a no-go' }
      : best ? { state: go === null ? 'warn' : 'ok', title: droneName(best.drone), detail: go === null ? 'Weather not checked. Look yourself' : 'Weather is within limits' }
        : { state: 'todo', title: 'Recommend a drone', detail: 'Compared on time, weight and hover' },
    done ? { state: done === 'approved' ? 'ok' : 'bad', title: done === 'approved' ? 'Approved' : done === 'rejected' ? 'Rejected' : 'Refused', detail: officer ? `By ${officer}` : '' }
      : { state: 'todo', title: 'A person approves', detail: needs({ a, best, go, tagOk, officer, mayApprove }) },
  ];
}

/** What is left before the Approve button works, as one sentence. */
export function needs({ a, best, go, tagOk, officer, mayApprove = true }) {
  if (!mayApprove) return 'Your role cannot approve a launch';
  if (!a) return 'Start with Get suggestion';
  if (a.abstain) return 'Choose a module first';
  if (!best) return 'No module can launch';
  if (go === false) return 'Blocked by the weather';
  const left = [!tagOk && 'scan the tag', !officer && 'enter your officer ID'].filter(Boolean);
  return left.length ? `Still to do: ${left.join(' and ')}` : 'Ready for your decision';
}
