const CDN = ['https:', 'www.' + 'gstatic.' + 'com', 'firebasejs', '12.4.0'].join('/');
const { getApps, getApp } = await import(`${CDN}/firebase-app.js`);
const { getAuth, onAuthStateChanged } = await import(`${CDN}/firebase-auth.js`);
const { getFirestore, doc, collection, onSnapshot, setDoc, deleteDoc, getDoc } = await import(`${CDN}/firebase-firestore.js`);

const C = window.APP_CONFIG || {};
const MASTER_UID = C.masterUid || '6qH3sJiqGQaCtO943YHaTZQe7ov2';
const LIVE_URL = ['https:', 'sinisa-vasiljevic.' + 'github.' + 'io', 'spielplaner', 'spiele-live.json'].join('/');

const TEAM = {
  u15: 'U15 (C1)', u14: 'U14 (C2)', u17: 'U17 (B1)', u16: 'U16 (B2)',
  u19: 'U19 (A1)', u18: 'U18 (A2)', herren1: '1. Herren', herren2: '2. Herren',
  frauen1: '1. Frauen', frauen2: '2. Frauen'
};

const DEFAULT_SLOTS = {
  summer: [['09:00', '12:00'], ['12:00', '15:00'], ['15:00', '18:00'], ['18:00', '21:00']],
  winter: [['09:00', '12:00'], ['12:00', '15:00'], ['15:00', '18:00']]
};

