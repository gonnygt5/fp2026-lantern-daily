// FP2026 混雑シミュレーション（12/7 版。対話版と「1,000本」の欄が同じこの計算を使う）
// ブラウザと node の両方で動く。時刻は「その日の 0 時からの秒」。
(function (root) {
  'use strict';
  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function Heap() { this.a = []; }
  Heap.prototype.push = function (t, seq, f) {
    const a = this.a; a.push([t, seq, f]); let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] < a[i][0] || (a[p][0] === a[i][0] && a[p][1] < a[i][1])) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  };
  Heap.prototype.pop = function () {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
      if (l < a.length && (a[l][0] < a[m][0] || (a[l][0] === a[m][0] && a[l][1] < a[m][1]))) m = l;
      if (r < a.length && (a[r][0] < a[m][0] || (a[r][0] === a[m][0] && a[r][1] < a[m][1]))) m = r;
      if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
  };
  const H = (h, m) => h * 3600 + m * 60;
  const DEFAULTS = {
    video: 24,            // 屋外の演出の秒（今＝約 22 秒。短い版は 15／12）
    walk: 1.0,              // 歩く速さ m/s（ランタンを持って・夜・人混み）
    dwell: 60,              // 1 区間ごとの寄り道・写真などの平均秒（指数分布）。今日の数に合わせて決めた
    kioskOpen: H(16, 0), kioskClose: H(21, 0),
    k04Down: null,  // 12/5 に 04 が止まっていた 10 分
    finaleOpen: H(16, 0), finaleCut: H(20, 30),   // 12/7 後藤さん: 金土日はすべて16:00開場（平日は屋外・フィナーレ17:00、受付16:30）
    receptionOpen: H(16, 0), // 受付の開始。これより前の記録の到着は受付開始の時刻に寄せる
    finaleGroups: 1,
    finaleStations: 2,      // 同時に体験できる人数（子機 A／B）
    finaleScale: 1.0,       // フィナーレ 1 回の秒の倍率（今の実測の分布 × これ）
    finaleMinus: 0,         // フィナーレ 1 回から削る秒（タッチを省く・最後の場面を縮める）
    stagger: 0,             // 2 人同時のずらし（案 A の上限秒。0 なら今の作り）
    checkerDwell: 20,       // checkerModel 'fixed' のときチェッカーで止まる秒（12/5 までの仮。列はできない）
    routeMode: 'fixed',     // 'fixed' = 12/5 の記録の順で回る ／ 'free' = 残りの台のうち、列の待ち＋歩く時間が一番短い台へ（案内で誘導した場合）
    order: 'record',        // 回る順番の仮定（12/8）。'record' = 記録の順 ／ 'random' = ばらばら ／ 'from1' = 全員が 01 から同じ周り方 ／ 'spread' = 始める台と回る向きを均等に分けて一周。回る台の組は記録のまま
    balk: 0,                // 混雑を避ける（仮）。着いた台の前にこの人数以上いたら、列がこれより短い残りの台へ移る（いちばん近い台。1 区間で 1 回まで）。0 = 移らない
    detourShare: 0,         // 寄り道（仮）。屋外の台と台の間で、お店や他のコンテンツに寄る割合。0 = なし
    detourMean: 900,        // 寄り道 1 回の平均秒。5 分＋指数分布
    checkerModel: 'queue',  // 'queue' = チェッカー 1 台に並ぶ（12/6 から）／ 'fixed' = 前の作り
    checkerStations: 1,     // 会場で動いているチェッカーは FP-CHECKER（checker-02）の 1 台
    checkerSec7: 22.7,      // 7 つそろいの人の演出（読み取り 0.8＋組み上がり 2.5＋地図 5.0＋花 1.1＋0.8＋リング 7.0＋ガラスが引く 2.2＋出発の案内 3.3）
    checkerSec0: 15.0,      // 花 0 個（受付の直後・初期状態）: 読み取り 0.8＋組み上がり 2.5＋地図 5.0＋1.25＋ガラスが引く 2.2＋出発の案内 3.3
    checkerSecPerFlower: 0.16, // 7 つ未満の人は 15.0＋0.16×花の数
    checkerHandle: 3,       // 置く・離す・次の人と入れ替わる秒（実測なし・仮）
    checkerPreShare: 1,     // 受付の直後にチェッカーへ寄る人の割合（12/6 後藤さん: チェッカーは受付の通りの向こう側で、全員が受付の直後に 1 回だけ寄る）
    checkerPostShare: 0,    // 屋外を回ったあとには寄らない（12/6 後藤さんの訂正）
    checkerScale: 1,        // チェッカー 1 人あたりの倍率（0.7＝−30%、0.5＝−50%）
    arrivalScale: 1.0,      // 来場の倍率（1.5／2 が週末想定）
    seed: 1,
    record: false,          // 人ごとの動き（地図の点）を残すか
    rush: null,             // 自動切り替え { on, off, N(分), closeOn(秒), minus(秒) }。'always' なら常に混雑
    rushMinus: 16.4,        // 混雑モードで 1 回から減る秒（子機 78.4→62.0）
  };
  // 回る順番の並べ替え。人ごとに回る台の組は変えず、順番だけ変える
  // 園内を一周する順（12/5・12/6 の記録で多い順番 1→2→3→7→5→6→4 と、その逆回り）
  const LOOP = [1, 2, 3, 7, 5, 6, 4];
  function reorder(route, order, R, id) {
    if (order === 'random') {
      const a = route.slice();
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      return a;
    }
    const start = order === 'spread' ? id % 7 : 0, dir = order === 'spread' && Math.floor(id / 7) % 2 ? -1 : 1;
    return LOOP.map((_, i) => LOOP[((start + dir * i) % 7 + 7) % 7]).filter(k => route.includes(k));
  }
  function simulate(input, opt) {
    const o = Object.assign({}, DEFAULTS, opt || {});
    const R = rng(o.seed * 7919 + 13);
    const D = input.dist, hand = input.handoffSamples, fcyc = input.finaleCycleSamples;
    const dist = (a, b) => a === b ? 0 : (D[a + '-' + b] || 150);
    // 来場者を作る（倍率 > 1 なら写しを足す。写しは別の人の回り方を借り、時刻を ±8 分ずらす）
    const base = input.agents; const people = [];
    base.forEach(a => {
      let n = Math.floor(o.arrivalScale); if (R() < o.arrivalScale - n) n++;
      for (let c = 0; c < n; c++) {
        if (c === 0) { people.push({ t: Math.max(a.t, o.receptionOpen), c: a.c, route: a.route.slice(), intent: a.intent }); continue; }
        const b = base[Math.floor(R() * base.length)];
        const g = (R() + R() + R() - 1.5) * 2 * 8 * 60 * 0.82;
        people.push({ t: Math.min(H(20, 15), Math.max(o.kioskOpen, a.t + g)), c: b.c, route: b.route.slice(), intent: b.intent });
      }
    });
    people.sort((x, y) => x.t - y.t);
    people.forEach((p, i) => { p.id = i; p.f = 0.8 + R() * 0.45; p.seg = o.record ? [] : null; p.waitK = 0; p.done = 0; p.lastAct = null; p.finStart = null; p.wantPre = R() < o.checkerPreShare; p.wantPost = R() < o.checkerPostShare; });
    if (Number.isInteger(o.admissionLimit)) people.splice(o.admissionLimit);
    if (o.order !== 'record') for (const p of people) p.route = reorder(p.route, o.order, rng(o.seed * 104729 + p.id), p.id);
    const heap = new Heap(); let seq = 0; const at = (t, f) => heap.push(t, seq++, f);
    const K = {}; for (let k = 1; k <= 7; k++) K[k] = { q: [], busy: false, n: 0, waitSum: 0, maxQ: 0 };
    const groups = Array.from({length:o.finaleGroups}, (_, index) => ({
      index, q:[], free:o.finaleStations, applied:o.policy === 'rush' && !(index === 1 && o.secondNormal),
      seats:Array(o.finaleStations).fill(o.finaleOpen), approaching:new Map()
    }));
    let destination = 0;
    for (const p of people) if (p.intent) p.group = destination++ % groups.length;
    const F = { n: 0, lastStart: -1e9, served: [], cutQueue: 0 };
    people.forEach(p => { p.random = rng(o.seed * 8191 + p.id); p.detourRandom = rng(o.seed * 15485863 + p.id); p.detours = 0; p.balks = 0; });
    const exp = (p, m) => -Math.log(1 - p.random()) * m;
    const walkT = (p, a, b) => dist(a, b) / (o.walk * p.f) + (b === 'FIN' || b === 'CHK' ? 0 : exp(p, o.dwell));
    // The entrance-side turn is modelled on the approach to CHK. The final leg
    // from that turn to the proposed entrance-side door is a provisional 21 m.
    function finaleDistance(from, index) {
      if (!index || !o.venueRoute) return dist(from, 'FIN');
      return (from === 'CHK' ? 0 : from === 'REC' ? 24 : dist(from, 'CHK')) + (o.entranceLeg ?? 21);
    }
    function startEstimate(group, now, arrival) {
      const clocks = group.seats.map(x => Math.max(now, x));
      const cycle = (o.customFinale ?? (group.applied ? 49.50 : 84.45)) + o.finaleExtra;
      const arrivals = [...group.q.map(p => p.finArrive), ...group.approaching.values()]
        .filter(t => t <= arrival).sort((a,b) => a-b);
      for (const eta of arrivals) {
        const slot = clocks.indexOf(Math.min(...clocks));
        clocks[slot] = Math.max(eta, clocks[slot]) + cycle;
      }
      return Math.max(arrival, Math.min(...clocks));
    }
    function finalWalk(p, now, from) {
      const times = groups.map(g => finaleDistance(from, g.index) / (o.walk * p.f));
      if (o.venueRoute === 'near' || o.venueRoute === 'guide') {
        const scores = groups.map((g,i) => o.venueRoute === 'guide' ? startEstimate(g, now, now+times[i]) : times[i]);
        p.group = scores.indexOf(Math.min(...scores));
      }
      const dt = times[p.group];
      if (o.venueRoute === 'guide') groups[p.group].approaching.set(p.id, now + dt);
      p.finArrive = now + dt;
      seg(p, {k:'w', a:from, b:p.group === 1 ? 'FIN2' : 'FIN', t0:now, t1:p.finArrive});
      at(p.finArrive, () => arriveF(p, p.finArrive));
    }
    // 締めの規則（12/7・既定で有効）: フィナーレ希望の人は、20:30 に間に合わなくなるなら残りの屋外を飛ばしてフィナーレへ向かう。
    //  ① 次の台へ歩く前・② 台の列に着いたとき: その台を終えてから歩くと 20:30 を過ぎる見込みなら並ばずにフィナーレへ
    //  ③ 列に並んでいる途中: 今から歩けば 20:30 に着ける最後の時刻になったら列を抜けてフィナーレへ
    const finWalk = (p, from) => Math.min(...groups.map(g => finaleDistance(from, g.index) / (o.walk * p.f)));
    const handEst = k => { const h = Array.isArray(o.kioskHandoff) ? o.kioskHandoff[k-1] : o.kioskHandoff;
      return typeof h === 'number' ? h : hand[hand.length >> 1]; };
    const videoOf = p => o.outdoorDurations ? (p.done === 6 ? o.outdoorDurations.seventh : o.outdoorDurations.regular) : (desired ? 12 : 24);
    const useDeadline = p => o.deadline !== false && p.intent && !p.skipped;
    function skipToFinale(p, t, from) { p.skipped = true; p.skipLeft = p.route.length - p.done; p.done = p.route.length; goNext(p, t, from); }
    const qlog = []; // 1 分ごとの列の長さ
    function seg(p, s) { if (p.seg) p.seg.push(s); }
    function goNext(p, t, from) {
      if (o.checkerModel !== 'fixed' && from === 'REC' && p.wantPre && !p.preDone) {
        const d0 = walkT(p, 'REC', 'CHK'); seg(p, { k: 'w', a: 'REC', b: 'CHK', t0: t, t1: t + d0 }); p.cPre = true; at(t + d0, () => arriveC(p, t + d0)); return;
      }
      if (o.routeMode === 'free' && p.done < p.route.length) {
        const left = p.route.slice(p.done); let best = 0, bs = 1e18;
        left.forEach((k, i) => { const sc = (K[k].q.length + (K[k].busy ? 1 : 0)) * (videoOf(p) + 1.2) + dist(from, 'K' + k) / (o.walk * p.f); if (sc < bs) { bs = sc; best = i; } });
        if (best) { const k = left[best]; p.route.splice(p.done + best, 1); p.route.splice(p.done, 0, k); }
      }
      const next = p.route[p.done];
      if (next !== undefined) {
        const to = 'K' + next, dt = walkT(p, from, to);
        if (useDeadline(p) && t + dt + videoOf(p) + finWalk(p, to) > o.finaleCut) { skipToFinale(p, t, from); return; }
        let stay = 0;
        if (o.detourShare && from[0] === 'K' && p.detourRandom() < o.detourShare) {
          stay = 300 - Math.log(1 - p.detourRandom()) * Math.max(0, o.detourMean - 300);
          // 20:30 に間に合わなくなる寄り道はしない
          if (useDeadline(p) && t + stay + dt + videoOf(p) + finWalk(p, to) > o.finaleCut) stay = 0;
          else { p.detours++; seg(p, { k: 'c', s: from, t0: t, t1: t + stay }); }
        }
        t += stay;
        seg(p, { k: 'w', a: from, b: to, t0: t, t1: t + dt });
        at(t + dt, () => arriveK(p, t + dt, next));
      } else if (p.intent) {
        if (o.checkerModel !== 'fixed' && !p.wantPost) {
          finalWalk(p, t, from); return;
        }
        const d1 = walkT(p, from, 'CHK');
        seg(p, { k: 'w', a: from, b: 'CHK', t0: t, t1: t + d1 });
        if (o.checkerModel === 'fixed') {
          const d2 = walkT(p, 'CHK', 'FIN');
          seg(p, { k: 'c', s: 'CHK', t0: t + d1, t1: t + d1 + o.checkerDwell });
          const ta = t + d1 + o.checkerDwell + d2;
          seg(p, { k: 'w', a: 'CHK', b: 'FIN', t0: t + d1 + o.checkerDwell, t1: ta });
          p.finArrive = ta; at(ta, () => arriveF(p, ta));
        } else at(t + d1, () => arriveC(p, t + d1));
      } else { p.leave = t; seg(p, { k: 'x', t0: t }); }
    }
    function kOpenAt(k, t) { // その台が動いているか（動き出す時刻を返す）
      if (t < o.kioskOpen) return o.kioskOpen;
      if (k === 4 && o.k04Down && t >= o.k04Down[0] && t < o.k04Down[1]) return o.k04Down[1];
      return t;
    }
    function arriveK(p, t, k) {
      const S = K[k];
      if (t >= o.kioskClose) { p.done = p.route.length; p.cutK = true; goNext(p, t, 'K' + k); return; }
      if (useDeadline(p)) {
        const ahead = S.q.length + (S.busyN || 0);
        const est = t + ahead * (videoOf(p) + handEst(k)) / (o.kioskServers || 1);
        if (est + videoOf(p) + finWalk(p, 'K' + k) > o.finaleCut) { skipToFinale(p, t, 'K' + k); return; }
      }
      if (o.balk && !p.balked && balkFrom(p, t, k)) return;
      p.balked = false;
      p.qIn = t; S.q.push(p); S.maxQ = Math.max(S.maxQ, S.q.length);
      if (useDeadline(p)) {
        const leaveAt = o.finaleCut - finWalk(p, 'K' + k);
        at(Math.max(t, leaveAt), () => { const i = S.q.indexOf(p); if (i < 0) return;
          S.q.splice(i, 1); seg(p, { k: 'q', s: 'K' + k, t0: p.qIn, t1: Math.max(t, leaveAt) }); skipToFinale(p, Math.max(t, leaveAt), 'K' + k); });
      }
      tryK(k, t);
    }
    const ahead = k => K[k].q.length + (K[k].busyN || 0);
    function balkFrom(p, t, k) {
      if (ahead(k) < o.balk) return false;
      const here = 'K' + k, far = j => dist(here, 'K' + j);
      const open = p.route.slice(p.done + 1).filter(j => ahead(j) < o.balk).sort((a, b) => far(a) - far(b));
      if (!open.length) return false;
      const alt = open[0], to = 'K' + alt, dt = far(alt) / (o.walk * p.f);
      if (useDeadline(p) && t + dt + videoOf(p) + finWalk(p, to) > o.finaleCut) return false;
      p.route.splice(p.route.indexOf(alt, p.done), 1); p.route.splice(p.done, 0, alt);
      p.balked = true; p.balks++;
      seg(p, { k: 'w', a: here, b: to, t0: t, t1: t + dt });
      at(t + dt, () => arriveK(p, t + dt, alt));
      return true;
    }
    function tryK(k, t) {
      const S = K[k]; if ((S.busyN||0) >= (o.kioskServers||1) || !S.q.length) return;
      const t0 = kOpenAt(k, t);
      if (t0 > t) { if (!S.wake) { S.wake = true; at(t0, () => { S.wake = false; tryK(k, t0); }); } return; }
      if (t >= o.kioskClose) { // 閉まった：列の人は屋外をあきらめてフィナーレへ
        while (S.q.length) { const p = S.q.shift(); seg(p, { k: 'q', s: 'K' + k, t0: p.qIn, t1: t }); p.done = p.route.length; p.cutK = true; goNext(p, t, 'K' + k); }
        return;
      }
      const p = S.q.shift(); S.busyN = (S.busyN||0)+1; S.busy = S.busyN >= (o.kioskServers||1);
      const w = t - p.qIn; S.waitSum += w; S.n++; p.waitK += w;
      seg(p, { k: 'q', s: 'K' + k, t0: p.qIn, t1: t });
      const video = o.outdoorDurations
        ? (p.done === 6 ? o.outdoorDurations.seventh : o.outdoorDurations.regular)
        : (desired ? 12 : 24);
      const handoff = Array.isArray(o.kioskHandoff) ? o.kioskHandoff[k-1] : o.kioskHandoff;
      const sv = video + (typeof handoff === 'number' ? handoff : hand[Math.floor(p.random() * hand.length)]);
      seg(p, { k: 's', s: 'K' + k, t0: t, t1: t + sv });
      p.done++; p.kDone = (p.kDone || 0) + 1; p.lastAct = t;
      // 次の人が置けるのは演出が終わって受け渡しのあと。この人は演出の終わりに歩き出す
      at(t + video, () => goNext(p, t + video, 'K' + k));
      at(t + sv, () => { S.busyN--; S.busy = false; tryK(k, t + sv); });
    }
    let rushOn = false; const modeLog = [];
    function indicator(t) { const N = (o.rush && o.rush.N || 60) * 60; let c = 0;
      for (const p of people) { if (!p.recd || p.finStart !== null) continue; if (t - p.lastAct <= N) c++; } return c; }
    function decide(t) {
      if (o.rush === 'always') return true; if (!o.rush) return false;
      if (o.rush.closeOn && t >= o.rush.closeOn) { rushOn = true; return true; }
      const c = indicator(t);
      if (!rushOn && c >= o.rush.on) rushOn = true; else if (rushOn && c <= o.rush.off) rushOn = false;
      return rushOn;
    }
    const C = { q: [], free: o.checkerStations, n: 0, waitSum: 0, maxQ: 0, busySec: 0 };
    function arriveC(p, t) {
      p.waitC = 0; p.preDone = true; p.cPre = false; C.n++; C.nPre = C.n;
      goNext(p, t, 'CHK');
    }
    // 12/6の案C。屋外は各回で尺を固定し、左右の子機は2席とも空いてから適用する。
    let desired = o.policy === 'rush';
    let changedAt = -Infinity;
    let streak = 0;
    const appliedTimes = [];
    function applyWhenIdle(group, t) {
      const requested = desired && !(group.index === 1 && o.secondNormal);
      if (requested === group.applied) return true;
      if (group.free !== o.finaleStations) return false;
      group.applied = requested;
      if (group.index === 0) appliedTimes.push([t, requested]);
      return true;
    }
    function samplePolicy(t) {
      const recent = people.filter(p => t - 900 < p.t && p.t <= t).length;
      const active = indicator(t);
      const qualifies = desired ? recent <= 12 && active <= 60 : recent >= 25 || active >= 100;
      streak = qualifies ? streak + 1 : 0;
      if (streak < (desired ? 15 : 5) || t - changedAt < 1800) return;
      desired = !desired;
      changedAt = t;
      streak = 0;
      groups.forEach(g => tryF(g, t));
    }
    if (o.policy === 'C') {
      for (let t = H(16, 0); t <= H(21, 0); t += 60) at(t, () => samplePolicy(t));
    }
    function arriveF(p, t) { const group = groups[p.group]; group.approaching.delete(p.id); if (t > o.finaleCut) return; p.qIn = t; group.q.push(p); tryF(group, t); }
    function tryF(group, t) {
      if (!applyWhenIdle(group, t)) return;
      while (group.free > 0 && group.q.length) {
        if (t < o.finaleOpen) { if (!group.wake) { group.wake = true; at(o.finaleOpen, () => { group.wake = false; tryF(group, o.finaleOpen); }); } return; }
        if (t > o.finaleCut) return;
        const p = group.q.shift(); group.free--;
        let delay = 0;
        if (o.stagger > 0 && o.finaleStations >= 2) { const dlt = t - F.lastStart; if (dlt < 23.9) delay = Math.min(o.stagger, 23.9 - dlt); }
        F.lastStart = t + delay;
        const rm = decide(t); if (F.lastRm !== undefined && F.lastRm !== rm) F.sw = (F.sw||0)+1; F.lastRm = rm; F.rushN = (F.rushN || 0) + (rm ? 1 : 0); p.rush = rm;
        const sv = o.customFinale ?? (group.applied ? 49.50 : 84.45);
        const seat = group.seats.indexOf(Math.min(...group.seats));
        group.seats[seat] = t + sv + o.finaleExtra;
        const fin = group.index === 1 ? 'FIN2' : 'FIN';
        seg(p, { k: 'q', s: fin, t0: p.qIn, t1: t });
        seg(p, { k: 's', s: fin, t0: t, t1: t + sv });
        p.finStart = t; p.finWait = t - p.qIn; F.n++; F.served.push(p);
        p.finEnd = t + sv; p.leave = p.finEnd; seg(p, { k: 'x', t0: p.finEnd });
        at(p.finEnd + o.finaleExtra, () => { group.free++; tryF(group, p.finEnd + o.finaleExtra); });
      }
    }
    people.forEach(p => at(p.t, () => {
      seg(p, { k: 'r', t0: p.t }); p.lastAct = p.t; p.recd = true;
      if (!p.route.length && !p.intent) { p.leave = p.t; seg(p, { k: 'x', t0: p.t }); return; }
      goNext(p, p.t, 'REC');
    }));
    // 締めの時刻に列に残った人を数える
    at(o.finaleCut + 0.001, () => {
      F.cutList = groups.flatMap(g => g.q); F.cutQueue = F.cutList.length;
      F.cutList.forEach(p => { p.sentHome = o.finaleCut; seg(p, { k: 'q', s: p.group === 1 ? 'FIN2' : 'FIN', t0: p.qIn, t1: o.finaleCut }); seg(p, { k: 'h', t0: o.finaleCut }); });
      for (const group of groups) group.q = [];
    });
    at(o.kioskClose, () => { for (let k = 1; k <= 7; k++) tryK(k, o.kioskClose); });
    if (!o.study) for (let m = H(16, 0); m <= H(21, 0); m += 60) at(m, () => { qlog.push({ t: m, k: [1, 2, 3, 4, 5, 6, 7].map(k => K[k].q.length + (K[k].busy ? 1 : 0)), f: groups.reduce((n,g) => n+g.q.length, 0), c: C.q.length + (o.checkerStations - C.free), fIdle: groups.reduce((n,g) => n+g.free, 0), ind: indicator(m), rush: o.rush === 'always' ? 1 : (o.rush ? (rushOn || (o.rush.closeOn && m >= o.rush.closeOn) ? 1 : 0) : 0), served: F.n }); });
    let guard = 0;
    while (heap.a.length && guard++ < 5e6) { const [t, , f] = heap.pop(); f(t); }
    // 締めのあとにフィナーレへ着いた人（列に並べなかった人）
    const lateArrive = people.filter(p => p.intent && p.finArrive > o.finaleCut).length;
    const intent = people.filter(p => p.intent).length;
    const fArr = {}; people.forEach(p => { if (p.finArrive) { const b = Math.floor(p.finArrive / 900) * 900; fArr[b] = (fArr[b] || 0) + 1; } });
    const finW = F.served.map(p => p.finWait).sort((a, b) => a - b);
    const kw = people.filter(p => p.kDone).map(p => p.waitK / p.kDone).sort((a, b) => a - b);
    const pick = (v, q) => v.length ? v[Math.min(v.length - 1, Math.floor(q * v.length))] : 0;
    return {
      opt: o, people: o.record || o.study ? people : null, qlog,
      appliedTimes, total: people.length, intent, finaleDone: F.n, sentHome: F.cutQueue + lateArrive, inQueueAtCut: F.cutQueue, lateArrive,
      kioskVisits: [1, 2, 3, 4, 5, 6, 7].map(k => K[k].n), kioskWaitMin: [1, 2, 3, 4, 5, 6, 7].map(k => K[k].n ? K[k].waitSum / K[k].n / 60 : 0),
      kioskMaxQ: [1, 2, 3, 4, 5, 6, 7].map(k => K[k].maxQ), kioskWaitPerVisitMed: pick(kw, .5) / 60, kioskWaitPerVisitP90: pick(kw, .9) / 60,
      finaleWaitMed: pick(finW, .5) / 60, finaleWaitP90: pick(finW, .9) / 60, finaleMaxQ: Math.max(...qlog.map(x => x.f)),
      finArrive15: fArr, cutKiosk: people.filter(p => p.cutK).length,
      all7: people.filter(p => (p.kDone || 0) >= 7).length,
      checkerWaitMed: (() => { const v = people.filter(p => p.waitC !== undefined).map(p => p.waitC).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] / 60 : 0; })(),
      checkerMaxQ: C.maxQ, checkerN: C.n, checkerNPre: C.nPre || 0,
      finaleIdleMin: (() => { const a = o.finaleOpen, b = o.finaleCut; let busy = 0; F.served.forEach(p => { busy += Math.max(0, Math.min(b, p.finEnd) - Math.max(a, p.finStart)); }); return (groups.length * o.finaleStations * (b - a) - busy) / 60; })(),
      rushSessions: F.rushN || 0, switches: F.sw || 0,
      firstFinale: F.served.length ? F.served[0].finStart : null,
      arrivedByCut: people.filter(p => p.intent && p.finArrive !== undefined && p.finArrive <= o.finaleCut).length,
      skipped: people.filter(p => p.skipped).length,
      balks: people.reduce((n, p) => n + p.balks, 0), balkPeople: people.filter(p => p.balks).length,
      detours: people.reduce((n, p) => n + p.detours, 0), detourPeople: people.filter(p => p.detours).length,
      venues: groups.map((g, i) => { const v = F.served.filter(p => p.group === i); let b = 0;
        v.forEach(p => { b += Math.max(0, Math.min(o.finaleCut, p.finEnd + o.finaleExtra) - Math.max(o.finaleOpen, p.finStart)); });
        return { n: v.length, util: b / (o.finaleStations * (o.finaleCut - o.finaleOpen)) }; }),
    };
  }
  // 1,000本の想定: その日の希望あり・なしを時刻順に比例抽出して1,000本にし、全員をフィナーレ希望にする
  function expand(a, total) {
    total = total || 1000; a = a.slice().sort((x, y) => x.t - y.t);
    const yes = a.filter(x => x.intent), no = a.filter(x => !x.intent), k = Math.round(total * yes.length / a.length);
    const pick = (src, n) => Array.from({length:n}, (_, i) => Object.assign({}, src[Math.floor((i + .5) * src.length / n)], {intent:true}));
    return pick(yes, k).concat(pick(no, total - k)).sort((x, y) => x.t - y.t);
  }
  root.FPSimAuto = { simulate, DEFAULTS, H, expand };
})(typeof window !== 'undefined' ? window : globalThis);

