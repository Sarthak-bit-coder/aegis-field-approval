// Arm, Send and Release for drones from different makers. shortcut: every link here is a simulation. It builds the request each maker's
// system would get and shows it, but sends nothing. What each maker really allows, with sources: docs/PHONE-AND-DRONE-LINKS.md.
// Two rules hold for every link: the buttons open only after a named person approved this launch, and Release asks again over the scene.
// A Lite module has no latch of its own: the last button only records that the drone landed and a person opened it.
// Release opens our own module's latch. It never uses the drone maker's system, because most of them do not offer it.

const at = ({ lat, lon }) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
const inApp = (app) => ({ arm: () => `Get ready in ${app}. The pilot does this by hand`, send: (p) => `Fly to ${at(p)} in ${app}. The pilot does this by hand` });
export const LINKS = {
  dji: { name: 'DJI Cloud API', real: 'DJI publishes this for drones in a DJI dock. It needs a DJI developer account and the agency\'s own server.',
    arm: () => 'No separate arm step: the dock arms the drone as part of takeoff', send: (p) => `takeoff_to_point { target_latitude: ${p.lat.toFixed(5)}, target_longitude: ${p.lon.toFixed(5)} }` },
  skydio: { name: 'Skydio Cloud API', real: 'Skydio says other apps can plan missions and start flights. It needs an access token from the agency\'s Skydio account.',
    arm: () => 'No separate arm step: the drone arms when the mission starts', send: (p) => `Start a mission to ${at(p)}` },
  mavlink: { name: 'MAVLink (ArduPilot, PX4)', real: 'An open standard, so this is the one a student team can really test. It needs a radio link and a small program beside it.',
    arm: () => 'MAV_CMD_COMPONENT_ARM_DISARM, param1 = 1 (safety checks stay on)', send: (p) => `MAV_CMD_NAV_TAKEOFF, then MAV_CMD_DO_REPOSITION to ${at(p)}` },
  parrot: { name: 'Parrot Olympe', real: 'Parrot\'s own toolkit for a computer next to the pilot. It needs no key, but it does not run in a browser.',
    arm: () => 'No separate arm step: the motors start with TakeOff()', send: (p) => `TakeOff(), then moveTo(${at(p)})` },
  brinc: { name: 'BRINC LiveOps', real: 'BRINC has an open API for partners, but we found nothing that says it lets another app fly the drone.', ...inApp('LiveOps') },
  hand: { name: "The maker's own app", real: 'Works with any drone today: the pilot flies it, and this page keeps the record.', ...inApp("the maker's app") },
};
export const linkFor = (drone) => drone?.link ?? ({ 'X10-1': 'skydio', 'M4TD-1': 'dji' }[drone?.id] ?? 'hand');

export const ORDER = ['arm', 'send', 'release'];
/** One approved flight. drop(): asks the module whether its own time window is still open, and opens it once if so. */
export class Flight {
  step = 0; closed = false;
  constructor({ link, to, approved, drop, lite = false }) {
    if (approved !== true) throw new Error('a person must approve the launch first');
    Object.assign(this, { link: LINKS[link] ?? LINKS.hand, to, drop, lite });
  }
  get next() { return this.closed ? null : ORDER[this.step] ?? null; }
  /** -> { ok, sent } or { ok: false, why }. sent: the request a real link would carry. clear: the person's word that the spot is clear. */
  press(what, { clear = false } = {}) {
    if (what !== this.next) return { ok: false, why: 'That step is not next' };
    if (what === 'send' && !this.to) return { ok: false, why: 'Enter where the call is first' };
    if (what === 'release') {
      if (clear !== true) return { ok: false, why: this.lite ? 'Check that the drone has landed and tick the box first' : 'Look at the drop spot and tick the box first' };
      if (!this.lite && !this.drop()) { this.closed = true; return { ok: false, why: 'The module closed itself because its time ran out. Bring the drone back and approve again' }; }
    }
    this.step++;
    return { ok: true, sent: what === 'release' ? this.lite ? 'Nothing. A person beside the drone opens the strap' : 'Open the latch on our module' : this.link[what](this.to) };
  }
}
