/* SPDX-License-Identifier: GPL-3.0-only */
(function (root) {
  'use strict';
  function mount() {
    const app = root.DikaOffline, Core = root.DikaScheduleCore;
    if (!app || !Core || document.getElementById('dika-schedule')) return;
    const host = document.createElement('div'); host.id = 'dika-schedule';
    // Isolate typography and controls from GreatDay's global h3/button rules,
    // while inheriting the application's actual color tokens and font.
    host.style.fontFamily = getComputedStyle(document.body).fontFamily;
    const view = host.attachShadow({ mode: 'open' });
    view.innerHTML = `<style>
      /* GreatDay 8 tokens: the app defines these for light and dark, so the page follows its theme. */
      :host{--accent:var(--ion-color-primary,#f68a22);--page:var(--gd-comp-color-bg-1,#f0f2f4);--surface:var(--gd-comp-color-bg-2,#fff);--line:var(--ion-border-color,#efefef);--ink:var(--ion-text-color,#292b33);--muted:var(--ion-color-medium,#636469);--radius:var(--gd-comp-border-radius,6px);--title:Sans-Regular,sans-serif;--on-accent:#fff;--in:var(--ion-color-success,#2bb34d);--out:var(--ion-color-danger,#f0624d);font-size:14px;line-height:1.45;color:var(--ink)}
      *,*::before,*::after{box-sizing:border-box}button,input{font-family:inherit;color:inherit}button{cursor:pointer}button:disabled{cursor:default;opacity:.5}button:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
      h2,p{margin:0}svg{display:block;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
      #dika-panel{position:fixed;inset:0;z-index:100001;background:var(--page);transform:translateX(100%);transition:transform .26s cubic-bezier(.32,.72,0,1)}#dika-panel[hidden]{display:none}#dika-panel[data-open]{transform:none}
      #dika-card{display:flex;flex-direction:column;height:100%;max-width:720px;margin:0 auto}
      header{display:flex;align-items:center;gap:8px;flex-shrink:0;padding:var(--ion-safe-area-top,env(safe-area-inset-top,0px)) 8px 0;background:var(--surface);border-bottom:1px solid var(--line)}
      #dika-close{display:grid;place-items:center;width:44px;height:56px;border:0;background:none;color:var(--ink)}#dika-close svg{width:24px;height:24px}
      h2{font-family:var(--title);font-size:20px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .scroll{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:12px 12px 20px}
      .card{background:var(--surface);border:1px solid var(--line);border-radius:calc(var(--radius) + 2px);margin-bottom:12px;overflow:hidden}
      .row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px}
      .label{font-family:var(--title);font-size:16px;font-weight:700}.caption{font-size:12px;color:var(--muted)}
      .switch{position:relative;display:block;flex:0 0 41px;width:41px;height:26px}.switch input{position:absolute;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}.track{display:block;height:26px;border-radius:13px;background:color-mix(in srgb,var(--muted) 45%,var(--surface));transition:background .2s;pointer-events:none}.track::after{content:'';position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0003;transition:transform .2s}.switch input:checked+.track{background:var(--accent)}.switch input:checked+.track::after{transform:translateX(15px)}.switch input:focus-visible+.track{outline:2px solid var(--accent);outline-offset:2px}
      #dika-ready{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted);padding:10px 16px;border-top:1px solid var(--line)}#dika-ready::before{content:'';flex:0 0 8px;height:8px;border-radius:50%;background:var(--muted)}#dika-ready[data-ready]::before{background:var(--in)}
      #dika-state:not(:empty){padding:10px 16px;border-top:1px solid var(--line);font-size:12px}#dika-state p+p{margin-top:6px}
      .times{display:grid;grid-template-columns:1fr 1fr;padding:14px 0}.time-field{position:relative;display:block;padding:0 16px;min-width:0}.time-field+.time-field{border-left:1px solid var(--line)}
      .time-label{display:block;font-size:13px;color:var(--muted)}.time-value{display:block;font-family:var(--title);font-size:28px;font-weight:700;line-height:1.3;font-variant-numeric:tabular-nums;color:var(--in)}.time-field+.time-field .time-value{color:var(--out)}
      input[type=time]{position:absolute;inset:0;width:100%;height:100%;min-width:0;opacity:0;cursor:pointer}.time-field:focus-within{outline:2px solid var(--accent);outline-offset:-2px}
      fieldset{border:0;border-top:1px solid var(--line);margin:0;padding:12px 16px 14px;min-width:0}legend{float:left;width:100%;padding:0;margin-bottom:10px;font-size:13px;color:var(--muted)}#dika-days{clear:both;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
      .day{position:relative}.day input{position:absolute;inset:0;margin:0;width:100%;height:100%;opacity:0;cursor:pointer}.day span{display:grid;place-items:center;min-height:36px;border:1px solid var(--line);border-radius:18px;font-size:12px;color:var(--muted)}.day input:checked+span{background:color-mix(in srgb,var(--accent) 18%,var(--surface));border-color:var(--accent);color:var(--ink);font-weight:700}.day input:focus-visible+span{outline:2px solid var(--accent);outline-offset:2px}
      .hint{font-size:12px;color:var(--muted);margin:0 4px 12px;line-height:1.5}
      .pending{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-left:3px solid var(--accent)}.pending[hidden]{display:none}.pending strong{display:block;font-family:var(--title);font-size:15px}.pending p{font-size:12px;color:var(--muted)}
      #dika-send{flex-shrink:0;border:0;border-radius:var(--radius);padding:10px 16px;background:var(--accent);color:var(--on-accent);font-size:13px;font-weight:700}
      details+details{border-top:1px solid var(--line)}summary{display:flex;align-items:center;gap:8px;padding:14px 16px;font-size:14px;cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}summary span{margin-left:auto;font-size:12px;color:var(--muted)}summary::after{content:'';width:7px;height:7px;margin:0 2px 0 auto;border:solid var(--muted);border-width:2px 2px 0 0;transform:rotate(45deg);transition:transform .2s}summary span:not(:empty)~*,summary:has(span:not(:empty))::after{margin-left:4px}details[open]>summary::after{transform:rotate(135deg)}
      details>:not(summary){margin-left:16px;margin-right:16px}details>:last-child{margin-bottom:14px}
      ol,ul{list-style:none;padding:0;margin-top:0;margin-bottom:0}#dika-queue,#dika-log{max-height:200px;overflow-y:auto}#dika-queue li,#dika-log li,#dika-skip-list li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--line);font-size:13px}#dika-log li{display:block}
      .log-time,.empty{font-size:12px;color:var(--muted)}
      .tool-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
      button.export,input[type=date]{min-height:36px;padding:0 14px;border:1px solid var(--accent);border-radius:var(--radius);background:transparent;color:var(--accent-ink,var(--accent));font-size:13px;font-weight:700}input[type=date]{border-color:var(--line);color:var(--ink);font-weight:400}
      #dika-skip-list button{border:0;background:none;color:var(--out);font-size:13px}
      #dika-diag{padding:10px;border-radius:var(--radius);background:var(--page);font-size:10px;overflow:auto;white-space:pre-wrap;max-height:220px}
      #dika-tool-notice{font-size:12px;color:var(--muted);margin:0 4px}
      footer{flex-shrink:0;padding:12px 16px calc(12px + var(--ion-safe-area-bottom,env(safe-area-inset-bottom,0px)));background:var(--surface);border-top:1px solid var(--line)}
      #dika-save{display:block;width:100%;height:46px;border:0;border-radius:var(--radius);background:var(--accent);color:var(--on-accent);font-size:15px;font-weight:700;letter-spacing:.06em}#dika-save:active{filter:brightness(.92)}
      #dika-message{font-size:12px;color:var(--muted);margin-top:8px;text-align:center}#dika-message:empty{display:none}#dika-message[data-error]{color:var(--out)}
      @media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
    </style>
    <div id="dika-panel" hidden>
      <section id="dika-card" role="dialog" aria-modal="true" aria-labelledby="dika-title">
        <header><button id="dika-close" type="button" aria-label="Kembali"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H5m7-7-7 7 7 7"/></svg></button><h2 id="dika-title">Jadwal Absen</h2></header>
        <div class="scroll">
          <div class="card pending" id="dika-pending" hidden><div><strong id="dika-pending-title"></strong><p id="dika-pending-text"></p></div><button id="dika-send" type="button">Kirim sekarang</button></div>
          <form id="dika-form">
            <div class="card">
              <div class="row"><div><label class="label" for="dika-enabled">${app.features.scheduler ? 'Absen otomatis' : 'Pengingat aktif'}</label><p class="caption">WITA · toleransi 15 menit</p></div><label class="switch"><input id="dika-enabled" type="checkbox" role="switch" aria-label="Absen terjadwal"><span class="track"></span></label></div>
              <p id="dika-ready"></p><div id="dika-state" role="status"></div>
            </div>
            <div class="card">
              <div class="times"><label class="time-field"><span class="time-label">Jam Masuk</span><span class="time-value" id="dika-in-display" aria-hidden="true"></span><input id="dika-in" type="time" required aria-label="Jam masuk"></label><label class="time-field"><span class="time-label">Jam Keluar</span><span class="time-value" id="dika-out-display" aria-hidden="true"></span><input id="dika-out" type="time" required aria-label="Jam pulang"></label></div>
              <fieldset><legend>Hari kerja</legend><div id="dika-days"></div></fieldset>
            </div>
            <p class="hint">${app.features.scheduler ? 'Buka GreatDay atau ketuk pengingat dalam 15 menit sejak jadwal. Online: tekan tombol absen di halaman GreatDay. Tanpa koneksi: catatan ditahan sampai Anda menekan Kirim. ' : ''}Agar pengingat tepat waktu, izinkan "Alarm &amp; pengingat" di Info aplikasi.</p>
          </form>
          <div class="card">
            ${app.features.scheduler || app.features.reminders ? '<details id="dika-skip"><summary>Libur &amp; cuti <span id="dika-skip-count"></span></summary><div class="tool-actions"><button id="dika-skip-today" type="button" class="export">Lewati hari ini</button><input id="dika-skip-date" type="date" aria-label="Tanggal libur atau cuti"><button id="dika-skip-add" type="button" class="export">Tambah</button></div><ul id="dika-skip-list"></ul></details>' : ''}
            <details><summary>Catatan offline <span id="dika-queue-count"></span></summary><ol id="dika-queue"></ol><p id="dika-queue-empty" class="empty">Belum diperiksa.</p><p id="dika-sync-state" class="log-time"></p></details>
            ${app.features.diagnostics ? `<details><summary>Riwayat <span id="dika-count"></span></summary><ol id="dika-log"></ol><p id="dika-empty" class="empty">Belum ada catatan.</p><button id="dika-clear-history" type="button" class="export">Bersihkan riwayat</button></details>
            <details><summary>Diagnostik</summary><button id="dika-export" type="button" class="export">Ekspor diagnostik</button><pre id="dika-diag" hidden></pre></details>
            <details id="dika-trial-tools"><summary>Uji coba</summary><p class="caption">Reset hanya pengunci hari ini. Percobaan berikutnya dapat menambah kehadiran asli.</p><div class="tool-actions"><button id="dika-reset-in" type="button" class="export">Reset masuk</button><button id="dika-reset-out" type="button" class="export">Reset pulang</button></div></details>` : ''}
          </div>
          <p id="dika-tool-notice" role="status"></p>
        </div>
        <footer><button id="dika-save" type="submit" form="dika-form">Simpan Jadwal</button><p id="dika-message" role="status" aria-live="polite"></p></footer>
      </section>
    </div>`;
    document.body.appendChild(host);
    const $ = id => view.getElementById('dika-' + id);
    // Keep the host application's surfaces/accent. Text contrast belongs to
    // this custom panel; do not change Morphe or GreatDay global styles.
    function updateContrast() {
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = getComputedStyle($('save')).backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      const channels = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => {
        const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
      });
      const luminance = channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
      const accent = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      ctx.fillStyle = getComputedStyle($('card')).backgroundColor; ctx.fillRect(0, 0, 1, 1);
      const surface = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      const light = rgb => rgb.map(v => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }).reduce((a,v,i) => a + v * [.2126,.7152,.0722][i], 0);
      const bg = light(surface), end = bg > .179 ? 0 : 255;
      for (let step = 0; step <= 100; step++) {
        const rgb = accent.map(v => Math.round(v + (end - v) * step / 100)), ink = light(rgb);
        if ((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05) >= 4.5) {
          host.style.setProperty('--accent-ink', 'rgb(' + rgb.join(',') + ')'); break;
        }
      }
    }
    updateContrast();
    new MutationObserver(updateContrast).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    new MutationObserver(updateContrast).observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateContrast);
    const hasSchedule = app.features.scheduler || app.features.reminders;
    $('form').hidden = !hasSchedule; $('save').hidden = !hasSchedule;
    if (!hasSchedule) $('title').textContent = 'Absensi';
    const names = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    const fullNames = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
    names.forEach((name, i) => {
      const label = document.createElement('label'); label.className = 'day';
      const input = document.createElement('input'); input.type = 'checkbox'; input.value = String(i + 1); input.setAttribute('aria-label', fullNames[i]);
      const span = document.createElement('span'); span.textContent = name; label.append(input, span); $('days').appendChild(label);
    });
    function populate() {
      const c = app.settings();
      $('enabled').checked = c.enabled; $('in').value = c.inTime; $('out').value = c.outTime;
      $('in-display').textContent = c.inTime; $('out-display').textContent = c.outTime;
      $('days').querySelectorAll('input').forEach(el => { el.checked = c.days.includes(+el.value); });
    }
    for (const slot of ['in', 'out']) {
      $(slot).oninput = () => { $(slot + '-display').textContent = $(slot).value || '—:—'; };
      $(slot).onclick = () => { try { $(slot).showPicker?.(); } catch (_) { /* Native focus remains available. */ } };
    }
    const statusLabels = { 'reset-test': 'Reset uji', running: 'Berjalan', 'needs-user': 'Perlu diperiksa', 'stored-offline': 'Tersimpan offline', interrupted: 'Terputus', 'online-preview': 'Halaman kirim online dibuka' };
    const scheduleLabels = {
      disabled: 'Nonaktif', 'off-day': 'Bukan hari kerja', reminder: 'Pengingat aktif; pencatatan otomatis tidak dipilih', scheduled: 'Menunggu jadwal', missed: 'Lewat toleransi 15 menit',
      waiting: 'Menunggu pencatatan', running: 'Sedang mencatat', 'needs-user': 'Perlu diperiksa; tidak diulang otomatis',
      'already-attempted': 'Sudah dicoba hari ini; perubahan jam tidak mengulang',
      interrupted: 'Percobaan terputus; periksa GreatDay', queued: 'Tersimpan di antrean offline; belum berarti diterima server',
      'saved-unchecked': 'Pernah tersimpan offline; antrean belum terverifikasi',
      'queue-missing': 'Catatan sudah tidak ada di antrean; penerimaan server belum terverifikasi'
      , 'skipped-date': 'Libur atau cuti; dilewati', 'online-preview': 'Halaman GreatDay dibuka; pastikan tombol absen sudah ditekan'
    };
    let skipSignature = null;
    app.render = () => {
      const waiting = app.pendingCount || 0;
      $('pending').hidden = !waiting;
      if (waiting) {
        $('pending-title').textContent = waiting + ' kehadiran belum dikirim';
        $('pending-text').textContent = app.isOffline() ? 'Tanpa koneksi. Ditahan sampai Anda menekan Kirim.' : 'Ditahan sampai Anda menekan Kirim.';
        $('send').disabled = app.isOffline();
      }
      const snapshot = app.diagnostics();
      renderSkipDates();
      for (const entry of document.querySelectorAll('[data-dika-entry] .profile-label')) {
        const text = waiting ? `Jadwal absen · ${waiting} belum dikirim` : 'Jadwal absen';
        if (entry.textContent !== text) entry.textContent = text;
      }
      const queue = snapshot.queueIds || [];
      const held = new Set(snapshot.pendingIds);
      $('queue-count').textContent = queue.length ? String(queue.length) : '';
      $('queue-empty').hidden = queue.length > 0;
      $('queue-empty').textContent = snapshot.queueIds === null ? 'Belum diperiksa.' : 'Tidak ada catatan offline.';
      const qList = $('queue'); qList.textContent = '';
      for (const id of queue) {
        const row = document.createElement('li'), label = document.createElement('span'), state = document.createElement('span');
        label.textContent = 'Catatan #' + id;
        state.className = 'log-time'; state.textContent = app.features.sendGate || held.has(id) ? 'Menunggu kirim' : 'Tersimpan offline';
        row.append(label, state); qList.appendChild(row);
      }
      $('sync-state').textContent = waiting ? waiting + ' catatan menunggu konfirmasi kirim.' : '';
      for (const id of ['reset-in','reset-out','clear-history']) if ($(id)) $(id).disabled = !app.engine || !!app.active || !!app.engine.busy;
      const ready = snapshot.readiness;
      $('ready').textContent = app.features.scheduler ? (ready || 'Siap · lokasi tanpa kamera') : (snapshot.accountKnown ? 'Akun GreatDay aktif' : 'Menunggu akun GreatDay');
      $('ready').toggleAttribute('data-ready', !ready && app.features.scheduler);
      $('state').textContent = '';
      for (const item of snapshot.scheduleState || []) {
        const line = document.createElement('p');
        line.textContent = `${item.slot === 'in' ? 'Masuk' : 'Pulang'} ${item.scheduled} · ${scheduleLabels[item.state] || item.state}`;
        $('state').appendChild(line);
      }
      $('message').textContent = $('message').hasAttribute('data-error') ? app.notice : '';
      if (!app.features.diagnostics) return;
      const items = (app.engine?.history || []).slice(-Core.HISTORY_LIMIT).reverse();
      $('count').textContent = items.length ? String(items.length) : '';
      $('empty').hidden = items.length > 0;
      const list = $('log'); list.textContent = '';
      for (const item of items) {
        const row = document.createElement('li'), line = document.createElement('div'), status = document.createElement('span'), time = document.createElement('p');
        const entry = app.engine?.ledger[item.key];
        const scheduled = item.scheduled || entry?.scheduled, slot = item.slot || entry?.slot;
        line.className = 'log-line'; status.textContent = (scheduled ? `${slot === 'out' ? 'Pulang' : 'Masuk'} ${scheduled} · ` : '') + (statusLabels[item.status] || item.status); line.append(status);
        time.className = 'log-time'; time.textContent = new Date(item.at).toLocaleString('id-ID', { timeZone: Core.ZONE }); row.title = item.message; row.append(line, time);
        list.appendChild(row);
      }
    };
    function renderSkipDates() {
      if (!$('skip-list')) return;
      const dates = app.settings().skipDates || [], signature = dates.join();
      if (signature === skipSignature) return;
      skipSignature = signature;
      $('skip-count').textContent = dates.length ? String(dates.length) : '';
      $('skip-list').textContent = '';
      for (const date of dates) {
        const row = document.createElement('li'), label = document.createElement('span'), remove = document.createElement('button');
        label.textContent = new Date(`${date}T00:00:00Z`).toLocaleDateString('id-ID', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
        remove.type = 'button'; remove.textContent = 'Hapus'; remove.onclick = () => skip(date, false);
        row.append(label, remove); $('skip-list').appendChild(row);
      }
    }
    async function skip(date, on) {
      try { await app.setSkipDate(date, on); $('tool-notice').textContent = on ? 'Tanggal dilewati.' : 'Tanggal dihapus.'; }
      catch (error) { $('tool-notice').textContent = error.message || 'Tanggal belum tersimpan.'; }
      app.render();
    }
    if ($('skip-today')) $('skip-today').onclick = () => skip(Core.wall(Date.now(), Core.ZONE).date, true);
    if ($('skip-add')) $('skip-add').onclick = () => skip($('skip-date').value, true);
    let closeTimer, previousFocus, appRoot, previousInert;
    function open() {
      clearTimeout(closeTimer); previousFocus = document.activeElement;
      appRoot = document.querySelector('app-root'); previousInert = appRoot?.inert;
      if (appRoot) appRoot.inert = true;
      populate(); app.render(); app.refreshQueue(true).catch(() => {}); $('panel').hidden = false;
      requestAnimationFrame(() => { $('panel').setAttribute('data-open', ''); $('close').focus(); });
    }
    function close() {
      $('panel').removeAttribute('data-open');
      if (appRoot) appRoot.inert = previousInert;
      closeTimer = setTimeout(() => { $('panel').hidden = true; }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 210);
      if (previousFocus && previousFocus !== host && previousFocus.isConnected) previousFocus.focus();
    }
    function toolAction(message, action) {
      if (!root.confirm(message)) return;
      try { action(); $('tool-notice').textContent = app.notice; }
      catch (error) { $('tool-notice').textContent = error.message || 'Tindakan belum dapat dilakukan.'; }
    }
    if ($('native-permissions')) $('native-permissions').onclick = async () => {
      try { await app.nativeController.request('permissions'); }
      catch (error) { $('tool-notice').textContent = error.message; }
    };
    if ($('clear-history')) $('clear-history').onclick = () => toolAction('Bersihkan riwayat panel? Pengunci percobaan dan catatan GreatDay tetap disimpan.', () => app.clearHistory());
    for (const slot of ['in','out']) if ($('reset-' + slot)) $('reset-' + slot).onclick = () => toolAction(
      'Reset percobaan ' + (slot === 'in' ? 'masuk' : 'pulang') + ' hari ini? Percobaan berikutnya dapat menambah kehadiran asli. Catatan GreatDay tidak dihapus.', () => app.resetTrial(slot));
    $('send').onclick = async () => {
      $('send').disabled = true;
      try { await app.confirmSend(); await app.refreshQueue(true); }
      catch (error) { app.notice = error.message || 'Pengiriman belum bisa dimulai.'; }
      $('tool-notice').textContent = app.notice;
      app.render();
    };
    if ($('export')) $('export').onclick = async () => {
      $('diag').hidden = false;
      $('diag').textContent = JSON.stringify(app.diagnostics(), null, 2);
      const text = $('diag').textContent;
      try {
        if (root.navigator?.share) { await root.navigator.share({ title: 'Diagnostik Morphe', text }); return; }
        throw Error('share unavailable');
      } catch (_) {
        try { await root.navigator?.clipboard?.writeText(text); app.notice = 'Diagnostik disalin ke papan klip.'; }
        catch (_) { app.notice = 'Diagnostik ditampilkan di bawah; salin manual.'; }
        app.render();
      }
    };
    app.onPending = () => { if ($('panel').hidden) open(); };
    // The only entry point is a row inside GreatDay's own profile menu. The row is
    // a copy of a native one, so it follows the app's theme and typography.
    // Angular re-renders that menu, hence the observer.
    function addProfileEntry() {
      for (const list of document.querySelectorAll('app-home-profile .list-box')) {
        if (list.querySelector('[data-dika-entry]')) continue;
        const base = [...list.querySelectorAll('.list-section')].find(el => el.querySelector('.profile-label') && !el.querySelector('ion-toggle'));
        if (!base) continue;
        const item = base.cloneNode(true);
        item.setAttribute('data-dika-entry', ''); item.setAttribute('role', 'button'); item.setAttribute('tabindex', '0'); item.removeAttribute('id');
        item.querySelector('.profile-label').textContent = 'Jadwal absen';
        const icon = item.querySelector('.icon-box');
        if (icon) icon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/></svg>';
        const activate = event => {
          event.preventDefault(); event.stopPropagation();
          try { item.closest('ion-modal,ion-popover')?.dismiss(); item.closest('ion-menu')?.close(); }
          catch (_) { /* GreatDay may manage its own close. */ }
          setTimeout(open, 250);
        };
        item.addEventListener('click', activate);
        item.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') activate(event); });
        base.after(item);
        app.render();
      }
    }
    new MutationObserver(addProfileEntry).observe(document.documentElement, { childList: true, subtree: true });
    addProfileEntry();
    $('close').onclick = close;
    document.addEventListener('ionBackButton', event => {
      if (!$('panel').hidden) event.detail.register(10000, close);
    });
    $('panel').onkeydown = event => {
      if (event.key === 'Escape') close();
      if (event.key !== 'Tab') return;
      const elements = [...$('card').querySelectorAll('button,input,summary')].filter(el => !el.disabled && el.getClientRects().length);
      const first = elements[0], last = elements[elements.length - 1];
      if (event.shiftKey && view.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && view.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    $('form').onsubmit = async event => {
      event.preventDefault(); $('save').disabled = true; $('message').removeAttribute('data-error'); $('message').textContent = '';
      try {
        await app.configure({ enabled: $('enabled').checked, inTime: $('in').value, outTime: $('out').value,
          days: [...$('days').querySelectorAll('input:checked')].map(el => +el.value) });
        populate();
        close();
      } catch (error) { app.notice = error.message || 'Jadwal belum tersimpan.'; $('message').setAttribute('data-error', ''); app.render(); }
      finally { $('save').disabled = false; }
    };
    app.render();
    setInterval(() => { app.poll(); }, 1000);
    document.addEventListener('visibilitychange', () => {
      app.poll();
      if (document.visibilityState === 'visible') app.refreshNotifications(false).catch(() => {});
    });
    app.poll();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true }); else mount();
})(globalThis);
