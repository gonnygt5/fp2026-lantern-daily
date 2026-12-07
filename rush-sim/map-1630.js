(function (root) {
  'use strict';

  const START = 16 * 3600;
  const END = 21 * 3600;
  const STATIONS = ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7'];

  function upperBound(values, value) {
    let lo = 0, hi = values.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (values[mid] <= value) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function preparePath(source, offset) {
    const points = source.map(p => [p[0] - offset[0], p[1] - offset[1]]);
    const lengths = [0];
    for (let i = 1; i < points.length; i++) {
      lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    }
    return { points, lengths, total: lengths[lengths.length - 1] || 0 };
  }

  function pathPoint(path, ratio) {
    if (!path || !path.points.length) throw new Error('移動経路がありません');
    if (ratio <= 0 || !path.total) return path.points[0].slice();
    if (ratio >= 1) return path.points[path.points.length - 1].slice();
    const distance = path.total * ratio;
    let index = upperBound(path.lengths, distance);
    index = Math.min(Math.max(index, 1), path.points.length - 1);
    const a = path.points[index - 1], b = path.points[index];
    const length = path.lengths[index] - path.lengths[index - 1];
    const f = length ? (distance - path.lengths[index - 1]) / length : 0;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }

  function prepareGeometry(data) {
    const offset = data.mapOffset;
    const points = {};
    const paths = {};
    Object.keys(data.routes.points).forEach(name => {
      const p = data.routes.points[name];
      points[name] = [p[0] - offset[0], p[1] - offset[1]];
    });
    Object.keys(data.routes.path).forEach(key => {
      paths[key] = preparePath(data.routes.path[key], offset);
    });
    return { points, paths };
  }

  function prepareScenario(scenario, raw, geometry) {
    const finishTimes = [], homeTimes = [];
    const people = raw.people.map(person => {
      const segments = person.seg.map((segment, index) => Object.assign({ order: index }, segment))
        .sort((a, b) => a.t0 - b.t0 || a.order - b.order);
      const finish = segments.find(s => s.k === 's' && (s.s === 'FIN' || s.s === 'FIN2'));
      const sent = segments.find(s => s.k === 'h');
      const finishTime = finish ? finish.t1 : null;
      // 締め後に到着した人は元の sim に h 区間がないため、FIN 到着時刻から退場表示する。
      const homeTime = sent ? sent.t0 : (person.intent && person.finArrive > raw.opt.finaleCut ? person.finArrive : null);
      if (finishTime !== null) finishTimes.push(finishTime);
      if (homeTime !== null) homeTimes.push(homeTime);
      return {
        id: person.id, color: person.c, segments,
        starts: segments.map(s => s.t0),
        finishTime, homeTime, exit: segments.some(s => s.s === 'FIN2' || s.b === 'FIN2') ? 'FIN2-REC' : 'FIN-REC',
        returnDuration: 120 + (person.id * 37 % 61)
      };
    });
    finishTimes.sort((a, b) => a - b);
    homeTimes.sort((a, b) => a - b);
    return { scenario, raw, geometry, people, finishTimes, homeTimes, logTimes: raw.qlog.map(q => q.t) };
  }

  function queuePosition(name, index, origin) {
    // 台の横に列を伸ばし、長い列は折り返す。
    const directions = {
      K1: [-1, 1], K2: [1, 1], K3: [1, 1], K4: [-1, 1],
      K5: [-1, 1], K6: [-1, 1], K7: [1, 1], CHK: [-1, 1], FIN: [1, 1], FIN2: [1, 1]
    };
    const direction = directions[name] || [1, 1];
    const across = name === 'FIN' || name === 'FIN2' ? 23 : 15;
    const col = index % across, row = Math.floor(index / across);
    return [origin[0] + direction[0] * (14 + col * 6), origin[1] + direction[1] * (8 + row * 6)];
  }

  function snapshot(model, time) {
    const queues = { K1: [], K2: [], K3: [], K4: [], K5: [], K6: [], K7: [], CHK: [], FIN: [], FIN2: [] };
    const busy = { K1: 0, K2: 0, K3: 0, K4: 0, K5: 0, K6: 0, K7: 0, CHK: 0, FIN: 0, FIN2: 0 };
    const active = [];
    const geometry = model.geometry;
    for (const person of model.people) {
      let kind = null, position = null, segment = null;
      if (person.finishTime !== null && time >= person.finishTime) {
        if (time < person.finishTime + person.returnDuration) {
          kind = 'returned';
          position = pathPoint(geometry.paths[person.exit] || geometry.paths['FIN-REC'], (time - person.finishTime) / person.returnDuration);
        }
      } else if (person.homeTime !== null && time >= person.homeTime) {
        if (time < person.homeTime + person.returnDuration) {
          kind = 'sentHome';
          position = pathPoint(geometry.paths[person.exit] || geometry.paths['FIN-REC'], (time - person.homeTime) / person.returnDuration);
        }
      } else {
        let index = upperBound(person.starts, time) - 1;
        for (; index >= 0; index--) {
          const candidate = person.segments[index];
          if (candidate.k === 'x' || candidate.k === 'h') break;
          if (candidate.t1 !== undefined && candidate.t0 <= time && time < candidate.t1) {
            segment = candidate;
            break;
          }
        }
        if (segment) {
          if (segment.k === 'w') {
            kind = 'walking';
            position = pathPoint(geometry.paths[segment.a + '-' + segment.b], (time - segment.t0) / (segment.t1 - segment.t0));
          } else if (segment.k === 'q' && queues[segment.s]) {
            kind = 'queue';
          } else if (segment.k === 's' || segment.k === 'c') {
            kind = segment.k === 's' ? 'service' : 'checker';
            const base = geometry.points[segment.s];
            position = [base[0] + (person.id % 3 - 1) * 5, base[1] + ((person.id % 5) - 2) * 4];
            if (segment.k === 's' && busy[segment.s] !== undefined) busy[segment.s]++;
            if (segment.k === 'c' && segment.s === 'CHK') busy.CHK++;
          }
        }
      }
      if (kind) {
        const dot = { id: person.id, color: person.color, kind, position, segment };
        active.push(dot);
        if (kind === 'queue') queues[segment.s].push(dot);
      }
    }
    Object.keys(queues).forEach(name => {
      queues[name].sort((a, b) => a.segment.t0 - b.segment.t0 || a.id - b.id);
      if (geometry.points[name]) queues[name].forEach((dot, index) => { dot.position = queuePosition(name, index, geometry.points[name]); });
    });
    const done = upperBound(model.finishTimes, time);
    const logIndex = Math.max(0, upperBound(model.logTimes, time) - 1);
    return {
      time, active, queues, busy, done,
      hour: done - upperBound(model.finishTimes, time - 3600),
      home: upperBound(model.homeTimes, time),
      rush: Boolean(model.raw.qlog[logIndex] && model.raw.qlog[logIndex].rush)
    };
  }

  const api = { START, END, STATIONS, upperBound, preparePath, pathPoint, prepareGeometry, prepareScenario, snapshot };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FPDisplay = api;
})(typeof window !== 'undefined' ? window : globalThis);
