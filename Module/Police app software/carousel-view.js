// A top view of the dock's carousel. The lift is at the top of the picture, so the chosen cup turns there once the dock has the approval.
const DEG = 72, at = (slot, r) => { const a = (slot * DEG - 90) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)].map((n) => n.toFixed(1)); };

/** slots: module ids in slot order, null when empty. turned: the cup is under the lift. */
export function carouselSvg(slots, chosen, turned, esc) {
  const deg = turned ? -chosen * DEG : 0;
  const cups = Array.from({ length: 5 }, (_, i) => { const [x, y] = at(i, 62), id = slots[i];
    return `<g transform="translate(${x} ${y})" class="cup${i === chosen ? ' on' : ''}${id ? '' : ' empty'}"><circle r="27"/><g class="upright"><text y="-2">${id ? esc(id) : 'empty'}</text><text y="12" class="n">slot ${i}</text></g></g>`; }).join('');
  return `<svg class="carousel" viewBox="-104 -122 208 224" role="img" aria-label="${chosen < 0 ? 'Carousel' : `Carousel: ${esc(slots[chosen])} in slot ${chosen} is ${turned ? 'under the lift' : 'waiting'}`}" style="--turn:${deg}deg">
    <circle r="98" class="plate"/><path d="M-34 -96 h68 v68 h-68 z" class="lift"/><text y="-106" class="n">lift</text><g class="ring">${cups}</g><circle r="9" class="hub"/></svg>`;
}
export const turnTo = (svg, slot) => svg?.style.setProperty('--turn', `${-slot * DEG}deg`);
