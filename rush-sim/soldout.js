(() => {
  'use strict';
  const d = window.FPSoldout;
  const el = id => document.getElementById('so-' + id);
  const names = ['2人×1組', '3人×1組', '2人×2組'];
  const people = n => n.toLocaleString('ja-JP') + '人';
  const wait = minutes => minutes.toFixed(1) + '分';
  function clock(t, seconds=false) {
    if (t === null) return '該当なし';
    const pad = n => String(n).padStart(2,'0');
    return Math.floor(t/3600)+':'+pad(Math.floor(t/60)%60)+(seconds?':'+pad(Math.floor(t)%60):'');
  }
  function comparison(id, heads, rows) {
    const table = document.createElement('table'), head = table.createTHead().insertRow();
    heads.forEach(h => {
      const th=document.createElement('th'); th.scope='col'; th.textContent=h; head.append(th);
    });
    const body=table.createTBody();
    for (const row of rows) {
      const tr=body.insertRow();
      row.forEach((value,i) => {
        const td=document.createElement(i?'td':'th');
        if (!i) td.scope='row'; else td.dataset.label=heads[i];
        td.textContent=value; tr.append(td);
      });
    }
    el(id).replaceChildren(table);
  }
  function chart(grid, offset, selected) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 600 262'); svg.setAttribute('role','img');
    svg.setAttribute('aria-label','来場400人から1400人までのフィナーレ体験人数。選択した人数の数値は次の表に掲載。');
    function add(tag,attrs,label) {
      const node=document.createElementNS(svg.namespaceURI,tag);
      for (const [key,v] of Object.entries(attrs)) node.setAttribute(key,v);
      if (label!==undefined) node.textContent=label;
      svg.append(node); return node;
    }
    const x=n=>56+(n-400)*520/1000, y=n=>219-190*n/1400;
    const sizes=d.counts.filter(n=>n>=400);
    for (const n of [0,350,700,1050,1400]) {
      add('line',{x1:56,x2:576,y1:y(n),y2:y(n),class:'gridline'});
      add('text',{x:49,y:y(n)+4,'text-anchor':'end'},String(n));
    }
    for (const n of [400,600,800,1000,1200,1400]) add('text',{x:x(n),y:241,'text-anchor':'middle'},String(n));
    add('text',{x:56,y:16},'体験人数（人）');
    add('line',{x1:x(selected),x2:x(selected),y1:29,y2:219,class:'cursor'});
    const colors=['var(--teal)','var(--blue)','var(--violet)','var(--neutral-line)'];
    const get=(n,i)=>i===3?grid[n].intent:grid[n].rows[offset+i].ok;
    for (const i of [3,2,1,0]) {
      const points=sizes.map(n=>x(n)+','+y(get(n,i))).join(' ');
      add('polyline',{points,stroke:colors[i],fill:'none','stroke-width':i===3?1.7:3,'stroke-dasharray':i===3?'5 5':'none'});
      if (i!==3) add('circle',{cx:x(selected),cy:y(get(selected,i)),r:4.5,fill:colors[i],stroke:'white','stroke-width':1.5});
    }
    el('graph').replaceChildren(svg);
  }
  function refresh() {
    const p=d.profiles[el('intent').value];
    const offset=(el('open').value==='16'?6:0)+(el('hand').value==='10'?3:0);
    const n=+el('n').value, point=p.grid[n], forecast=+el('forecast').value;
    const policy=p.policies[forecast], estimate=p.grid[forecast], choice=offset+(+el('case').value);
    const formatClose=a=>a.accepted===forecast?'制限不要':clock(a.at);
    el('value').value=people(n);
    el('current').textContent='来場'+people(n)+'のうち、フィナーレを希望するのは'+people(point.intent)+'です。';
    el('want').textContent=people(point.intent);
    names.forEach((_,i)=>{
      const served=point.rows[offset+i].ok;
      el('ok-'+i).textContent=served.toLocaleString('ja-JP');
      const bar=el('bar-'+i);
      bar.max=point.intent;
      bar.value=served;
      bar.setAttribute('aria-valuetext',people(point.intent)+'のうち'+people(served));
    });
    chart(p.grid,offset,n);
    comparison('capacity',['フィナーレ','初めて未体験が出る来場人数','体験できた','希望して未体験','待ちの中央値','最長待ち'],
      names.map((name,j)=>{
        const i=offset+j,r=point.rows[i];
        return [name,people(p.firstFail[i]),people(r.ok),people(r.no),wait(r.med),wait(r.max)];
      }));
    el('outdoor').textContent='来場'+people(n)+'で屋外の平均待ちが最長なのは屋外0'+point.up+'の'+wait(point.wait)+'です。受付2台には、最も混む連続1時間に'+people(point.peak)+'の受付完了が必要です。1人あたり平均'+(7200/point.peak).toFixed(1)+'秒以内が目安です。';
    comparison('gates',['フィナーレ','先着人数の上限','時刻で締める場合','その時刻までの入園'],
      names.map((name,j)=>{const i=offset+j;return [name,people(policy.cap[i].accepted),formatClose(policy.time[i]),people(policy.time[i].accepted)];}));
    comparison('rejected',['フィナーレ','制限なしで未体験','最初の未体験者の受付','以後の希望者が全員未体験'],
      names.map((name,j)=>{const r=estimate.rows[offset+j];return [name,people(r.no),clock(r.first,true),clock(r.tail,true)];}));
    const r=estimate.rows[choice], cap=policy.cap[choice], time=policy.time[choice];
    comparison('options',['運用方法','入園をお断り','入園後に未体験','体験した人の待ち（中央値）','現場で必要なこと'],[
      ['人数で締める（'+people(cap.accepted)+'）',people(forecast-cap.accepted),'0人',wait(cap.med),'受付2台で累計を共有し、残数を案内'],
      ['時刻で締める（'+formatClose(time)+'）',people(forecast-time.accepted),'0人',wait(time.med),'締め時刻を周知し、両方の受付を同時に終了'],
      ['フィナーレで時間指定整理券','0人',people(r.no),wait(r.med)+'（集合後は最大5分）','開始枠を発券し、枠終了と再集合を案内']
    ]);
    el('upstream').textContent='屋外のいずれかの台で平均待ちが5分に達する最初の来場規模は'+people(p.outdoorFive)+'、フィナーレに空きがあっても屋外・移動の後に20:30を過ぎる人が出始めるのは'+people(p.upstreamLate)+'です。受付は来場'+people(p.peakOverObserved)+'から、最も混む1時間の必要処理が12/5の実績'+people(d.peakObserved)+'を上回ります。受付前の到着時刻と1件の処理時間は未計測のため、受付2台が実際に詰まり始める人数は未確定です。';
  }
  document.querySelectorAll('#soldout select,#soldout input').forEach(e=>e.addEventListener('input',refresh));
  refresh();
})();