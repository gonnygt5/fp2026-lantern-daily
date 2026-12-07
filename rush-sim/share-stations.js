(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  byId('media-access').hidden = location.host === new URL(byId('media-access').querySelector('a').href).host;
  const data = window.FP_VIZ;
  const view = window.FPDisplay;
  const geo = view.prepareGeometry(data);
  const rows = ['normal', 'rush'].map(id => ({
    id, el: byId('panel-' + id), markers: new Map(), model: null, capacity: 0
  }));
  function showClip(key) {
    for (const article of document.querySelectorAll('.clip')) {
      const visible = article.id === 'clip-' + key;
      if (!visible) article.querySelector('video').pause();
      article.hidden = !visible;
    }
    document.querySelectorAll('[data-clip]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.clip === key)));
  }
  document.querySelectorAll('[data-clip]').forEach(b => b.addEventListener('click', () => showClip(b.dataset.clip)));
  function metric(panel, key, value, unit) {
    const cell = panel.el.querySelector('[data-m="' + key + '"]');
    if (!unit) { cell.textContent = value; return; }
    const small = document.createElement('small'); small.textContent = unit;
    cell.replaceChildren(String(value), small);
  }
  for (const panel of rows) {
    for (const [name, point] of Object.entries(geo.points)) {
      const tag = document.createElement('span');
      tag.style.left = (100 * point[0] / 820) + '%';
      tag.style.top = (100 * point[1] / 820) + '%';
      if (name === 'FIN2') { tag.style.marginLeft = '34px'; tag.style.marginTop = '-15px'; }
      panel.el.querySelector('.markers').append(tag);
      panel.markers.set(name, tag);
    }
  }
  function comparisonTable(root, headers, values) {
    const table = document.createElement('table'), head = table.createTHead().insertRow();
    for (const name of headers) {
      const cell = document.createElement('th'); cell.scope = 'col'; cell.textContent = name; head.append(cell);
    }
    const body = table.createTBody();
    for (const [label, ...numbers] of values) {
      const tr = body.insertRow(), th = document.createElement('th');
      th.scope = 'row'; th.textContent = label; tr.append(th);
      numbers.forEach(value => {tr.insertCell().textContent = value;});
    }
    root.replaceChildren(table);
  }
  function drawPanel(panel, time) {
    if (!panel.model) return;
    const snap = view.snapshot(panel.model, time);
    const canvas = panel.el.querySelector('canvas'), ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const colors = {R:'#ff877b', Y:'#ffe58e', B:'#8ccaff', returned:'#75efaf', sentHome:'#bdc1ca'};
    for (const dot of snap.active) {
      if (!dot.position) continue;
      ctx.beginPath(); ctx.fillStyle = colors[dot.kind] || colors[dot.color] || '#eee';
      ctx.arc(dot.position[0], dot.position[1], dot.kind === 'queue' ? 2.5 : 3.4, 0, 2 * Math.PI); ctx.fill();
    }
    const two = panel.settings && panel.settings.finaleGroups > 1;
    const names = {FIN:two ? 'フィナーレ01' : 'フィナーレ', FIN2:'フィナーレ02', REC:'受付', CHK:'チェッカー'};
    for (const [key, tag] of panel.markers) {
      tag.hidden = key === 'FIN2' && !two;
      const label = names[key] || '屋外' + key.slice(1);
      tag.textContent = key === 'REC' ? label : label + ' ' + (snap.queues[key]?.length || 0);
    }
    metric(panel, 'done', snap.done + '人'); metric(panel, 'queue', (snap.queues.FIN.length + (snap.queues.FIN2?.length || 0)) + '人');
  }
  function showTime() {
    const t = Number(byId('time').value);
    byId('at').value = Math.floor(t / 3600) + ':' + String(Math.floor(t / 60) % 60).padStart(2,'0');
    for (const panel of rows) drawPanel(panel, t);
  }
  function read(id) { return Number(byId(id).value); }
  const DETOUR = {none:{}, less:{detourShare:0.08, detourMean:600}, record:{detourShare:0.16, detourMean:900}, more:{detourShare:0.30, detourMean:900}}; // 寄り道（仮）
  // 日の流れ（土曜型・日曜型）と来場の人数（実績・1,000本）。両方とも「1,000本」の欄と同じ入力を使う
  const expanded = {};
  // 平日型は平日の記録がまだ無いため、12/6（日）の到着と回り方を使う
  function dayKey() { return byId('day').value === 'w' ? '6' : byId('day').value; }
  function day() { return data.days[dayKey()]; }
  function dayLabel() { return byId('day').value === 'w' ? '平日型（12/6日曜の到着と回り方を流用）' : day().label; }
  function opening() { // 金土日はすべて16:00。平日（月〜木）は受付・チェッカー・言花あそびが16:30、屋外・フィナーレが17:00
    const h = Number(byId('opening').value);
    return h === 17 ? {reception:16.5 * 3600, venue:17 * 3600, text:'平日 17:00開場（受付・チェッカー・言花あそびは16:30、屋外・フィナーレは17:00）'}
      : {reception:16 * 3600, venue:16 * 3600, text:'16:00開場（金土日・受付から屋外・フィナーレまですべて16:00）'};
  }
  function agents() {
    const key = dayKey(), base = data.days[key].agents || data.input.agents;
    if (byId('volume').value !== '1000') return base;
    return expanded[key] || (expanded[key] = FPSimAuto.expand(base, 1000));
  }
  function input() { return Object.assign({}, data.input, {agents:agents()}); }
  function applyDayHandoff() {
    for (const panel of rows) { const el = byId(panel.id + '-hand'); el.value = day().finaleHandoff; el.defaultValue = day().finaleHandoff; }
  }
  function showPremise() {
    const d = day(), a = agents(), intent = a.filter(p => p.intent).length, mode = byId('outside-handoff').value;
    const outside = mode === 'measured' ? 'その日の各台の実測中央値（' + d.kioskHandoff.map((v, i) => '0' + (i + 1) + ' ' + v.toFixed(1) + '秒').join('・') + '）'
      : mode === 'fixed' ? read('out-handoff-sec') + '秒（指定）' : '12/5の全回の分布';
    const hands = rows.map(p => read(p.id + '-hand')), changed = hands.some(v => Math.abs(v - d.finaleHandoff) > 1e-9);
    const box = byId('premise'); box.replaceChildren();
    const line = (label, text) => { const p = document.createElement('p'), b = document.createElement('b'); b.textContent = label + '：'; p.append(b, text); box.append(p); };
    line('開場', opening().text + (byId('day').value === 'w' ? '。平日の記録はまだ無いため12/6（日）の到着と回り方を使い、16:30より前の受付は16:30に寄せています' : ''));
    line('いまの前提', dayLabel() + 'の到着と回り方・受付 ' + a.length + '本（フィナーレ希望 ' + intent + '本）' + (byId('volume').value === '1000' ? '・1,000本の想定は全員が希望' : '・その日の実績'));
    line('フィナーレの入れ替え', 'その日の実測中央値 ' + d.finaleHandoff.toFixed(2) + '秒（' + d.finaleHandoffN + '交代）を初期値にしています' + (changed ? '。いまは手で変えた値（通常 ' + hands[0] + '秒・短縮 ' + hands[1] + '秒）' : ''));
    line('屋外の回る順番', byId('route').selectedOptions[0].textContent);
    line('混雑を避ける（仮）', byId('balk').selectedOptions[0].textContent);
    line('寄り道（仮）', byId('detour').selectedOptions[0].textContent);
    line('屋外の入れ替え', outside);
    line('締めの規則', '20:30に間に合わなくなる人は、残りの屋外を飛ばしてフィナーレへ向かう（列の途中でも、間に合う最後の時刻で抜ける）');
  }
  function calculate() {
    const custom = byId('outside-handoff').value === 'fixed';
    byId('handoff-label').hidden = !custom;
    byId('out-handoff-sec').disabled = !custom;
    const invalid = [...document.querySelectorAll('input[type=number]:enabled')].find(input => !input.validity.valid);
    if (invalid) {
      byId('notice').textContent = '入力できる範囲の秒数を指定してください。表示は直前の試算です。';
      return;
    }
    byId('notice').textContent = '';
    showPremise();
    for (const panel of rows) {
      const count = read(panel.id + '-stations');
      const groups = read(panel.id + '-groups');
      const wait = count === 3 && byId(panel.id + '-third').checked ? 2.9 : 0;
      const sec = Number((read(panel.id + '-fin') + wait).toFixed(2)), extra = read(panel.id + '-hand');
      panel.el.querySelector('.third-wait').hidden = count !== 3;
      panel.el.querySelector('[data-m="effective"]').textContent = '試算する演出時間 ' + sec.toFixed(2) + ' 秒';
      const video = read(panel.id + '-out'), mode = byId('outside-handoff').value;
      panel.settings = {
        seed:1, record:true, policy:'rush', venueRoute:'guide', customFinale:sec, finaleExtra:extra, finaleStations:count, finaleGroups:groups,
        outdoorDurations:{regular:video, seventh:Math.max(27.5, video)}, routeMode:byId('route').value === 'free' ? 'free' : 'fixed', order:['random', 'spread', 'from1'].includes(byId('route').value) ? byId('route').value : 'record', balk:read('balk'), ...DETOUR[byId('detour').value],
        receptionOpen:opening().reception, kioskOpen:opening().venue, finaleOpen:opening().venue,
        kioskHandoff:mode === 'fixed' ? read('out-handoff-sec') : mode === 'measured' ? day().kioskHandoff : undefined
      };
      const raw = FPSimAuto.simulate(input(), panel.settings);
      panel.model = view.prepareScenario({ id:panel.id }, raw, geo);
      panel.capacity = Math.round(groups * count * 3600 / (sec + extra));
      metric(panel, 'served', raw.finaleDone, '人'); metric(panel, 'capacity', panel.capacity, '人/時');
      const util = raw.venues.map(v => Math.round(100 * v.util) + '%').join('・');
      panel.el.querySelector('[data-m="reach"]').textContent = '20:30までに会場に着いた ' + raw.arrivedByCut + '人 ／ 会場の稼働 ' + util +
        (raw.finaleDone >= raw.intent ? '（希望者全員が体験済み）' : raw.finaleDone >= raw.arrivedByCut - 2 && groups > 1 ? '（着いた人はほぼ全員受け入れ済み。これ以上は屋外の行程が上限）' : '') +
        (raw.skipped ? ' ／ 20:30に間に合わず残りの屋外を飛ばした ' + raw.skipped + '人' : '');
    }
    const results = rows.map(p => p.model.raw), delta = results[1].finaleDone - results[0].finaleDone;
    const cols = ['条件','通常版からの設定','短縮版からの設定'];
    byId('difference').textContent = 'フィナーレ利用を想定する' + results[0].intent + '人のうち、受け入れ人数の差は' + Math.abs(delta) + '人です。' + (delta ? (delta > 0 ? '短縮版' : '通常版') + 'からの設定で多く受け入れられます。' : '');
    const pair = (title, get) => [title, ...results.map(get)];
    comparisonTable(byId('compare-table'), cols, [
      pair('当日の来場人数', r => r.total + '人'), pair('20:30までに会場に着いた', r => r.arrivedByCut + '人'), pair('20:30までに受け入れ', r => r.finaleDone + '人'),
      pair('会場ごとの稼働', r => r.venues.map(v => Math.round(100 * v.util) + '%').join('・')),
      pair('締め時刻に列に残る', r => r.inQueueAtCut + '人'), pair('締め時刻より後に到着', r => r.lateArrive + '人'),
      pair('フィナーレの待ち時間（中央値）', r => r.finaleWaitMed.toFixed(1) + '分'),
      pair('フィナーレの待ち時間（90%点）', r => r.finaleWaitP90.toFixed(1) + '分'),
      pair('屋外を回り終えるまで（中央値／9割）', r => {
        const v = r.people.filter(p => p.kDone && p.kDone === p.route.length).map(p => (Math.max(...p.seg.filter(s => s.k === 's' && s.s[0] === 'K').map(s => s.t0)) - p.t) / 60).sort((a, b) => a - b);
        return v.length ? v[Math.floor(v.length / 2)].toFixed(0) + '分／' + v[Math.floor(v.length * .9)].toFixed(0) + '分' : '—';
      }),
      pair('チェッカーの待ち時間', r => r.checkerWaitMed * 60 + '秒')
    ]);
    comparisonTable(byId('outdoor-table'), cols, Array.from({length:7}, (_, i) => pair('屋外 0' + (i + 1), r => {
      let max = 0;
      for (const v of r.people) for (const s of v.seg) if (s.k === 'q' && s.s === 'K' + (i + 1)) max = Math.max(max, s.t1 - s.t0);
      return r.kioskWaitMin[i].toFixed(1) + '分／' + (max / 60).toFixed(0) + '分';
    })));
    const hours = [17, 18, 19, 20, 20.5, 21];
    const cumulative = hours.map(hour => {
      const end = 3600 * hour;
      const actual = data.real.finale15.reduce((sum, [clock, count]) => {
        const [h,m] = clock.split(':').map(Number);
        return sum + (h*3600+m*60 < end ? count : 0);
      }, 0);
      const real = byId('day').value === '5' && byId('volume').value !== '1000' && byId('opening').value === '16';
      return [(hour === 20.5 ? '20:30' : hour + ':00'), real ? actual + '人' : '—',
        ...results.map(r => r.people.filter(v => v.finStart !== null && v.finStart < end).length + '人')];
    });
    comparisonTable(byId('cumulative'), ['時刻','12/5実績','通常設定','短縮設定'], cumulative);
    if (byId('alternatives').open) showAlternatives();
    showTime();
  }
  function showAlternatives() {
    const values = [];
    for (const out of rows) for (const fin of rows) {
      const f = fin.settings, durations = out.settings.outdoorDurations;
      const options = {...f, outdoorDurations:durations, record:false}, src = input();
      let count=0;
      for (let seed=1;seed<=20;seed++) count+=FPSimAuto.simulate(src,{...options,seed}).finaleDone;
      values.push([durations.regular+' 秒', f.finaleGroups+'組×'+f.finaleStations+'人・'+f.customFinale+' 秒', f.finaleExtra+' 秒', (count/20).toFixed(1)+' 人']);
    }
    comparisonTable(byId('scenario-table'), ['屋外','フィナーレ','入れ替え','受け入れ'],values);
  }
  byId('alternatives').addEventListener('toggle', () => {if (byId('alternatives').open) showAlternatives();});
  let animation = 0;
  function stop() { cancelAnimationFrame(animation); animation = 0; byId('play').textContent='▶ 再生'; }
  byId('play').onclick = () => {
    if (animation) {stop(); return;}
    const range = byId('time');
    if (+range.value >= +range.max) range.value=range.min;
    let t=+range.value, prev=performance.now(), last=0; byId('play').textContent='Ⅱ 停止';
    function frame(now) {
      t += Math.max(0,now-prev) / 1000 * read('speed'); prev=now;
      if (now-last>70 || t>=+range.max) {range.value=Math.round(t); showTime(); last=now;}
      if (t>=+range.max) {stop(); return;}
      animation=requestAnimationFrame(frame);
    }
    animation=requestAnimationFrame(frame);
  };
  byId('time').oninput = () => {stop(); showTime();};
  byId('reset').onclick = () => {
    stop();
    document.querySelectorAll('input[type=number]').forEach(el => {el.value=el.defaultValue;});
    for (const panel of rows) byId(panel.id + '-third').checked = true;
    for (const id of ['day','opening','volume','route','balk','detour','outside-handoff','normal-stations','rush-stations','normal-groups','rush-groups']) byId(id).selectedIndex=0;
    applyDayHandoff();
    byId('time').value=66600;byId('speed').value=120;calculate();
  };
  for (const el of document.querySelectorAll('input[type=number], .station-count, .third-wait input, #volume, #opening, #route, #balk, #detour, #outside-handoff')) el.addEventListener('input', calculate);
  byId('day').addEventListener('input', () => {byId('opening').value = byId('day').value === 'w' ? '17' : '16'; applyDayHandoff(); calculate();});
  applyDayHandoff();
  calculate();
})();