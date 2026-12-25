/* Breed tiles for the breed pages. Art is drawn from each breed's real in-game palette
   (base, wing, bar, neck, accent) and breed features from src/data/breeds.ts. */
(function () {
  const WILD = ['blue_bar', 'checker', 't_pattern', 'red_bar', 'grizzle', 'pied', 'ash_red', 'solid_white', 'lavender_bar', 'bronze_check', 'spread_black', 'brown_bar', 'dilute_silver', 'almond', 'golden_winged', 'mosaic', 'ice_pigeon', 'harlequin'];
  const FANCY = ['homer', 'release_dove', 'runt', 'roller', 'fantail', 'jacobin', 'frillback', 'lahore', 'archangel', 'king', 'oriental_frill', 'old_german_owl', 'pouter', 'trumpeter', 'modena', 'capuchine', 'silky_fantail'];
  const BY_ID = Object.fromEntries((window.BREEDS || []).map((b) => [b.id, b]));
  const INK = '#3E2B21';

  // Which wing marking each morph shows. Everything else follows the breed add-on/feature.
  const MARK = {
    blue_bar: 'two_bars', red_bar: 'two_bars', ash_red: 'two_bars', lavender_bar: 'two_bars', brown_bar: 'two_bars', dilute_silver: 'thin_bars', checker: 'checker', bronze_check: 'checker', t_pattern: 't_pattern', grizzle: 'dots', pied: 'pied', solid_white: 'none', spread_black: 'none', almond: 'flecks', golden_winged: 'lacing', mosaic: 'split', ice_pigeon: 'frost', harlequin: 'spangle', homer: 'two_bars', release_dove: 'none', runt: 'two_bars', roller: 'checker', fantail: 'none', jacobin: 'none', frillback: 'none', lahore: 'two_bars', archangel: 'gold_bars', king: 'two_bars', oriental_frill: 'lacing_soft', old_german_owl: 'two_bars', pouter: 'none', trumpeter: 'none', modena: 'tri_bars', capuchine: 'none', silky_fantail: 'none',
  };

  function tint(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const m = (c) => Math.round(c + (255 - c) * amt);
    return `rgb(${m(r)},${m(g)},${m(b)})`;
  }

  function svg(b) {
    const id = b.id;
    const mark = MARK[id] || 'none';
    const addon = b.addon || '';
    const feat = b.feature || '';
    const headClip = `hc-${id}`, wingClip = `wc-${id}`;
    const bodyFill = b.base, wingFill = b.wing, markFill = b.bar;
    const tailBase = { fill: b.wing, stroke: INK, 'stroke-width': 2.2, 'stroke-linejoin': 'round' };
    let back = '';
    // --- tail fan / fancy tails behind the body ---
    if (addon === 'fantail' || feat === 'modena_tail' || addon === 'frillback' && false) {
      const big = id === 'fantail' || id === 'silky_fantail';
      const n = big ? 6 : 3;
      for (let i = 0; i < n; i++) {
        const a = (big ? -92 : -62) + i * (big ? 24 : 16);
        back += `<g transform="rotate(${a} 44 66)"><ellipse cx="16" cy="66" rx="${big ? 26 : 17}" ry="${big ? 7.4 : 6.4}" fill="${wingFill}" stroke="${INK}" stroke-width="1.9"/>` + (id === 'silky_fantail' ? `<ellipse cx="6" cy="66" rx="6.4" ry="5.4" fill="${wingFill}" stroke="${INK}" stroke-width="1.7"/>` : '') + `</g>`;
      }
    }
    if (id === 'modena' || id === 'roller') {
      back += `<g transform="rotate(-52 46 64)"><ellipse cx="22" cy="64" rx="20" ry="6.5" fill="${wingFill}" stroke="${INK}" stroke-width="2"/></g>`;
    }
    if (id === 'jacobin') {
      back += `<ellipse cx="91" cy="31" rx="19" ry="15.5" fill="${wingFill}" stroke="${INK}" stroke-width="2.2"/>`;
      back += `<ellipse cx="88" cy="20" rx="10" ry="7" fill="${wingFill}" stroke="${INK}" stroke-width="2"/>`;
    }
    if (addon === 'lahore' || id === 'pouter' || id === 'king' || id === 'runt') {
      back += `<ellipse cx="83" cy="66" rx="22" ry="22" fill="${bodyFill}" stroke="${INK}" stroke-width="2.3"/>`;
    }
    if (id === 'pouter') back += `<ellipse cx="100" cy="66" rx="13" ry="13" fill="${tint(b.base, 0.25)}" stroke="${INK}" stroke-width="2.1"/>`;
    if (id === 'capuchine') {
      back += `<path d="M80 24 Q94 12 108 24 L106 36 L82 36 Z" fill="${markFill}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;
    }
    if (id === 'trumpeter' || id === 'archangel' || id === 'old_german_owl' || id === 'oriental_frill') {
      const fill = id === 'archangel' ? b.bar : wingFill;
      back += `<path d="M84 23 Q92 8 101 18 Q104 21 106 16 Q108 26 100 28 Z" fill="${fill}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;
    }

    // --- body, head, neck ---
    let body = `<ellipse cx="70" cy="62" rx="30" ry="24" fill="${bodyFill}" stroke="${INK}" stroke-width="2.4"/>`;
    // soft belly light
    body += `<ellipse cx="72" cy="70" rx="20" ry="12" fill="${tint(b.base, 0.35)}" opacity="0.55"/>`;
    let head = `<circle cx="94" cy="38" r="16" fill="${bodyFill}" stroke="${INK}" stroke-width="2.4"/>`;
    if (mark === 'split') {
      head += `<g clip-path="url(#${headClip})"><rect x="94" y="18" width="22" height="40" fill="${tint(b.wing, 0.05)}"/></g>`;
    }
    const neck = `<ellipse cx="85" cy="51" rx="12.5" ry="7" fill="${b.neck}" opacity="0.85"/>`;
    if (id === 'jacobin') body += `<ellipse cx="83" cy="47" rx="15" ry="9.5" fill="${wingFill}" stroke="${INK}" stroke-width="2"/>`;

    // --- wing markings (clipped to wing ellipse) ---
    let marks = '';
    const clip = `url(#${wingClip})`;
    if (mark === 'two_bars' || mark === 'gold_bars') {
      const fill = mark === 'gold_bars' ? '#C8A354' : markFill;
      marks += `<g clip-path="${clip}"><rect x="42" y="56" width="50" height="5.6" rx="2.4" fill="${fill}"/><rect x="42" y="66" width="50" height="5.6" rx="2.4" fill="${fill}"/></g>`;
    } else if (mark === 'thin_bars') {
      marks += `<g clip-path="${clip}"><rect x="42" y="58" width="50" height="3.4" rx="1.6" fill="${markFill}"/><rect x="42" y="66" width="50" height="3.4" rx="1.6" fill="${markFill}"/></g>`;
    } else if (mark === 'tri_bars') {
      marks += `<g clip-path="${clip}"><rect x="42" y="52" width="50" height="4.6" fill="${markFill}"/><rect x="42" y="62" width="50" height="4.6" fill="${tint(b.base, 0.55)}"/><rect x="42" y="72" width="50" height="4.6" fill="${markFill}"/></g>`;
    } else if (mark === 't_pattern') {
      marks += `<g clip-path="${clip}"><rect x="42" y="56" width="50" height="7" fill="${markFill}"/><rect x="60" y="46" width="8" height="32" fill="${markFill}"/></g>`;
    } else if (mark === 'checker') {
      let g = '';
      for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
        const x = 46 + c * 9 + (r % 2 ? 4 : 0), y = 52 + r * 8;
        g += `<rect x="${x}" y="${y}" width="7" height="6.4" rx="1.6" fill="${markFill}" opacity="0.9"/>`;
      }
      marks += `<g clip-path="${clip}">${g}</g>`;
    } else if (mark === 'dots') {
      const pts = [[50, 56], [62, 52], [74, 55], [84, 60], [54, 66], [66, 63], [78, 68], [48, 74], [60, 73], [72, 75], [82, 74], [57, 60], [69, 58]];
      marks += `<g clip-path="${clip}">` + pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2" fill="${markFill}" opacity="0.85"/>`).join('') + `</g>`;
    } else if (mark === 'pied') {
      marks += `<g clip-path="${clip}"><ellipse cx="60" cy="64" rx="17" ry="12" fill="#FFFAF0"/><ellipse cx="80" cy="70" rx="9" ry="7" fill="#FFFAF0"/></g>`;
      body += `<ellipse cx="99" cy="47" rx="5.5" ry="4" fill="#FFFAF0" opacity="0.9"/>`;
    } else if (mark === 'flecks') {
      const pts = [[50, 56], [58, 52], [66, 58], [74, 54], [82, 60], [54, 66], [63, 65], [71, 68], [79, 70], [48, 73], [70, 58], [86, 68]];
      marks += `<g clip-path="${clip}">` + pts.map(([x, y]) => `<rect x="${x}" y="${y}" width="4" height="2" rx="1" fill="${markFill}" opacity="0.8" transform="rotate(-20 ${x} ${y})"/>`).join('') + `</g>`;
    } else if (mark === 'lacing' || mark === 'lacing_soft') {
      const col = mark === 'lacing' ? '#E8D9A8' : markFill;
      marks += `<g clip-path="${clip}" fill="none" stroke="${col}" stroke-width="2" opacity="0.95">` + [50, 60, 70, 80].map((y) => `<path d="M44 ${y + 4} Q64 ${y - 4} 88 ${y + 2}"/>`).join('') + `</g>`;
    } else if (mark === 'frost') {
      const pts = [[52, 58], [64, 54], [76, 58], [56, 68], [68, 66], [80, 70], [62, 74], [74, 60]];
      marks += `<g clip-path="${clip}">` + pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4" fill="#FFFFFF" opacity="0.9"/>`).join('') + `</g>`;
    } else if (mark === 'spangle') {
      const pts = [[52, 57], [63, 53], [75, 57], [84, 63], [56, 68], [67, 65], [79, 70], [50, 74], [63, 75], [74, 76]];
      marks += `<g clip-path="${clip}">` + pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.8" fill="#F1EEE8" stroke="${INK}" stroke-width="0.9"/>`).join('') + `</g>`;
    } else if (id === 'oriental_frill') {
      for (let i = 0; i < 5; i++) marks += `<circle cx="${50 + i * 8}" cy="${74 + (i % 2 ? -1 : 1) * 2}" r="5.2" fill="${wingFill}" stroke="${INK}" stroke-width="1.7"/>`;
    }
    if (addon === 'frillback' || id === 'oriental_frill') {
      // curly feather scallops along the wing edge
      for (let i = 0; i < 5; i++) marks += `<circle cx="${49 + i * 8}" cy="${74 + (i % 2 ? -2 : 2)}" r="4.8" fill="${wingFill}" stroke="${INK}" stroke-width="1.6"/>`;
    }
    if (id === 'trumpeter' || feat === 'trumpeter_muffs') {
      marks += `<circle cx="63" cy="89" r="5.4" fill="${wingFill}" stroke="${INK}" stroke-width="1.8"/><circle cx="76" cy="89" r="5.4" fill="${wingFill}" stroke="${INK}" stroke-width="1.8"/>`;
    }
    if (id === 'archangel') {
      // metallic sheen stripe on the wing
      marks += `<g clip-path="${clip}"><rect x="42" y="70" width="50" height="4" fill="#6AB89F" opacity="0.75"/></g>`;
    }

    const wingT = 'rotate(-8 66 62)';
    const eye = `<ellipse cx="98" cy="35" rx="4.6" ry="5" fill="#fff" stroke="${INK}" stroke-width="1.5"/><circle cx="99.3" cy="35.8" r="2.6" fill="#2B2129"/><circle cx="98.2" cy="34.4" r="0.9" fill="#fff"/>`;
    const beak = `<path d="M108 40 L123 44.5 L108 49 Z" fill="${b.accent}" stroke="#7A4A40" stroke-width="1.8" stroke-linejoin="round"/><ellipse cx="106" cy="38.4" rx="4.2" ry="2.8" fill="#FFF6EF" stroke="#7A4A40" stroke-width="1.2"/>`;
    const blush = `<ellipse cx="92" cy="44.5" rx="4.2" ry="2.5" fill="${b.accent}" opacity="0.6"/>`;
    const legs = `<path d="M63 84 L62 91 M75 84 L77 91" stroke="#E68C7E" stroke-width="3" stroke-linecap="round"/><path d="M59 92 L67 92 M73 92 L82 92" stroke="#E68C7E" stroke-width="2.4" stroke-linecap="round"/>`;
    const band = id === 'homer' ? `<rect x="58" y="86" width="8" height="4" rx="1.4" fill="#fff" stroke="${INK}" stroke-width="1.2"/>` : '';
    const bg = `b-${id}`;

    return `<svg viewBox="0 0 140 96" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${b.name}">
  <defs>
    <linearGradient id="${bg}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFBF3"/><stop offset="1" stop-color="${tint(b.base, 0.72)}"/></linearGradient>
    <clipPath id="${headClip}"><circle cx="94" cy="38" r="16"/></clipPath>
    <clipPath id="${wingClip}"><ellipse cx="66" cy="62" rx="24" ry="17" transform="${wingT}"/></clipPath>
  </defs>
  <rect width="140" height="96" fill="url(#${bg})"/>
  <circle cx="70" cy="52" r="38" fill="#fff" opacity="0.45"/>
  <ellipse cx="70" cy="91" rx="34" ry="4.6" fill="${INK}" opacity="0.12"/>
  ${back}
  <path d="M47 60 L14 50 L9 64 L13 76 L48 74 Z" fill="${tailBase.fill}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
  ${body}
  ${neck}
  ${head}
  ${blush}
  ${beak}
  ${eye}
  <ellipse cx="66" cy="62" rx="24" ry="17" fill="${wingFill}" stroke="${INK}" stroke-width="2.2" transform="${wingT}"/>
  <ellipse cx="66" cy="62" rx="24" ry="17" fill="none" stroke="${INK}" stroke-width="2.2" transform="${wingT}"/>
  ${marks.replace(/<circle cx="(\d+)" cy="(\d+)" r="(4\.[0-9]|5\.[0-9])" fill="\$\{wingFill\}" stroke="\$\{INK\}"/g, '')}
  ${legs}${band}
</svg>`;
  }

  // second pass: some scallop marks must sit ABOVE the wing outline. Re-draw them on top via a small overlay.
  function overlay(b) {
    const addon = b.addon || '';
    if (addon !== 'frillback' && b.id !== 'oriental_frill') return '';
    let s = '';
    for (let i = 0; i < 5; i++) s += `<circle cx="${49 + i * 8}" cy="${74 + (i % 2 ? -2 : 2)}" r="4.8" fill="${b.wing}" stroke="${INK}" stroke-width="1.6"/>`;
    return s;
  }
  function svgFinal(b) {
    return svg(b).replace('</svg>', overlay(b) + '</svg>');
  }

  function chipFor(b) {
    if (b.origin === 'domestic' || b.origin === 'fancy') {
      if (b.id === 'homer' || b.id === 'release_dove') return '<span class="chip blue">Lost domestic</span>';
      return '<span class="chip lav">Fancy / domestic</span>';
    }
    if (b.rarity === 'common') return '<span class="chip green">Common</span>';
    if (b.rarity === 'uncommon') return '<span class="chip teal">Uncommon</span>';
    if (b.rarity === 'rare') return '<span class="chip amber">Rare</span>';
    return '<span class="chip pink">Fancy</span>';
  }
  const SUPER = { golden_winged: '★ 1% super-rare', mosaic: '★ 0.5% super-rare', harlequin: '★ 0.5% super-rare' };

  function tile(b) {
    const extra = SUPER[b.id] ? `<span class="chip coral">${SUPER[b.id]}</span>` : '';
    return `<div class="breed">
      <div class="art">${svgFinal(b)}</div>
      <h4>${b.name}</h4>
      <div class="meta">${chipFor(b)}${extra}</div>
      <p>${b.blurb}</p>
    </div>`;
  }

  function render() {
    const w = document.getElementById('breed-grid-wild');
    const f = document.getElementById('breed-grid-fancy');
    if (w) w.innerHTML = WILD.map((id) => BY_ID[id]).filter(Boolean).map(tile).join('');
    if (f) f.innerHTML = FANCY.map((id) => BY_ID[id]).filter(Boolean).map(tile).join('');
    const av = document.querySelectorAll('[data-breed-avatar]');
    av.forEach((el) => { const b = BY_ID[el.getAttribute('data-breed-avatar')]; if (b) el.innerHTML = svgFinal(b); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render); else render();
})();
