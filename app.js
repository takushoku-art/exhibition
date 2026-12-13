(async function () {
  // 要素が見つからなくても止まらないようにする
  const dummy = () => document.createElement('div');
  const $ = (id) => document.getElementById(id) || dummy();

  let data;
  try {
    const res = await fetch('works.yml?t=' + Date.now());
    data = jsyaml.load(await res.text());
  } catch (e) {
    $('ex-title').textContent = '作品データを読み込めませんでした';
    $('ex-year').textContent = 'works.yml の書き方に間違いがないか確認してください。';
    console.error(e);
    return;
  }

  const ex = data.exhibition || {};
  const works = (data.works || []).filter(Boolean);

  document.title = ex.title ? `${ex.title}${ex.year ? ' ' + ex.year : ''} | 展示作品一覧` : '展示作品一覧';
  $('ex-title').textContent = ex.title || '展示作品一覧';
  $('ex-year').textContent = ex.year ? String(ex.year) : '';

  const info = $('ex-info');
  function row(label, build) {
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    build(dd);
    info.append(dt, dd);
  }
  const schedule = [].concat(ex.schedule || ex.date || []);
  if (schedule.length) row('日程', (dd) => {
    const ul = document.createElement('ul');
    schedule.forEach((d) => { const li = document.createElement('li'); li.textContent = d; ul.appendChild(li); });
    dd.appendChild(ul);
  });
  if (ex.place) row('会場', (dd) => {
    const p = document.createElement('span');
    p.className = 'place';
    p.textContent = ex.place;
    dd.appendChild(p);
    if (ex.address) {
      const a = document.createElement('a');
      a.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(ex.address.replace(/^〒\S+\s*/, ''));
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = ex.address + '（地図）';
      dd.appendChild(a);
    }
  });
  // 団体名（Instagram があればリンクにする）
  function org(o) {
    if (typeof o === 'string') o = { name: o };
    const wrap = document.createElement('span');
    wrap.className = 'org';
    if (o.instagram) {
      const id = String(o.instagram).replace(/^@/, '');
      const a = document.createElement('a');
      a.href = 'https://www.instagram.com/' + encodeURIComponent(id) + '/';
      a.target = '_blank';
      a.rel = 'noopener';
      a.innerHTML = '<svg class="ig" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.3" cy="6.7" r="1.2" fill="currentColor"/></svg>';
      const t = document.createElement('span');
      t.textContent = o.name || '@' + id;
      a.appendChild(t);
      a.setAttribute('aria-label', `${o.name || id} のInstagram`);
      wrap.appendChild(a);
    } else {
      wrap.textContent = o.name || '';
    }
    return wrap;
  }
  if (ex.organizer) row('主催', (dd) => dd.appendChild(org(ex.organizer)));
  if (ex.members) row('加盟団体', (dd) => {
    const list = Array.isArray(ex.members) ? ex.members : String(ex.members).split(/[、,]/);
    const box = document.createElement('div');
    box.className = 'orgs';
    list.forEach((m) => box.appendChild(org(typeof m === 'string' ? m.trim() : m)));
    dd.appendChild(box);
  });
  $('ex-message').textContent = (ex.message || '').trim();
  $('footer-title').textContent = [ex.title, ex.year].filter(Boolean).join(' ') + (ex.organizer ? '　主催: ' + (ex.organizer.name || ex.organizer) : '');

  // ==============================================
  //  作品一覧
  // ==============================================
  const list = $('works');
  const dlg = $('detail');
  const NOIMAGE = 'images/noimage.svg';   // 写真がない作品に出すイラスト

  // 団体の一覧を作る（members の short がボタンの名前になる）
  function makeGroups(members, items) {
    const ms = (Array.isArray(members) ? members : []).filter((m) => m && typeof m === 'object');
    const gs = ms.map((m) => ({ key: String(m.short || m.name), name: m.name || m.short, ig: m.instagram }));
    const keys = gs.map((g) => g.key);
    if (items.some((w) => !keys.includes(String(w.group ?? '')))) {
      gs.push({ key: 'その他', name: 'その他', other: true });
    }
    return gs;
  }

  // 今回の展示
  const views = [{
    id: 'now',
    label: '今回の作品',
    works,
    groups: makeGroups(ex.members, works),
    current: true,
  }];

  // 過去の展示（works.yml の archives に並べたファイル）
  for (const file of [].concat(data.archives || [])) {
    try {
      const res = await fetch(String(file) + '?t=' + Date.now());
      if (!res.ok) throw new Error(res.status);
      const a = jsyaml.load(await res.text()) || {};
      const items = (a.works || []).filter(Boolean);
      const id = String(a.id || file);
      views.push({
        id,
        label: a.label || a.title || id,
        title: a.title, date: a.date, place: a.place,
        works: items,
        groups: makeGroups(a.members || ex.members, items),
      });
    } catch (e) {
      console.warn('過去の展示を読み込めませんでした:', file, e);
    }
  }

  const byId = (id) => views.find((v) => v.id === id);
  const latestPast = views[1];
  let view = views[0];
  let group = 'all';
  let query = '';
  let shown = [];
  let current = -1;

  // ---- アドレス（#の後ろ）----
  //   #写真        今回の作品の「写真」
  //   #no-3        今回の作品の3番を開く
  //   #2025        過去の展示
  //   #2025/書道   過去の展示の「書道」
  //   #2025/no-3   過去の展示の3番を開く
  function address(no) {
    const parts = [];
    if (!view.current) parts.push(view.id);
    if (no != null) parts.push('no-' + no);
    else if (group !== 'all') parts.push(group);
    return parts.length ? '#' + parts.map(encodeURIComponent).join('/') : location.pathname + location.search;
  }
  const setAddress = (no) => history.replaceState(null, '', address(no));

  // ---- 今回 / 過去 の切り替え ----
  const viewNav = $('views');
  if (views.length > 1) {
    views.forEach((v) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'view-tab';
      b.dataset.id = v.id;
      b.textContent = v.label;
      b.addEventListener('click', () => { setView(v.id, 'all'); setAddress(); scrollToList(); });
      viewNav.appendChild(b);
    });
  } else {
    viewNav.hidden = true;
  }

  // ---- 団体の切り替え ----
  const filters = $('filters');
  function buildFilters() {
    filters.innerHTML = '';
    // 過去の展示では、作品がない団体のボタンは出さない
    const gs = view.groups.filter((g) => view.current || view.works.some((w) => groupOf(w) === g.key));
    if (gs.length < 2 || view.works.length === 0) { filters.hidden = true; return; }
    filters.hidden = false;
    [{ key: 'all' }, ...gs].forEach((g) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.dataset.key = g.key;
      b.textContent = g.key === 'all' ? 'すべて' : g.key;
      b.setAttribute('aria-pressed', String(g.key === group));
      b.addEventListener('click', () => { setGroup(g.key); setAddress(); scrollToList(); });
      filters.appendChild(b);
    });
  }
  function groupOf(w) {
    const keys = view.groups.filter((g) => !g.other).map((g) => g.key);
    return keys.includes(String(w.group ?? '')) ? String(w.group) : 'その他';
  }
  function scrollToList() {
    (viewNav.hidden ? filters : viewNav).scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function setView(id, g) {
    view = byId(id) || views[0];
    viewNav.querySelectorAll('.view-tab').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === view.id)));
    group = 'all';
    setGroup(g || 'all');
  }
  function setGroup(key) {
    group = view.groups.some((g) => g.key === key) ? key : 'all';
    buildFilters();
    render();
  }

  // ---- お知らせ（準備中・過去の展示の説明）----
  function notice() {
    const box = $('notice');
    box.innerHTML = '';
    const lines = [];
    const nowEmpty = views[0].works.length === 0;
    if (view.current && nowEmpty) {
      lines.push(['strong', '今回の作品は準備中です。開催までお楽しみに！']);
      if (latestPast) lines.push(['link', `それまでは${latestPast.title || '前回の展示'}の作品をご覧ください →`, latestPast.id]);
    } else if (!view.current) {
      lines.push(['strong', `${view.title || view.label}の展示作品です。`]);
      const sub = [view.date, view.place].filter(Boolean).join('　/　');
      if (sub) lines.push(['sub', sub]);
      if (nowEmpty) lines.push(['sub', '今回の作品は準備中です。開催までお楽しみに！']);
    }
    lines.forEach(([kind, text, id]) => {
      if (kind === 'link') {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'notice-link';
        b.textContent = text;
        b.addEventListener('click', () => { setView(id, 'all'); setAddress(); scrollToList(); });
        box.appendChild(b);
      } else {
        const p = document.createElement('p');
        p.className = kind === 'sub' ? 'notice-sub' : 'notice-main';
        p.textContent = text;
        box.appendChild(p);
      }
    });
    box.hidden = lines.length === 0;
    box.classList.toggle('past', !view.current);
  }

  // ---- 作品のタイル ----
  function tile(w, i) {
    const li = document.createElement('li');
    li.className = 'work';

    const btn = document.createElement('button');
    btn.className = 'tile';
    btn.setAttribute('aria-label', `No.${w.no} ${w.title || ''} の説明を見る`);
    btn.addEventListener('click', () => open(i));

    const thumb = document.createElement('span');
    thumb.className = 'thumb';
    const img = document.createElement('img');
    img.src = w.image || NOIMAGE;
    img.alt = w.image ? (w.title || '') : '写真なし';
    img.loading = 'lazy';
    img.onerror = () => { if (!img.src.endsWith(NOIMAGE)) img.src = NOIMAGE; };
    thumb.appendChild(img);
    const no = document.createElement('span');
    no.className = 'badge';
    no.textContent = w.no ?? '-';
    thumb.appendChild(no);

    const cap = document.createElement('span');
    cap.className = 'caption';
    cap.textContent = w.title || '（無題）';

    btn.append(thumb, cap);
    li.appendChild(btn);
    return li;
  }

  function matches(w) {
    if (!query) return true;
    return [w.no, w.title, w.author, w.medium, w.group]
      .map((v) => String(v ?? '').toLowerCase())
      .some((v) => v.includes(query));
  }

  function render() {
    notice();
    list.innerHTML = '';
    shown = [];
    const all = view.works;
    const hits = all.filter(matches);
    const nowEmpty = view.current && all.length === 0;

    // 今回の作品がまだ1つもないときは、団体の見出しも出さない
    const sections = nowEmpty ? [] : (view.groups.length ? view.groups.filter((g) => group === 'all' || g.key === group) : [{ key: null }]);

    sections.forEach((g) => {
      const items = g.key === null ? hits : hits.filter((w) => groupOf(w) === g.key);
      if (!items.length && (query || g.other || !view.current)) return;

      const sec = document.createElement('section');
      sec.className = 'group';
      if (g.key !== null) {
        const head = document.createElement('div');
        head.className = 'group-head';
        const h = document.createElement('h2');
        h.textContent = g.name;
        const n = document.createElement('span');
        n.className = 'group-count';
        n.textContent = `${items.length} 作品`;
        head.append(h, n);
        if (g.ig) {
          const o = org({ name: 'Instagram', instagram: g.ig });
          o.classList.add('group-ig');
          o.querySelector('a').setAttribute('aria-label', `${g.name} のInstagram`);
          head.appendChild(o);
        }
        sec.appendChild(head);
      }
      if (items.length) {
        const ol = document.createElement('ol');
        ol.className = 'works';
        items.forEach((w) => { ol.appendChild(tile(w, shown.length)); shown.push(w); });
        sec.appendChild(ol);
      } else {
        const p = document.createElement('p');
        p.className = 'group-empty';
        p.textContent = '作品は準備中です。';
        sec.appendChild(p);
      }
      list.appendChild(sec);
    });

    const total = group === 'all' ? all.length : all.filter((w) => groupOf(w) === group).length;
    $('count').textContent = all.length ? `${shown.length} / ${total} 作品` : '';
    $('search').closest('.toolbar').hidden = all.length === 0;
    $('empty').hidden = shown.length > 0 || !query;
  }

  // ---- 詳細（タップで出るポップアップ） ----
  function open(i) {
    current = i;
    const w = shown[i];
    $('d-img').hidden = false;
    $('d-img').src = w.image || NOIMAGE;
    $('d-img').alt = w.image ? (w.title || '') : '写真なし';
    $('d-no').textContent = (view.current ? '' : (view.title || view.label) + '　') + 'No. ' + (w.no ?? '-');
    $('d-title').textContent = w.title || '（無題）';
    $('d-reading').textContent = w.reading || '';
    $('d-reading').hidden = !w.reading;
    const by = $('d-by');
    by.innerHTML = '';
    if (w.author) by.append(w.author);
    if (w.instagram) {
      const id = String(w.instagram).replace(/^@/, '');
      const a = document.createElement('a');
      a.href = 'https://www.instagram.com/' + encodeURIComponent(id) + '/';
      a.target = '_blank';
      a.rel = 'noopener';
      a.className = 'd-ig';
      a.textContent = '@' + id;
      by.append(a);
    }
    const spec = [w.medium, w.size, w.period].filter(Boolean).map(String);
    $('d-spec').textContent = spec.join('　/　');
    $('d-spec').hidden = spec.length === 0;
    $('d-desc').textContent = (w.description || '').trim();
    $('d-prev').disabled = i <= 0;
    $('d-next').disabled = i >= shown.length - 1;
    dlg.scrollTop = 0;
    if (!dlg.open) dlg.showModal();
    setAddress(w.no);
  }
  dlg.addEventListener('close', () => { if (!dlg.open) setAddress(); });
  $('d-close').addEventListener('click', () => dlg.close());
  $('d-prev').addEventListener('click', () => current > 0 && open(current - 1));
  $('d-next').addEventListener('click', () => current < shown.length - 1 && open(current + 1));
  // 背景（暗いところ）をタップしても閉じる
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  document.addEventListener('keydown', (e) => {
    if (!dlg.open) return;
    if (e.key === 'ArrowLeft') $('d-prev').click();
    if (e.key === 'ArrowRight') $('d-next').click();
  });

  $('search').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); render(); });

  // ---- 開いたときのアドレスで表示を決める ----
  function fromAddress() {
    const parts = location.hash.slice(1).split('/').filter(Boolean).map(decodeURIComponent);
    let id = 'now';
    if (parts.length && byId(parts[0]) && parts[0] !== 'now') id = parts.shift();
    else if (!parts.length && views[0].works.length === 0 && latestPast) id = latestPast.id;  // 今回が空なら前回を最初に見せる
    const rest = parts[0] || '';
    const m = rest.match(/^no-(.+)$/);
    if (dlg.open) dlg.close();
    setView(id, m ? 'all' : rest);
    if (m) {
      const i = shown.findIndex((w) => String(w.no) === m[1]);
      if (i >= 0) open(i);
    }
  }
  window.addEventListener('hashchange', fromAddress);
  fromAddress();
})();
