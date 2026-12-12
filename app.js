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

  const list = $('works');
  const dlg = $('detail');
  let shown = works;   // 今画面に出ている作品（表示順）
  let current = -1;
  let group = 'all';   // 'all' か 団体の short
  let query = '';

  // ---- 団体（切り替えボタン用） ----
  const memberList = (Array.isArray(ex.members) ? ex.members : [])
    .filter((m) => m && typeof m === 'object');
  const groups = memberList.map((m) => ({ key: String(m.short || m.name), name: m.name || m.short, ig: m.instagram }));
  const keys = groups.map((g) => g.key);
  // どの団体にも当てはまらない作品は「その他」にまとめる
  if (works.some((w) => !keys.includes(String(w.group ?? '')))) {
    groups.push({ key: 'その他', name: 'その他', other: true });
  }
  const groupOf = (w) => (keys.includes(String(w.group ?? '')) ? String(w.group) : 'その他');

  const filters = $('filters');
  function makeFilter(key, label) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.key = key;
    b.textContent = label;
    b.addEventListener('click', () => setGroup(key, true));
    filters.appendChild(b);
  }
  if (groups.length > 1) {
    makeFilter('all', 'すべて');
    groups.forEach((g) => makeFilter(g.key, g.key));
  } else {
    filters.hidden = true;
  }

  function setGroup(key, fromClick) {
    group = groups.some((g) => g.key === key) ? key : 'all';
    filters.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.key === group)));
    history.replaceState(null, '', group === 'all' ? location.pathname : '#' + encodeURIComponent(group));
    render();
    if (fromClick) $('filters').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  // ---- 一覧（画像のタイル） ----
  function tile(w, i) {
    const li = document.createElement('li');
    li.className = 'work';
    li.id = 'no-' + w.no;

    const btn = document.createElement('button');
    btn.className = 'tile';
    btn.setAttribute('aria-label', `No.${w.no} ${w.title || ''} の説明を見る`);
    btn.addEventListener('click', () => open(i));

    const thumb = document.createElement('span');
    thumb.className = 'thumb';
    if (w.image) {
      const img = document.createElement('img');
      img.src = w.image;
      img.alt = w.title || '';
      img.loading = 'lazy';
      thumb.appendChild(img);
    } else {
      const ph = document.createElement('span');
      ph.className = 'noimg';
      ph.textContent = '画像なし';
      thumb.appendChild(ph);
    }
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
    list.innerHTML = '';
    shown = [];
    const hits = works.filter(matches);
    const sections = groups.length
      ? groups.filter((g) => group === 'all' || g.key === group)
      : [{ key: null }];

    sections.forEach((g) => {
      const items = g.key === null ? hits : hits.filter((w) => groupOf(w) === g.key);
      if (!items.length && (query || g.other)) return;   // 検索中・その他は空なら出さない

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

    const total = group === 'all' ? works.length : works.filter((w) => groupOf(w) === group).length;
    $('count').textContent = `${shown.length} / ${total} 作品`;
    $('empty').hidden = shown.length > 0 || !query;
  }

  // ---- 詳細（タップで出るポップアップ） ----
  function open(i) {
    current = i;
    const w = shown[i];
    $('d-img').hidden = !w.image;
    if (w.image) { $('d-img').src = w.image; $('d-img').alt = w.title || ''; }
    $('d-no').textContent = 'No. ' + (w.no ?? '-');
    $('d-title').textContent = w.title || '（無題）';
    $('d-by').textContent = [w.author, w.medium].filter(Boolean).join('　|　');
    $('d-desc').textContent = (w.description || '').trim();
    $('d-prev').disabled = i <= 0;
    $('d-next').disabled = i >= shown.length - 1;
    dlg.querySelector('.d-body').scrollTop = 0;
    dlg.scrollTop = 0;
    if (!dlg.open) dlg.showModal();
    history.replaceState(null, '', '#no-' + w.no);
  }
  function close() {
    dlg.close();
  }
  dlg.addEventListener('close', () =>
    history.replaceState(null, '', group === 'all' ? location.pathname : '#' + encodeURIComponent(group)));
  $('d-close').addEventListener('click', close);
  $('d-prev').addEventListener('click', () => current > 0 && open(current - 1));
  $('d-next').addEventListener('click', () => current < shown.length - 1 && open(current + 1));
  // 背景（暗いところ）をタップしても閉じる
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  document.addEventListener('keydown', (e) => {
    if (!dlg.open) return;
    if (e.key === 'ArrowLeft') $('d-prev').click();
    if (e.key === 'ArrowRight') $('d-next').click();
  });

  $('search').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); render(); });

  // 開いたときのアドレスで表示を決める
  //   …/#写真  → 写真の作品だけ
  //   …/#no-3  → 3番の作品の説明を開く
  function fromAddress() {
    const hash = decodeURIComponent(location.hash.slice(1));
    const m = hash.match(/^no-(.+)$/);
    if (m) {
      setGroup('all', false);
      const i = shown.findIndex((w) => String(w.no) === m[1]);
      if (i >= 0) open(i);
    } else {
      if (dlg.open) dlg.close();
      setGroup(hash, false);
    }
  }
  window.addEventListener('hashchange', fromAddress);
  fromAddress();
})();