const mins = (t) => { const [h, m] = String(t || '00:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const isSummer = (d) => { const m = Number(String(d || '').split('-').at(1)); return m >= 4 && m <= 10; };
const getSlots = (d, cfg) => {
  const o = cfg?.overrides?.[d];
  const s = o === 'summer' ? true : o === 'winter' ? false : isSummer(d);
  return s ? (cfg?.summer || DEFAULT_SLOTS.summer) : (cfg?.winter || DEFAULT_SLOTS.winter);
};
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const toast = (t) => { const e = document.querySelector('#toast'); if (!e) return alert(t); e.textContent = t; e.classList.add('show'); setTimeout(() => e.classList.remove('show'), 3200); };

function checkConflicts(g, dayTestGames, dayOfficialGames) {
  const errs = [];
  if (g.place === 'extern') return errs;
  const gStart = mins(g.start);
  const gEnd = mins(g.end);

  for (const x of dayTestGames) {
    if (x.id === g.id || x.place !== g.place) continue;
    if (gStart < mins(x.end) && mins(x.start) < gEnd) {
      errs.push(`Belegt: ${TEAM[x.teamId] || x.teamId} (${x.start}–${x.end})`);
    }
  }

  for (const o of dayOfficialGames) {
    if (o.locationType !== 'home') continue;
    const ko = mins(o.time || o.kickoff);
    if (gStart < ko + 120 && ko - 60 < gEnd) {
      if (o.club === 'sgv') errs.push(`SGV-Heimspiel (${o.time || o.kickoff} Uhr) – Gelände gesperrt`);
      else {
        const pitch = String(o.pitch || o.surface || '').toLowerCase();
        if (!pitch || pitch.includes(g.place)) errs.push(`Ligaspiel ${o.label || ''} (${o.time || o.kickoff} Uhr)`);
      }
    }
  }
  return errs;
}

const waitForApp = () => new Promise((res, rej) => {
  let n = 0;
  const t = setInterval(() => {
    if (getApps().length) { clearInterval(t); res(getApp()); }
    else if (++n > 200) { clearInterval(t); rej(new Error('Firebase nicht bereit')); }
  }, 50);
});

(async () => {
  const app = await waitForApp();
  const auth = getAuth(app);
  const db = getFirestore(app);

  let user = null, userName = '', isMaster = false, mode = 'league', subTab = 'dashboard', filter = 'all';
  let day = today(), testGames = [], officialGames = [], slotSettings = {}, unsubs = [];

  const style = document.createElement('style');
  style.textContent = [
    '.ts-bar{display:grid;grid-template-columns:1fr 1fr;background:#e8efea;padding:3px;border-radius:11px;margin-bottom:10px}',
    '.ts-bar button{background:transparent;color:#476052;padding:8px;font-size:.9rem;border-radius:9px}',
    '.ts-bar button.active{background:#fff;color:#075c2b;box-shadow:0 2px 7px #0e4d2520}',
    '.ts-sub{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}',
    '.ts-sub button{background:#e8efea;color:#16231b;padding:7px 11px;font-size:.84rem}',
    '.ts-sub button.active{background:#075c2b;color:#fff}',
    '.ts-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}',
    '.ts-kpi{background:#fff;border-radius:12px;padding:10px;box-shadow:0 5px 16px #0d3d2016;text-align:left;border-left:5px solid #075c2b}',
    '.ts-kpi.red{border-left-color:#c93939}.ts-kpi.orange{border-left-color:#e07b00}',
    '.ts-kpi strong{display:block;font-size:1.25rem;margin-top:3px}',
    '.ts-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;background:#fff;padding:9px;border-radius:12px;box-shadow:0 5px 16px #0d3d2016;margin-bottom:10px;text-align:center}',
    '.ts-cal button{padding:7px 2px;font-size:.82rem;border-radius:8px}',
    '.ts-cal .free{background:#e7f4ea;color:#075c2b}.ts-cal .partial{background:#fff2d9;color:#8a5200}.ts-cal .full{background:#fee7e7;color:#a42121}',
    '.ts-slots{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:10px}',
    '.ts-slots button{padding:9px;border-radius:10px;font-size:.84rem}',
    '.ts-slots .free{background:#e7f4ea;color:#075c2b}.ts-slots .partial{background:#fff2d9;color:#8a5200;opacity:.85}.ts-slots .full{background:#fee7e7;color:#a42121}',
    '.ts-card{background:#fff;border-radius:12px;padding:10px 11px;margin-bottom:7px;box-shadow:0 5px 16px #0d3d2016;border-left:6px solid #c93939}',
    '.ts-card.green{border-left-color:#16853f}.ts-card.official{border-left-color:#1688e8}.ts-card.sgv{border-left-color:#e07b00}',
    '.ts-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.ts-actions button{padding:6px 9px;font-size:.8rem}'
  ].join('');
  document.head.appendChild(style);
  const dlg = document.createElement('dialog');
  dlg.id = 'tsDialog';
  dlg.innerHTML = [
    '<form id="tsForm"><h2 id="tsDlgTitle">Testspiel eintragen</h2><input type="hidden" name="id">',
    '<label>Datum<input name="date" type="date" required></label>',
    '<label>Mannschaft<select name="team" required></select></label>',
    '<label>Gegner<input name="opponent" type="text" required maxlength="100" placeholder="Verein / Mannschaft"></label>',
    '<label>Trainer / Ansprechpartner<input name="creatorName" type="text" required readonly style="background:#f3f6f4;color:#476052;"></label>',
    '<label>Spielort<select name="place" required>',
    '<option value="" disabled selected>-- Bitte Spielort wählen --</option>',
    '<option value="kunstrasen">Kunstrasenplatz</option>',
    '<option value="rasen">Rasenplatz</option>',
    '<option value="extern">Extern</option></select></label>',
    '<div id="tsExtra"></div>',
    '<label>Offizieller Schiedsrichter?<select name="referee" required>',
    '<option value="" disabled selected>-- Bitte wählen --</option>',
    '<option value="yes">Ja</option><option value="no">Nein</option></select></label>',
    '<div class="dialog-actions"><button type="button" id="tsCancel" class="secondary">Abbrechen</button><button type="submit" class="primary">Speichern</button></div></form>'
  ].join('');
  document.body.appendChild(dlg);

  async function loadOfficial() {
    try {
      const r = await fetch(`${LIVE_URL}?ts=${Date.now()}`, { cache: 'no-store' });
      const data = r.ok ? await r.json() : { games: new Array() };
      officialGames = (Array.isArray(data?.games) ? data.games : new Array()).filter(
        (x) => String(x.status || '').toLowerCase() !== 'abgesetzt'
      );
      if (mode === 'test') renderModule();
    } catch (e) {
      console.warn('Live-Spiele:', e);
    }
  }
  loadOfficial();

  function renderExtra(g = {}) {
    const f = dlg.querySelector('#tsForm');
    const place = f.elements.place.value;
    const date = f.elements.date.value;
    const box = dlg.querySelector('#tsExtra');
    box.innerHTML = '';
    if (!place) return;

    if (place === 'extern') {
      box.innerHTML = [
        '<label>Anstoßzeit<input type="time" name="kickoff" required value="' + esc(g.kickoff || '') + '"></label>',
        '<label>Externes Sportgelände<input type="text" name="venue" required value="' + esc(g.venue || '') + '"></label>'
      ].join('');
    } else {
      const opts = getSlots(date, slotSettings)
        .map(([a, b]) => '<option value="' + a + '|' + b + '" ' + (g.start === a ? 'selected' : '') + '>' + a + '–' + b + ' · Anstoß ' + clock(mins(a) + 60) + '</option>')
        .join('');
      box.innerHTML = [
        '<label>Zeitslot<select name="slot" required>',
        '<option value="" disabled ' + (!g.start ? 'selected' : '') + '>-- Bitte Zeitslot wählen --</option>',
        opts,
        '</select></label>'
      ].join('');
    }
  }

  function openForm(id = '', preset = '') {
    const g = testGames.find((x) => x.id === id) || {};
    const f = dlg.querySelector('#tsForm');
    f.reset();
    dlg.querySelector('#tsDlgTitle').textContent = g.id ? 'Testspiel bearbeiten' : 'Testspiel eintragen';
    f.elements.id.value = id;
    f.elements.date.value = g.date || day;

    const savedTeam = localStorage.getItem('vfr-team-' + user?.uid) || '';
    const selTeam = g.teamId || savedTeam;
    f.elements.team.innerHTML =
      '<option value="" disabled ' + (!selTeam ? 'selected' : '') + '>-- Bitte Mannschaft wählen --</option>' +
      Object.entries(TEAM)
        .map(([k, lbl]) => '<option value="' + k + '" ' + (selTeam === k ? 'selected' : '') + '>' + esc(lbl) + '</option>')
        .join('');

    f.elements.opponent.value = g.opponent || '';
    f.elements.creatorName.value = g.creatorName || userName;
    f.elements.place.value = g.place || preset.split('|').at(0) || '';
    f.elements.referee.value = g.id ? (g.referee ? 'yes' : 'no') : '';
    renderExtra(g);

    if (preset) {
      const p = preset.split('|');
      if (p.at(1) && f.elements.slot) f.elements.slot.value = p.at(1) + '|' + p.at(2);
    }
    dlg.showModal();
  }
  dlg.querySelector('#tsCancel').onclick = () => dlg.close();
  dlg.querySelector('#tsForm').addEventListener('change', (e) => {
    if (['place', 'date'].includes(e.target.name)) renderExtra();
  });

  dlg.querySelector('#tsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const old = testGames.find((x) => x.id === f.id);

    const g = {
      id: old?.id || crypto.randomUUID(),
      date: f.date,
      teamId: f.team,
      label: TEAM[f.team] || f.team,
      opponent: f.opponent.trim(),
      place: f.place,
      referee: f.referee === 'yes',
      venue: f.place === 'extern' ? f.venue.trim() : 'Frankenstadion',
      start: '',
      end: '',
      kickoff: f.kickoff || '',
      creatorUid: old?.creatorUid || user.uid,
      creatorName: old?.creatorName || userName,
      createdAt: old?.createdAt || new Date().toISOString(),
      status: old?.status || 'red'
    };

    if (g.place !== 'extern') {
      const sp = f.slot.split('|');
      g.start = sp.at(0);
      g.end = sp.at(1);
      g.kickoff = clock(mins(g.start) + 60);
    }

    try {
      if (old && !isMaster && (old.creatorUid !== user.uid || old.status === 'green')) {
        return toast('Keine Bearbeitungsrechte für dieses Spiel.');
      }
      const errs = checkConflicts(
        g,
        testGames.filter((x) => x.date === g.date),
        officialGames.filter((x) => x.date === g.date)
      );
      if (errs.length) return toast(errs.at(0));

      await setDoc(doc(db, 'spielplaner_games', g.id), g);
      localStorage.setItem('vfr-team-' + user.uid, g.teamId);
      dlg.close();
      toast('Testspiel gespeichert.');
    } catch (err) {
      toast('Fehler: ' + (err.code || err.message));
    }
  });

  function renderGameCard(g) {
    const isOff = !!g.imported;
    const isOwner = !isOff && g.creatorUid === user?.uid;
    const canEdit = !isOff && (isMaster || (isOwner && g.status === 'red'));
    const cls = isOff ? (g.club === 'sgv' ? 'sgv' : 'official') : g.status === 'green' ? 'green' : '';
    const placeLbl = isOff
      ? esc(g.pitch || g.surface || g.venue || 'Heimspiel')
      : g.place === 'extern'
      ? 'Extern (' + esc(g.venue || '') + ')'
      : g.place === 'rasen'
      ? 'Rasenplatz'
      : 'Kunstrasenplatz';
    const statusLbl = isOff
      ? g.club === 'sgv'
        ? '⚠️ SGV-Heimspiel (Geländesperre)'
        : '⚽ Ligaspiel (FUSSBALL.DE)'
      : g.status === 'green'
      ? '🟢 DFBnet bestätigt'
      : '🔴 Noch nicht in DFBnet';

    let actionHtml = '';
    if (canEdit || (!isOff && isMaster)) {
      actionHtml += '<div class="ts-actions">';
      if (canEdit) {
        actionHtml += '<button type="button" class="secondary" data-ts-edit="' + g.id + '">Bearbeiten</button>';
        actionHtml += '<button type="button" class="danger" data-ts-del="' + g.id + '">Löschen</button>';
      }
      if (!isOff && isMaster) {
        actionHtml += '<button type="button" class="primary" data-ts-status="' + g.id + '">' + (g.status === 'green' ? 'Auf Rot setzen' : 'DFBnet bestätigen') + '</button>';
      }
      actionHtml += '</div>';
    }

    return [
      '<article class="ts-card ' + cls + '">',
      '<strong>' + esc(TEAM[g.teamId] || g.label || g.teamId) + ' · ' + esc(g.opponent) + '</strong>',
      '<div class="game-meta" style="text-align:left;margin-top:4px;">' + esc(g.date) + ' · ' + placeLbl + ' · Anstoß ' + esc(g.kickoff || g.time || '') + ' Uhr</div>',
      '<div class="game-meta" style="text-align:left;margin-top:3px;">' + statusLbl + ' · ' + esc(g.creatorName || g.source || 'FUSSBALL.DE') + '</div>',
      actionHtml,
      '</article>'
    ].join('');
  }
  function renderModule() {
    const gamesView = document.querySelector('#gamesView');
    if (!gamesView) return;

    let wrapper = document.querySelector('#tsModuleRoot');
    if (!wrapper) {
      wrapper = document.createElement('div');
      wrapper.id = 'tsModuleRoot';
      gamesView.prepend(wrapper);
    }

    const toggleHtml = [
      '<div class="ts-bar">',
      '<button type="button" data-ts-mode="league" class="' + (mode === 'league' ? 'active' : '') + '">⚽ Ligaspiele</button>',
      '<button type="button" data-ts-mode="test" class="' + (mode === 'test' ? 'active' : '') + '">📅 Testspiele &amp; Plätze</button>',
      '</div>'
    ].join('');

    [...gamesView.children].forEach((ch) => {
      if (ch.id !== 'tsModuleRoot') ch.style.display = mode === 'league' ? '' : 'none';
    });

    if (mode === 'league') {
      wrapper.innerHTML = toggleHtml;
      bindWrapperEvents(wrapper);
      return;
    }

    const homeOff = officialGames.filter((x) => x.locationType === 'home');
    let body = '';

    if (subTab === 'dashboard') {
      const redCount = testGames.filter((g) => g.status === 'red').length;
      const greenCount = testGames.filter((g) => g.status === 'green').length;
      const upcoming = [...testGames, ...homeOff.map((x) => ({ ...x, imported: true }))]
        .filter((g) => g.date >= today())
        .sort((a, b) => (a.date + (a.kickoff || a.time || '')).localeCompare(b.date + (b.kickoff || b.time || '')))
        .slice(0, 12);

      body = [
        '<div class="ts-kpis">',
        '<button type="button" class="ts-kpi red" data-ts-jump="red">Offen (Rot)<strong>' + redCount + '</strong></button>',
        '<button type="button" class="ts-kpi" data-ts-jump="green">DFBnet (Grün)<strong>' + greenCount + '</strong></button>',
        '<button type="button" class="ts-kpi orange" data-ts-jump="official">Heim-Liga<strong>' + homeOff.length + '</strong></button>',
        '</div>',
        '<p><button type="button" class="primary" data-ts-new="" style="width:100%;">+ Neues Testspiel eintragen</button></p>',
        '<h3 style="margin:10px 0 6px;color:#075c2b;">Nächste Spiele</h3>',
        upcoming.length ? upcoming.map(renderGameCard).join('') : '<div class="empty">Keine anstehenden Spiele.</div>'
      ].join('');
    }

    if (subTab === 'calendar') {
      const d = new Date(day + 'T12:00:00');
      const y = d.getFullYear(), m = d.getMonth();
      const start = (new Date(y, m, 1).getDay() + 6) % 7;
      const n = new Date(y, m + 1, 0).getDate();

      let cells = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((w) => '<b>' + w + '</b>').join('');
      for (let s = 0; s < start; s++) cells += '<span></span>';
      for (let i = 1; i <= n; i++) {
        const dt = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(i).padStart(2, '0');
        const all = getSlots(dt, slotSettings);
        const busy = ['kunstrasen', 'rasen'].reduce((sum, p) => sum + all.filter((a) => checkConflicts({ date: dt, place: p, start: a.at(0), end: a.at(1) }, testGames.filter((x) => x.date === dt), officialGames.filter((x) => x.date === dt)).length).length, 0);
        const total = all.length * 2;
        const cls = busy === 0 ? 'free' : busy >= total ? 'full' : 'partial';
        cells += '<button type="button" class="' + cls + '" data-ts-day="' + dt + '">' + i + '<br><small>' + busy + '/' + total + '</small></button>';
      }

      const dayOff = homeOff.filter((x) => x.date === day);
      let pitchHtml = '';
      for (const p of ['kunstrasen', 'rasen']) {
        const slots = getSlots(day, slotSettings).map(([sA, sB]) => {
          const g = testGames.find((x) => x.date === day && x.place === p && x.start === sA);
          const c = checkConflicts({ date: day, place: p, start: sA, end: sB }, testGames.filter((x) => x.date === day), officialGames.filter((x) => x.date === day));
          if (g) return '<button type="button" class="full" data-ts-edit="' + g.id + '">' + sA + '–' + sB + '<br><small>' + esc(TEAM[g.teamId] || g.teamId) + ': ' + esc(g.opponent) + '</small></button>';
          if (c.length) return '<button type="button" class="partial" disabled>' + sA + '–' + sB + '<br><small>' + esc(c.at(0)) + '</small></button>';
          return '<button type="button" class="free" data-ts-new="' + p + '|' + sA + '|' + sB + '">' + sA + '–' + sB + '<br><small>Frei</small></button>';
        }).join('');
        pitchHtml += '<h4 style="margin:8px 0 5px;">' + (p === 'rasen' ? 'Rasenplatz' : 'Kunstrasenplatz') + '</h4><div class="ts-slots">' + slots + '</div>';
      }

      const extGames = testGames.filter((g) => g.date === day && g.place === 'extern');
      body = [
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">',
        '<button type="button" class="secondary" data-ts-month="-1">‹</button>',
        '<strong>' + esc(d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })) + '</strong>',
        '<button type="button" class="secondary" data-ts-month="1">›</button></div>',
        '<div class="ts-cal">' + cells + '</div>',
        '<h3 style="margin:10px 0 6px;color:#075c2b;">Spieltag ' + esc(day) + '</h3>',
        dayOff.map((x) => renderGameCard({ ...x, imported: true })).join(''),
        pitchHtml,
        '<h4 style="margin:8px 0 5px;">Extern</h4>',
        extGames.map(renderGameCard).join(''),
        '<p><button type="button" class="primary" data-ts-new="" style="width:100%;">+ Testspiel anlegen</button></p>'
      ].join('');
    }

    if (subTab === 'list') {
      let list = [...testGames, ...homeOff.map((x) => ({ ...x, imported: true }))];
      if (filter === 'red') list = list.filter((g) => !g.imported && g.status === 'red');
      if (filter === 'green') list = list.filter((g) => !g.imported && g.status === 'green');
      if (filter === 'official') list = list.filter((g) => !!g.imported);
      list.sort((a, b) => (a.date + (a.kickoff || a.time || '')).localeCompare(b.date + (b.kickoff || b.time || '')));

      body = [
        '<div class="ts-sub">',
        '<button type="button" data-ts-filter="all" class="' + (filter === 'all' ? 'active' : '') + '">Alle</button>',
        '<button type="button" data-ts-filter="red" class="' + (filter === 'red' ? 'active' : '') + '">Offen (Rot)</button>',
        '<button type="button" data-ts-filter="green" class="' + (filter === 'green' ? 'active' : '') + '">DFBnet (Grün)</button>',
        '<button type="button" data-ts-filter="official" class="' + (filter === 'official' ? 'active' : '') + '">Heim-Liga</button></div>',
        list.length ? list.map(renderGameCard).join('') : '<div class="empty">Keine Spiele in dieser Auswahl.</div>'
      ].join('');
    }

    if (subTab === 'slots' && isMaster) {
      const sVal = (slotSettings.summer || DEFAULT_SLOTS.summer).map((x) => x.join('-')).join(', ');
      const wVal = (slotSettings.winter || DEFAULT_SLOTS.winter).map((x) => x.join('-')).join(', ');
      body = [
        '<div class="card"><h3>Zeitslots verwalten</h3>',
        '<form id="tsSlotsForm" style="display:grid;gap:10px;">',
        '<label>Sommerslots<input name="summer" value="' + esc(sVal) + '"></label>',
        '<label>Winterslots<input name="winter" value="' + esc(wVal) + '"></label>',
        '<button type="submit" class="primary">Slots speichern</button></form>',
        '<h4 style="margin:12px 0 6px;">Tages-Modus für ' + esc(day) + '</h4>',
        '<div class="ts-actions">',
        '<button type="button" class="secondary" data-ts-daymode="summer">Sommer</button>',
        '<button type="button" class="secondary" data-ts-daymode="winter">Winter</button>',
        '<button type="button" class="secondary" data-ts-daymode="auto">Automatisch</button>',
        '</div></div>'
      ].join('');
    }

    wrapper.innerHTML = [
      toggleHtml,
      '<div class="ts-sub">',
      '<button type="button" data-ts-sub="dashboard" class="' + (subTab === 'dashboard' ? 'active' : '') + '">Übersicht</button>',
      '<button type="button" data-ts-sub="calendar" class="' + (subTab === 'calendar' ? 'active' : '') + '">Kalender</button>',
      '<button type="button" data-ts-sub="list" class="' + (subTab === 'list' ? 'active' : '') + '">Alle Spiele</button>',
      isMaster ? '<button type="button" data-ts-sub="slots" class="' + (subTab === 'slots' ? 'active' : '') + '">⚙ Slots</button>' : '',
      '</div>',
      body
    ].join('');
    bindWrapperEvents(wrapper);
  }

  function bindWrapperEvents(wrapper) {
    wrapper.querySelectorAll('[data-ts-mode]').forEach((b) => (b.onclick = () => { mode = b.dataset.tsMode; renderModule(); }));
    wrapper.querySelectorAll('[data-ts-sub]').forEach((b) => (b.onclick = () => { subTab = b.dataset.tsSub; renderModule(); }));
    wrapper.querySelectorAll('[data-ts-filter]').forEach((b) => (b.onclick = () => { filter = b.dataset.tsFilter; renderModule(); }));
    wrapper.querySelectorAll('[data-ts-jump]').forEach((b) => (b.onclick = () => { filter = b.dataset.tsJump; subTab = 'list'; renderModule(); }));
    wrapper.querySelectorAll('[data-ts-new]').forEach((b) => (b.onclick = () => openForm('', b.dataset.tsNew)));
    wrapper.querySelectorAll('[data-ts-edit]').forEach((b) => (b.onclick = () => openForm(b.dataset.tsEdit)));
    wrapper.querySelectorAll('[data-ts-day]').forEach((b) => (b.onclick = () => { day = b.dataset.tsDay; renderModule(); }));
    wrapper.querySelectorAll('[data-ts-month]').forEach((b) => (b.onclick = () => {
      const d = new Date(day + 'T12:00:00');
      d.setDate(1);
      d.setMonth(d.getMonth() + Number(b.dataset.tsMonth));
      day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01';
      renderModule();
    }));

    wrapper.querySelectorAll('[data-ts-del]').forEach((b) => (b.onclick = async () => {
      const g = testGames.find((x) => x.id === b.dataset.tsDel);
