// A phone call that becomes a summary for the officer. shortcut: the calls below are made up and play inside this page. A real number needs
// a phone company that sends the words here through a server (docs/PHONE-AND-DRONE-LINKS.md). Everything after the words arrive is the same:
// keyword rules first, then the call AI, both inside this page. The summary describes a call. It can never choose, approve or move anything.
import { heard } from './link-call.js';

export const PHONE_CALLS = [
  { id: 'TEL-5001', from: '(555) 555-0142', loc: [37.5531, -121.9712], lines: ['Hello? I need help, it is my brother.', 'He took some pills and I think he overdosed.', 'He will not wake up and his lips are blue.', 'We are at 1420 Oak Street, upstairs.'] },
  { id: 'TEL-5002', from: '(555) 555-0177', loc: [37.5478, -121.9761], lines: ['Hi, there was a crash, my friend is hurt.', 'His leg is bleeding a lot, the blood is spurting.', 'We are by the highway and cars are going past.', 'Please hurry.'] },
];

/** said: result of assess(). read: result of readCall(), or null when the AI could not load. types: modules the app knows. */
export function summarise(call, text, said, read, types) {
  const list = (a) => [...new Set(a)].join(', ');
  return [
    ['Caller', call.from],
    ['What happened', read?.callType && read.callType !== 'unclear' ? read.callType : 'Not clear yet'],
    ['People', list(read?.injuries ?? []) || 'Nothing heard yet'],
    ['Dangers', list([...heard(text), ...(read?.hazards ?? [])]) || 'None heard. Ask the caller'],
    ['Place', read?.location ?? 'Not said. Ask the caller'],
    ['Keyword rules', said.abstain ? 'Not clear, so a person chooses' : types[said.type] ?? said.type],
  ];
}
