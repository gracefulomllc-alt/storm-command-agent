// Good Knight shared icons. Line icons, 24px grid, stroke follows text color.
(function () {
  const P = {
    shield: '<path d="M12 3 4.5 6v5.5c0 4.4 3 8 7.5 9.5 4.5-1.5 7.5-5.1 7.5-9.5V6z"/><path d="M12 8v8M9 11h6"/>',
    storm: '<path d="M6 16.3A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 .5 9"/><path d="m13 12-3 5h4l-3 5"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 15v3M12 10v8M17 6v12"/>',
    team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.7c2 .7 3.2 2.4 3.5 5.3"/>',
    desk: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="m9 13 2 2 4-4"/>',
    history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    door: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17"/><path d="M3 21h18"/><circle cx="14.5" cy="12.5" r=".8"/>',
    map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    pen: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    bell: '<path d="M6 17v-6a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21h4"/>',
    hail: '<path d="M6 14.3A6 6 0 1 1 15.7 8H17a4 4 0 0 1 .5 7.9"/><circle cx="8" cy="19" r=".9"/><circle cx="12" cy="21" r=".9"/><circle cx="16" cy="19" r=".9"/>',
    pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/>',
    truck: '<path d="M3 16V6h11v10M14 9h4l3 3v4h-3"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
    home: '<path d="M4 11 12 4l8 7v9H4z"/><path d="M10 20v-5h4v5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    pause: '<path d="M9 5v14M15 5v14"/>',
    coffee: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10h2a2.5 2.5 0 0 1 0 5h-2M8 3v3M12 3v3"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 4v4h-4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
    dots: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  };
  function icon(name, size) {
    const s = size || 22;
    return `<svg class="ic-svg" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
  }
  function hydrate(root) {
    (root || document).querySelectorAll('i.ic[data-i]').forEach(el => {
      el.innerHTML = icon(el.dataset.i, +el.dataset.s || 22);
      el.removeAttribute('data-i');
    });
  }
  window.GK = { icon, hydrate };

  // ---- theme: lighter dark by default, light on request. Set before first paint. ----
  const root = document.documentElement;
  function getTheme() { try { return localStorage.getItem('gk:theme') || 'dark'; } catch (e) { return 'dark'; } }
  function setTheme(t) { root.dataset.theme = t; try { localStorage.setItem('gk:theme', t); } catch (e) {} }
  root.dataset.theme = getTheme();
  const meta = () => { let m = document.querySelector('meta[name="theme-color"]'); if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); } m.content = root.dataset.theme === 'light' ? '#FFFFFF' : '#26344A'; };

  // ---- shared navigation ----
  const MAIN = [
    { href: '/', label: 'Home', icon: 'home', match: ['/', '/index.html'] },
    { href: '/send.html', label: 'Where to send', short: 'Send', icon: 'pin', match: ['/send.html'] },
    { href: '/storms.html', label: 'Storms', icon: 'storm', dock: false, match: ['/storms.html'] },
    { href: '/map.html', label: 'Door map', short: 'Doors', icon: 'door', match: ['/map.html'] },
    { href: '/lookup.html', label: 'Address check', short: 'Look up', icon: 'search', match: ['/lookup.html'] },
    { href: '/team.html', label: 'Team', icon: 'team', match: ['/team.html'] },
    { href: '/desk.html', label: 'Manager Desk', short: 'Desk', icon: 'desk', match: ['/desk.html'] },
  ];
  const MORE = [
    { href: '/rep.html', label: 'Rep check-in' },
    { href: '/playbook.html', label: 'Canvasser playbook' },
    { href: '/interviews.html', label: 'Interview templates' },
  ];
  // Pages with their own full-screen layout, or meant for candidates, get no bar.
  const NO_SHELL = ['/map.html', '/survey.html', '/style-quiz.html', '/culture-fit.html', '/area-report.html', '/rep.html'];
  function shell() {
    const path = location.pathname.replace(/\/index\.html$/, '/') || '/';
    if (NO_SHELL.includes(path) || document.body.hasAttribute('data-no-shell')) return;
    const cur = it => it.match.includes(path) ? ' aria-current="page"' : '';
    const bar = document.createElement('div');
    bar.className = 'gkbar'; bar.setAttribute('role', 'navigation'); bar.setAttribute('aria-label', 'Main');
    bar.innerHTML =
      `<a class="gkbrand" href="/">${icon('shield', 24)}<span>Good Knight</span></a>` +
      `<div class="gklinks">${MAIN.map(i => `<a href="${i.href}"${cur(i)}>${icon(i.icon, 18)}${i.label}</a>`).join('')}</div>` +
      `<span class="gkspace"></span>` +
      `<details class="gkmore"><summary aria-label="More pages">${icon('dots', 22)}<span class="gkmoretxt" style="display:none">More</span></summary><div class="gkmenu">${MORE.map(i => `<a href="${i.href}">${i.label}</a>`).join('')}</div></details>` +
      `<button class="gktheme" type="button" aria-label="Switch between dark and light screens"></button>`;
    const dock = document.createElement('div');
    dock.className = 'gkdock'; dock.setAttribute('role', 'navigation'); dock.setAttribute('aria-label', 'Pages');
    dock.innerHTML = MAIN.filter(i => i.dock !== false).map(i => `<a href="${i.href}"${cur(i)}><span class="ic">${icon(i.icon, 22)}</span>${i.short || i.label}</a>`).join('');
    document.body.classList.add('gk-shell');
    document.body.prepend(bar);
    document.body.appendChild(dock);
    const tb = bar.querySelector('.gktheme');
    const paint = () => { tb.innerHTML = icon(root.dataset.theme === 'light' ? 'moon' : 'sun', 20); tb.title = root.dataset.theme === 'light' ? 'Switch to dark' : 'Switch to light'; meta(); };
    tb.addEventListener('click', () => { setTheme(root.dataset.theme === 'light' ? 'dark' : 'light'); paint(); });
    paint();
    document.addEventListener('click', e => { const d = bar.querySelector('.gkmore'); if (d && d.open && !d.contains(e.target)) d.open = false; });
  }
  document.addEventListener('DOMContentLoaded', () => { hydrate(); shell(); meta(); });
})();
