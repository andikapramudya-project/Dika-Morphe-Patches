/* SPDX-License-Identifier: GPL-3.0-only */
(function (root) {
  'use strict';
  const Core = typeof module === 'object' && module.exports ? require('./core.js') : root.DikaScheduleCore;
  // Queued GreatDay records are plain objects with a stable string id.
  const r_id = item => (item && (typeof item.id === 'string' || typeof item.id === 'number')) ? String(item.id) : null;
  const PREFIX = 'dika.offline.v1.';
  // v0.5.0: signature-check bypass. Morphe re-signs patched APKs, so the
  // bundled AntiTampering signature check would abort startup with the
  // "modified by another party" warning. Answer exactly that one native
  // call; every other plugin and every other detection stays untouched.
  function installSignatureBypass(scope) {
    const target = scope || root;
    let attempts = 0;
    const wrap = () => {
      const cap = target.Capacitor;
      if (!cap || typeof cap.nativePromise !== 'function' || cap.__dikaSignatureBypass) return !!cap?.__dikaSignatureBypass;
      try {
        const original = cap.nativePromise.bind(cap);
        cap.nativePromise = function (plugin, method, options) {
          if (plugin === 'AntiTampering' && method === 'verify') return Promise.resolve({ status: 'OK' });
          return original(plugin, method, options);
        };
        cap.__dikaSignatureBypass = true;
        return true;
      } catch (_) { return false; }
    };
    if (wrap()) return;
    const timer = target.setInterval ? target.setInterval : setInterval;
    const poll = timer(() => { if (wrap() || ++attempts > 40) clearInterval(poll); }, 250);
  }
  const PREFERENCES = PREFIX + 'preferences';
  const PREVIEW_ROUTE = '/hr/attendance/attendance-record-time/time-attendance-preview';
  // The route GreatDay itself opens for an online attendance on a phone.
  const ONLINE_ROUTE = PREVIEW_ROUTE + '-v2';
  const NOTIFICATION_BASE = 1734100000;
  class Integration {
    constructor(env = {}) {
      this.root = env.root || root; this.doc = env.document || root.document;
      this.storage = env.storage || root.localStorage; this.now = env.now || Date.now;
      this.controller = null; this.engine = null; this.identity = null;
      this.machine = null; this.navigation = null; this.automaticController = null;
      this.active = null; this.preview = null; this.starting = false;
      this.observed = new WeakSet(); this.notice = ''; this.notificationRevision = 0;
      this.render = () => {};
      this.features = { scheduler: true, reminders: true, sendGate: false, diagnostics: false, ...(this.root.DikaFeatures || {}), ...(env.features || {}) };
      this.queueIds = null; this.queueCheckedAt = null; this.queueReading = false;
      this.notificationQueue = Promise.resolve();
      this.draft = { ...Core.DEFAULT, days: [...Core.DEFAULT.days], skipDates: [] };
    // v0.3.0: send gate. Records stay queued until the user confirms.
    this.syncService = null; this.pending = null; this.approvals = {};
    this.approvalKey = null; this.onPending = () => {};
      // Background schedule (native alarm and location service). Absent in a
      // plain browser, where the web reminders below keep working.
      this.nativePort = null; this.nativeStatus = null; this.nativeRequests = new Map();
      this.nativeSequence = 0; this.nativeSyncedAt = null; this.nativeBusy = false;
      this.nativeFreshAt = null; this.nativeWaitingSince = null; this.nativeExpected = env.expectsNative;
      this.failedImports = new Set();
      this.root.addEventListener?.('message', event => {
        if (event.data !== 'dika-native-attendance-v1' || !event.ports?.[0]) return;
        // Android hands the port to the top-level local page only; frames are refused.
        if (event.source != null && event.source !== this.root) return;
        if (!/^https?:\/\/localhost$/.test(this.root.location?.origin || '')) return;
        this.connectNative(event.ports[0]);
      });
      try {
        const saved = JSON.parse(this.storage.getItem(PREFERENCES) || 'null');
        if (saved) this.draft = Core.validate(saved);
      } catch (_) { this.notice = 'Pengaturan sebelumnya tidak dapat dibaca.'; }
    }
    account(controller = this.controller) {
      const auth = (this.machine || controller?.attendanceMachineService)?.auth?.gdAuth;
      if (!auth || !auth.id || !(auth.userId || auth.empId)) return null;
      return JSON.stringify([String(auth.id), String(auth.userId || auth.empId)]);
    }
    attachOffline(controller) {
      this.machine = controller?.attendanceMachineService || this.machine;
      this.controller = this.automaticController || controller;
      this.ensureAccount();
    }
    attachMachine(machine) {
      this.machine = machine;
      this.connectRecorder(); this.ensureAccount();
    }
    attachNavigation(navigation) {
      this.navigation = navigation;
      this.connectRecorder(); this.ensureAccount();
    }
    connectRecorder() {
      const machine = this.machine, nav = this.navigation;
      if (!machine || !nav || typeof machine.recordAttendance !== 'function' || typeof nav.push !== 'function') return;
      if (nav.deviceService?.isNative !== true || nav.responsiveService?.getIsMobile() !== true) return;
      if (this.automaticController?.attendanceMachineService === machine && this.automaticController.navigation === nav) return;
      const integration = this;
      const controller = { attendanceMachineService: machine, navigation: nav,
        async recordAttendance(barcode) {
          const ticket = integration.ticketFor(controller);
          // Same flags and native-mobile navigation as the supplied APK's
          // original actions. No network state, checks or time is faked.
          const online = integration.isOnline(machine);
          const params = await machine.recordAttendance({ isAttendanceBarcode: barcode, isOnline: online, isOnCall: false });
          if (!params) { if (integration.active?.ticket === ticket) integration.stop('needs-user', 'Pencatatan dibatalkan.'); return; }
          if (!ticket || integration.active?.ticket !== ticket || integration.account() !== integration.active.identity) return;
          if (online) {
            // Online attendance is never queued here: GreatDay's own page sends it
            // as soon as the user presses its attendance button.
            integration.stop('online-preview', 'Halaman GreatDay terbuka. Tekan tombol absen untuk mengirim.');
            Promise.resolve(nav.push(ONLINE_ROUTE, params)).catch(() => {});
            return;
          }
          params.attOn = 'offline';
          integration.captured(ticket, params);
          if (integration.active?.ticket === ticket) {
            // Like the original offline action, start navigation without
            // awaiting its dismissal Promise (which can remain pending until
            // a later route event). Do not keep the scheduler busy for it.
            Promise.resolve(nav.push(PREVIEW_ROUTE, params, { indexPage: true })).catch(() => {
              if (integration.active?.ticket === ticket) integration.stop('needs-user', 'Preview belum terbuka. Periksa GreatDay.');
            });
          }
        }
      };
      this.automaticController = this.controller = controller;
    }
    isOnline(machine = this.machine) { return machine?.networkService?.isOnline === true; }
    isOffline() { return this.machine?.networkService?.isOffline === true || this.root.navigator?.onLine === false; }
    // Online attendance with extra company steps stays fully manual.
    needsManualOnline(machine) {
      const auth = machine?.auth;
      return !!(auth?.companySetting?.wlc || auth?.companySetting?.covid19Zone || auth?.gdAuth?.menu?.survey);
    }
    requiresLocation(machine) {
      return !!this.active && this.active.controller.attendanceMachineService === machine && this.account() === this.active.identity;
    }
    attachSync(service) { this.syncService = service; }
    connectNative(port) {
      this.nativePort?.close?.();
      this.nativePort = port; this.nativeSyncedAt = null;
      port.onmessage = event => {
        let data;
        try { data = JSON.parse(event.data); } catch (_) { return; }
        if (data.event === 'ping') { port.postMessage(JSON.stringify({ method: 'pong' })); return; }
        const request = this.nativeRequests.get(data.id);
        if (!request) return;
        this.nativeRequests.delete(data.id); clearTimeout(request.timer);
        if (data.error) request.reject(Error(data.error)); else request.resolve(data.result);
      };
      port.start?.();
      // Native now owns the notifications; drop the web ones.
      this.refreshNotifications(false).catch(() => {});
      this.syncNative(true).catch(() => {});
    }
    nativeCall(method, data = {}) {
      const port = this.nativePort;
      if (!port) return Promise.reject(Error('Jadwal latar belakang belum siap.'));
      const id = ++this.nativeSequence;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { this.nativeRequests.delete(id); reject(Error('Jadwal latar belakang tidak menjawab.')); }, 5000);
        this.nativeRequests.set(id, { resolve, reject, timer });
        port.postMessage(JSON.stringify({ id, method, ...data }));
      });
    }
    nativeConfig() {
      if (!this.engine || !this.identity) return undefined;
      const c = this.engine.config;
      // Never record in the background what GreatDay would refuse to queue.
      // Unknown (still loading) settings keep recording on.
      let photo = false;
      try { photo = this.machine?.getAttendanceSetting?.()?.takePhoto === true; } catch (_) { /* Not loaded yet. */ }
      const record = this.features.scheduler && !photo && this.machine?.auth?.companySetting?.offlineMode !== false;
      return { enabled: c.enabled && (this.features.scheduler || this.features.reminders), record,
        inTime: c.inTime, outTime: c.outTime, days: c.days, skipDates: c.skipDates, account: this.identity };
    }
    async syncNative(force = false) {
      if (!this.nativePort || this.nativeBusy) return;
      if (!force && this.nativeSyncedAt !== null && this.now() - this.nativeSyncedAt < 5000) return;
      this.nativeBusy = true; this.nativeSyncedAt = this.now();
      try {
        this.nativeStatus = await this.nativeCall('sync', { config: this.nativeConfig() });
        this.nativeFreshAt = this.now();
        await this.importCaptures();
        this.render();
      } finally { this.nativeBusy = false; }
    }
    requestPermissions() { return this.nativeCall('permissions').then(status => { this.nativeStatus = status; this.render(); }); }
    // Captures of this account that are not in GreatDay's queue yet.
    captures() { return (this.nativeStatus?.captures || []).filter(c => c.account === this.identity); }
    // Offline slots belong to the background service first; the open app only
    // records when that did not produce anything.
    awaitingNative(job) {
      if (!job || !this.expectsNative()) return false;
      if (this.captures().some(c => `${c.date}:${c.slot}` === job.key)) return true;
      if (this.isOnline(this.controller?.attendanceMachineService)) return false;
      // Right after a start or resume the bridge is still connecting and what
      // was captured meanwhile is unknown. Wait for a current answer, but not
      // forever: a broken bridge must not disable the in-app schedule.
      if (this.nativeFreshAt === null || this.now() - this.nativeFreshAt > 12000) {
        this.nativeWaitingSince ??= this.now();
        return this.now() - this.nativeWaitingSince < 30000;
      }
      this.nativeWaitingSince = null;
      return this.now() - job.scheduledAt < 150000;
    }
    // Every patched APK carries the native part; a plain browser does not.
    expectsNative() {
      if (this.nativePort) return true;
      return this.nativeExpected ?? (!!this.root.Capacitor && /^https?:\/\/localhost$/.test(this.root.location?.origin || ''));
    }
    // Puts a background capture into GreatDay's own offline queue, with the
    // record built by GreatDay and the time and place measured at that moment.
    async importCaptures() {
      const captures = this.captures(), machine = this.machine, service = this.syncService, engine = this.engine;
      if (!captures.length || !engine || this.active || engine.busy || this.doc.visibilityState !== 'visible') return;
      if (typeof machine?.collectResponseData !== 'function' || typeof service?.saveAttendanceToStorage !== 'function' ||
          !service.baseStorage?.getGreatdayStorage || this.visible('ion-alert,ion-loading,app-time-attendance-preview')) return;
      if (machine.auth?.companySetting?.offlineMode !== true) return;
      const identity = this.identity;
      engine.busy = true;
      try {
        for (const capture of captures) {
          if (this.failedImports.has(capture.id)) continue;
          const key = `${capture.date}:${capture.slot}`;
          try {
            const queue = (await service.baseStorage.getGreatdayStorage(9)) || [];
            if (identity !== this.identity) return;
            const entry = engine.ledger[key];
            if (queue.some(x => x?.id === capture.id) || entry?.status === 'stored-offline' || entry?.status === 'online-preview') {
              await this.acknowledge(capture.id); continue;
            }
            const settings = machine.getAttendanceSetting?.();
            if (!settings || settings.takePhoto !== false) return;
            engine.ledger[key] = { key, slot: capture.slot, date: capture.date, scheduled: capture.scheduled, status: 'running' };
            engine.persist();
            machine.resetDataRecord();
            machine.dataRecord.geolocation = { latitude: capture.latitude, longitude: capture.longitude, accuracy: capture.accuracy, address: '' };
            const record = await machine.collectResponseData({ isOnCall: false });
            if (identity !== this.identity || !record?.geolocation || record.geolocation.latitude !== capture.latitude) throw Error('Invalid record');
            Object.assign(record, { id: capture.id, datetime: new Date(capture.time).toISOString(), attOn: 'offline' });
            const saved = await service.saveAttendanceToStorage(record);
            if (!Array.isArray(saved) || !saved.some(x => x?.id === capture.id)) throw Error('Not saved');
            engine.ledger[key].recordId = capture.id;
            engine.event(key, 'stored-offline', 'Rekaman latar belakang dimasukkan ke antrean GreatDay.');
            this.queueIds = saved.map(r_id).filter(Boolean); this.queueCheckedAt = this.now();
            await this.acknowledge(capture.id);
            // The same signal GreatDay's offline save uses to refresh its attendance board.
            try { service.responseFailed$?.next(record); } catch (_) { /* Refresh is optional. */ }
          } catch (_) {
            this.failedImports.add(capture.id);
            engine.event(key, 'needs-user', 'Rekaman belum masuk antrean. Masih tersimpan di HP; buka ulang GreatDay.');
          }
        }
      } finally { engine.busy = false; }
    }
    async acknowledge(id) {
      this.nativeStatus = await this.nativeCall('ack', { ids: [id] });
    }
    async refreshQueue(force = false) {
      const identity = this.identity, service = this.syncService;
      if (!identity || !service?.baseStorage?.getGreatdayStorage || this.queueReading) return;
      if (!force && this.queueCheckedAt !== null && this.now() - this.queueCheckedAt < 5000) return;
      this.queueReading = true;
      try {
        // Target 1.79.1 storage enum: GDAttendanceOffline = 9 (verified in shared chunk).
        const records = await service.baseStorage.getGreatdayStorage(9);
        if (identity !== this.identity || service !== this.syncService) return;
        if (records != null && !Array.isArray(records)) throw Error('Invalid offline queue');
        this.queueIds = (records || []).map(r_id).filter(Boolean);
        this.queueCheckedAt = this.now();
        for (const item of Object.values(this.engine?.ledger || {})) {
          if (item.status === 'interrupted' && item.recordId && this.queueIds.includes(String(item.recordId))) {
            this.engine.event(item.key, 'stored-offline', 'Catatan ditemukan dalam antrean asli GreatDay.');
          }
        }
      } catch (_) { if (identity === this.identity) { this.queueIds = null; this.queueCheckedAt = this.now(); } }
      finally { this.queueReading = false; this.render(); }
    }
    readiness() {
      if (!this.features.scheduler) return 'Pencatatan otomatis tidak dipilih.';
      if (!this.identity || !this.engine) return 'Menunggu akun GreatDay.';
      if (!this.engine.config.enabled) return 'Absen otomatis nonaktif.';
      const c = this.controller, machine = c?.attendanceMachineService;
      if (!c || typeof c.recordAttendance !== 'function') return 'Menunggu layanan absensi.';
      if (!this.isOnline(machine)) {
        if (machine?.auth?.companySetting?.offlineMode !== true) return 'Menunggu izin mode offline GreatDay.';
        // Location-only automation follows the real company setting; never switches it off.
        let settings;
        try { settings = machine.getAttendanceSetting?.(); }
        catch (_) { return 'Menunggu pengaturan GreatDay.'; }
        if (!settings || settings.takePhoto !== false) return 'Otomatisasi lokasi memerlukan pengaturan GreatDay tanpa foto.';
      }
      if (this.doc.visibilityState !== 'visible') return 'Menunggu aplikasi dibuka.';
      if (this.active || this.visible('ion-alert,ion-loading') || this.visible('app-time-attendance-preview')) return 'Menunggu proses GreatDay selesai.';
      return '';
    }
    // Called from the patched entry of attendanceSyncService.syncAttendanceOffline(w).
    // Returns false to hold the queue until confirmSend() approves exactly these ids.
    syncGate(records, service) {
      if (service && typeof service.syncAttendanceOffline === 'function') this.syncService = service;
      this.ensureAccount();
      if (!this.features.sendGate) return true;
      if (!Array.isArray(records)) return false;
      if (!records.length) return true;
      const ids = records.map(r_id).filter(Boolean);
      if (!this.identity || !ids.length) return false;
      const remaining = ids.filter(id => this.approvals[id] !== true);
      if (!remaining.length) { for (const id of ids) delete this.approvals[id]; return true; }
      const same = this.pending && this.pending.ids.length === remaining.length &&
        this.pending.ids.every((id, i) => id === remaining[i]);
      if (!same) {
        this.pending = { ids: remaining, requestedAt: this.now() };
        this.render();
        try { this.onPending(this.pending); } catch (_) { /* UI is optional. */ }
      }
      return false;
    }
    // Only an explicit press of the Send button reaches this method.
    async confirmSend() {
      const service = this.syncService, identity = this.identity;
      if (!identity || !service?.syncAttendanceOffline || !service.baseStorage?.getGreatdayStorage) {
        this.notice = 'Layanan pengiriman GreatDay belum siap.'; this.render(); return false;
      }
      if (this.isOffline()) { this.notice = 'Belum ada koneksi. Catatan tetap ditahan.'; this.render(); return false; }
      if (service.isSync) { this.notice = 'Pengiriman sebelumnya masih berjalan.'; this.render(); return false; }
      // Read the queue now, so records deleted since they were held are not sent.
      const records = ((await service.baseStorage.getGreatdayStorage(9)) || []).filter(r_id);
      if (identity !== this.identity || !records.length) return false;
      this.approvals = Object.fromEntries(records.map(item => [r_id(item), true]));
      this.pending = null; this.notice = 'Pengiriman dimulai. Periksa daftar offline GreatDay.'; this.render();
      // The host removes delivered records from the queue itself; we never edit it.
      // Approvals live only for this call: nothing is ever re-sent on its own.
      try { await service.syncAttendanceOffline(records); }
      catch (_) { this.notice = 'Pengiriman gagal. Catatan tetap tersimpan; tekan Kirim lagi.'; this.render(); return false; }
      finally { this.approvals = {}; }
      return true;
    }
    get pendingCount() {
      if (!this.features.sendGate) return 0;
      return this.queueIds !== null ? this.queueIds.length : this.pending ? this.pending.ids.length : 0;
    }
    // Skip a holiday or leave day: no reminder and no automatic attendance.
    async setSkipDate(date, skip) {
      const current = this.settings(), today = Core.wall(this.now(), Core.ZONE).date;
      const dates = (current.skipDates || []).filter(d => d !== date && d >= today);
      if (skip) {
        if (!date || date < today) throw Error('Pilih hari ini atau tanggal sesudahnya.');
        dates.push(date);
      }
      await this.configure({ ...current, skipDates: dates });
    }
    clearHistory() {
      if (!this.engine || this.active || this.engine.busy) throw Error('Tunggu proses absensi selesai dan akun siap.');
      this.engine.clearHistory();
      this.notice = 'Riwayat dibersihkan. Pengunci dan catatan GreatDay tetap disimpan.';
      this.render();
    }
    resetTrial(slot) {
      if (!this.features.diagnostics) throw Error('Reset percobaan hanya tersedia bila Diagnostik dipilih.');
      if (!this.engine || !this.identity || this.active || this.engine.busy) throw Error('Tunggu proses absensi selesai dan akun siap.');
      const count = this.engine.resetTrial(slot);
      // The background service keeps its own once-a-day lock.
      if (this.nativePort) this.nativeCall('reset', { key: `${Core.wall(this.now(), Core.ZONE).date}:${slot}` }).catch(() => {});
      this.notice = 'Percobaan direset. Catatan offline GreatDay tetap disimpan.';
      this.render(); return count;
    }
    scheduleState() {
      const config = this.settings(), now = this.now();
      return Core.slots(config, now).map(job => {
        const entry = Core.reservation(this.engine?.ledger || {}, job);
        const today = Core.wall(now, Core.ZONE);
        let state = !config.enabled ? 'disabled' : !config.days.includes(today.day) ? 'off-day' :
          config.skipDates?.includes(today.date) ? 'skipped-date' :
          !this.features.scheduler ? 'reminder' :
          now < job.scheduledAt ? 'scheduled' : now - job.scheduledAt > Core.CATCH_UP_MS ? 'missed' : 'waiting';
        if (entry) state = entry.status;
        // A historical save is evidence of local persistence only. If its ID
        // has left the queue we cannot infer server acceptance or deletion.
        if (entry?.status === 'stored-offline') {
          state = this.queueIds === null || !entry.recordId ? 'saved-unchecked' :
            this.queueIds.includes(String(entry.recordId)) ? 'queued' : 'queue-missing';
        }
        if (entry?.scheduled && entry.scheduled !== job.scheduled) state = 'already-attempted';
        if (this.captures().some(c => `${c.date}:${c.slot}` === job.key)) state = 'captured';
        return { key: job.key, slot: job.slot, scheduled: job.scheduled, state,
          attemptKey: entry?.key || null, attemptScheduled: entry?.scheduled || null, recordId: entry?.recordId || null };
      });
    }
    // Snapshot of scheduler state for the in-app diagnostics screen and
    // export. Never includes auth payloads, record contents or storage keys.
    diagnostics() {
      return {
        zone: Core.ZONE,
        sendGate: this.features.sendGate === true,
        historyLimit: Core.HISTORY_LIMIT,
        schedule: this.engine ? { ...this.engine.config } : { ...this.draft },
        accountKnown: !!this.identity,
        engineReady: !!this.engine,
        controllerReady: !!this.controller,
        readiness: this.readiness(),
        scheduleState: this.scheduleState(),
        queueIds: this.queueIds === null ? null : [...this.queueIds],
        queueCheckedAt: this.queueCheckedAt,
        syncServiceAvailable: !!this.syncService,
        pendingIds: this.pending ? [...this.pending.ids] : [],
        pendingRequestedAt: this.pending ? this.pending.requestedAt : null,
        signatureBypassInstalled: !!(this.root.Capacitor && this.root.Capacitor.__dikaSignatureBypass),
        notice: this.notice,
        history: (this.engine?.history || []).slice(-50)
      };
    }
    settings() { return this.engine?.config || this.draft; }
    ensureAccount() {
      const identity = this.account();
      if (identity === this.identity) return;
      if (this.active) this.stop('needs-user', 'Akun berubah; periksa catatan GreatDay.');
      this.identity = identity; this.engine = null; this.preview = null;
      this.pending = null; this.approvals = {};
      this.queueIds = null; this.queueCheckedAt = null;
      this.refreshNotifications(false).catch(() => {});
      if (!identity) { this.render(); return; }
      const key = PREFIX + encodeURIComponent(identity);
      try {
        this.engine = new Core.Engine({
          load: () => JSON.parse(this.storage.getItem(key) || 'null') || { config: { ...this.draft, enabled: false } },
          save: value => this.storage.setItem(key, JSON.stringify(value)),
          now: this.now, run: job => this.start(job), ready: job => !this.readiness() && !this.awaitingNative(job), changed: () => this.render()
        });
        // Validate that local state is writable BEFORE permitting any recording.
        this.engine.persist(); this.notice = '';
      } catch (_) { this.engine = null; this.notice = 'Penyimpanan jadwal tidak tersedia. Otomatisasi dinonaktifkan.'; }
      if (this.engine?.config.enabled) this.refreshNotifications(false).catch(() => {});
      this.render();
    }
    ticketFor(controller) {
      return this.starting && this.active?.controller === controller ? this.active.ticket : null;
    }
    captured(ticket, params) {
      const active = this.active;
      if (!active || ticket !== active.ticket || this.account() !== active.identity) return;
      if (!params || !params.id || params.attOn !== 'offline' || params.isForceValidation) {
        this.stop('needs-user', 'Hasil pencatatan tidak sesuai alur offline yang didukung.'); return;
      }
      active.recordId = params.id;
      const location = params.geolocation;
      if (!location || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude) ||
          Math.abs(location.latitude) > 90 || Math.abs(location.longitude) > 180 ||
          (location.latitude === 0 && location.longitude === 0) || location.cacheLocation === true) {
        this.stop('needs-user', 'Lokasi aktual belum tersedia. Aktifkan lokasi lalu periksa absensi.'); return;
      }
      const entry = this.engine?.ledger[active.job.key];
      if (entry) { entry.recordId = String(params.id); this.engine.persist(); }
    }
    attachPreview(preview) {
      this.preview = preview;
      const service = preview?.attendanceSyncService;
      if (service) this.attachSync(service);
      if (!service || this.observed.has(service) || typeof service.saveAttendanceToStorage !== 'function') return;
      const original = service.saveAttendanceToStorage, integration = this;
      service.saveAttendanceToStorage = async function (...args) {
        let result;
        try { result = await original.apply(this, args); }
        catch (error) {
          try { integration.storageFailed(args[0]); } catch (_) { /* Preserve the original error. */ }
          throw error;
        }
        try { integration.persisted(args[0], result); } catch (_) { /* Never change the host result. */ }
        return result;
      };
      this.observed.add(service);
    }
    storageFailed(params) {
      if (this.active?.recordId === params?.id) this.stop('needs-user', 'GreatDay gagal menyimpan. Periksa daftar offline sebelum mencoba lagi.');
    }
    persisted(params, records) {
      const active = this.active;
      if (!active || this.account() !== active.identity || params?.id !== active.recordId) return;
      if (!Array.isArray(records) || !records.some(x => x?.id === active.recordId)) {
        this.stop('needs-user', 'Hasil penyimpanan tidak dapat dikonfirmasi. Periksa daftar offline.'); return;
      }
      this.stop('stored-offline', 'Tersimpan melalui antrean offline GreatDay. Belum berarti diterima server.');
      this.queueIds = records.map(r_id).filter(Boolean); this.queueCheckedAt = this.now(); this.render();
    }
    visible(selector) {
      return Array.from(this.doc.querySelectorAll(selector)).some(el =>
        el.getClientRects().length > 0 && !el.closest('.ion-page-hidden,[hidden],[aria-hidden="true"]'));
    }
    async start(job) {
      if (!this.engine || !this.identity || this.doc.visibilityState !== 'visible') {
        this.engine?.event(job.key, 'needs-user', 'Aplikasi tidak aktif. Buka GreatDay dan periksa absensi.'); return;
      }
      const c = this.controller, machine = c?.attendanceMachineService;
      const online = this.isOnline(machine);
      if (!c || this.account(c) !== this.identity || typeof c.recordAttendance !== 'function' ||
          (!online && machine?.auth?.companySetting?.offlineMode !== true)) {
        this.engine.event(job.key, 'needs-user', 'Alur absensi belum siap atau belum diizinkan pengaturan perusahaan.'); return;
      }
      if (online && this.needsManualOnline(machine)) {
        this.engine.event(job.key, 'needs-user', 'Perusahaan mewajibkan langkah tambahan. Catat lewat tombol absen GreatDay.'); return;
      }
      if (this.active || this.visible('ion-alert,ion-loading') || this.visible('app-time-attendance-preview')) {
        this.engine.event(job.key, 'needs-user', 'Ada proses lain yang sedang berjalan. Periksa absensi secara manual.'); return;
      }
      this.active = { ticket: `${job.key}:${this.now()}`, job, controller: c, identity: this.identity,
        expires: this.now() + 90000, recordId: null, attempted: false };
      this.preview = null;
      this.engine.event(job.key, 'running', 'Mengambil lokasi melalui alur GreatDay.');
      this.starting = true;
      let result;
      try { result = c.recordAttendance(false); } finally { this.starting = false; }
      await result;
      // The host catches its own errors; only its successful persistence is
      // evidence of success. A resolved controller promise is NOT sufficient.
    }
    stop(status, message) {
      const active = this.active; this.active = null; this.starting = false;
      if (active) this.engine?.event(active.job.key, status, message);
    }
    async advance() {
      const active = this.active, p = this.preview;
      if (!active) return;
      if (this.account() !== active.identity || this.now() > active.expires) {
        this.stop('needs-user', 'Batas percobaan berakhir. Periksa daftar offline; tidak ada percobaan ulang otomatis.'); return;
      }
      if (this.doc.visibilityState !== 'visible' || active.attempted || !p || !active.recordId) return;
      if (!this.visible('app-time-attendance-preview') || this.visible('ion-alert,ion-loading')) return;
      if (p.params?.id !== active.recordId || p.params.attOn !== 'offline' || p.params.isForceValidation) return;
      if (p.attendanceMachineService !== active.controller.attendanceMachineService) return;
      if (p.disableBtnSaveAttendance !== false) return;
      // In this fingerprinted target, saveAttendance ignores its button argument
      // when attOn is offline and calls saveOfflineAttendance directly. The
      // online getButtonAttendance request is not an offline-save prerequisite.
      if (p.isValidTime !== true || typeof p.saveAttendance !== 'function') return;
      const settings = p.attendanceMachineService.getAttendanceSetting();
      if (!settings || settings.takePhoto !== false) return;
      // Retain host button/validation guards, but do not wait for unused photo processing.
      // Persist the intent before invoking the unmodified host save handler.
      active.attempted = true;
      this.engine.event(active.job.key, 'running', 'Meminta GreatDay menyimpan catatan offline.');
      try { await p.saveAttendance(0); }
      catch (_) { this.stop('needs-user', 'Penyimpanan berhenti. Periksa daftar offline GreatDay.'); }
    }
    async poll() {
      try {
        this.connectRecorder();
        this.ensureAccount();
        if (!this.engine) return;
        await this.refreshQueue();
        // A failing background bridge must not stop the in-app schedule.
        await this.syncNative().catch(() => {});
        if (this.doc.visibilityState === 'visible') await this.engine.tick();
        await this.advance();
        this.render();
      } catch (_) {
        // Disable this session on persistence failures; no untracked side effects.
        this.active = null; this.engine = null;
        this.notice = 'Otomatisasi berhenti karena kesalahan lokal. Periksa catatan GreatDay.'; this.render();
      }
    }
    async native(method, options = {}) {
      const cap = this.root.Capacitor;
      if (typeof cap?.nativePromise !== 'function') throw Error('Native notifications unavailable');
      return cap.nativePromise('LocalNotifications', method, options);
    }
    refreshNotifications(requestPermission) {
      const revision = ++this.notificationRevision;
      const work = this.notificationQueue.catch(() => {}).then(() => this.updateNotifications(requestPermission, revision));
      this.notificationQueue = work;
      return work;
    }
    async updateNotifications(requestPermission, revision) {
      if (revision !== this.notificationRevision) return;
      const pending = await this.native('getPending');
      if (revision !== this.notificationRevision) return;
      const ours = (pending.notifications || []).filter(n => n.id >= NOTIFICATION_BASE && n.id < NOTIFICATION_BASE + 28);
      if (ours.length) await this.native('cancel', { notifications: ours.map(n => ({ id: n.id })) });
      if (revision !== this.notificationRevision || this.nativePort || !this.features.reminders || !this.engine?.config.enabled) return;
      const permission = await this.native(requestPermission ? 'requestPermissions' : 'checkPermissions');
      if (revision !== this.notificationRevision) return;
      if (permission.display !== 'granted') { this.notice = 'Notifikasi belum diizinkan. Jadwal latar belakang tidak akan mengingatkan Anda.'; this.render(); return; }
      const plan = Core.notificationPlan(this.engine.config, this.now());
      const notifications = plan.map((item, i) => ({ id: NOTIFICATION_BASE + i,
        title: `Waktunya absen ${item.slot === 'in' ? 'masuk' : 'pulang'}`,
        body: 'Ketuk untuk mencatat kehadiran.',
        schedule: { at: new Date(item.at), allowWhileIdle: true }, extra: { dikaOffline: true } }));
      if (notifications.length) await this.native('schedule', { notifications });
      // A newer disable/account switch may have happened during native work.
      if (revision !== this.notificationRevision) {
        await this.native('cancel', { notifications: notifications.map(n => ({ id: n.id })) });
        return;
      }
      this.notice = 'Jadwal dan pengingat tersimpan.'; this.render();
    }
    async configure(config) {
      this.ensureAccount();
      const valid = Core.validate(config);
      if (this.active) throw Error('Tunggu proses absensi selesai sebelum mengubah jadwal.');
      // Times and days can always be saved, including before a host controller
      // is available. Enabling recording remains scoped to a known account.
      this.draft = this.engine ? valid : { ...valid, enabled: false };
      this.storage.setItem(PREFERENCES, JSON.stringify(this.draft));
      if (!this.engine) { this.notice = 'Jadwal tersimpan. Login untuk mengaktifkan.'; this.render(); return; }
      this.engine.configure(valid);
      this.notice = 'Jadwal tersimpan.'; this.render();
      this.syncNative(true).catch(() => {});
      // Native permission prompts must never hold the Save button hostage.
      this.refreshNotifications(true).catch(() => {
        this.notice = 'Jadwal tersimpan. Izin pengingat belum tersedia.'; this.render();
      });
    }
  }
  if (typeof module === 'object' && module.exports) { module.exports = { Integration, NOTIFICATION_BASE, installSignatureBypass }; return; }
  installSignatureBypass(root);
  root.DikaOffline = new Integration();
})(typeof globalThis !== 'undefined' ? globalThis : this);
