// Every outside link in the app, in one place.
export const EXPLORER = 'https://github.com/Sarthak-bit-coder/aegis-explorer';
export const MODULES_REPO = 'https://github.com/Sarthak-bit-coder/aegis-modules';
/** The main website. Beside it in the combined build; its own address when this app is built as a separate site (vite.officer.config.js). */
export const SITE = import.meta.env?.VITE_HOME ?? '../../';

export const GROUPS = [
  ['Open source', [
    [MODULES_REPO, 'aegis-modules', 'Module designs and which drones fit'],
    [EXPLORER, 'aegis-explorer', 'The dock, firmware, app and 3D parts'],
    ['https://github.com/Sarthak-bit-coder/aegis-field-approval', 'aegis-field-approval', 'This officer app on its own'],
    [`${MODULES_REPO}/blob/main/spec/MODULE-SPEC-v1.md`, 'Module Spec v1', 'The rules every module follows'],
    [`${MODULES_REPO}/issues/new/choose`, 'Suggest a module', 'An idea is enough. Needs a GitHub account'],
  ]],
  ['Build and test', [
    [`${MODULES_REPO}/blob/main/CONTRIBUTING.md`, 'How to contribute', 'What gets in and who checks it'],
    [`${EXPLORER}/actions`, 'Automatic checks', 'Firmware and module test results'],
    [`${SITE}explore.html#print`, 'Printable parts', 'Cartridge shell and plates'],
    [`${SITE}explore.html#safety`, 'Safety', 'What could go wrong'],
  ]],
  ['Drones', [
    ['https://www.skydio.com/x10/technical-specs', 'Skydio X10', "Maker's specifications"],
    ['https://enterprise.dji.com/matrice-350-rtk/specs', 'DJI Matrice 350 RTK', "Maker's specifications"],
    ['https://www.faa.gov/uas/public_safety_gov', 'FAA public safety drones', 'Rules for US agencies'],
  ]],
  ['First aid and data', [
    ['https://www.stopthebleed.org', 'Stop the Bleed', 'Bleeding control training'],
    ['https://open-meteo.com/', 'Open-Meteo', 'Where the live weather comes from'],
    ['https://www.openstreetmap.org/copyright', 'OpenStreetMap', 'Where the map data comes from'],
  ]],
];
const out = (u) => (u.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : '');
export const linkSet = () => GROUPS.map(([h, ls]) => `<div><h3>${h}</h3><ul>${ls.map(([u, t, d]) => `<li><a href="${u}"${out(u)}>${t}<small>${d}</small></a></li>`).join('')}</ul></div>`).join('');
export const footCols = () => GROUPS.slice(0, 3).map(([h, ls]) => `<div><h2>${h}</h2><ul>${ls.map(([u, t]) => `<li><a href="${u}"${out(u)}>${t}</a></li>`).join('')}</ul></div>`).join('');
