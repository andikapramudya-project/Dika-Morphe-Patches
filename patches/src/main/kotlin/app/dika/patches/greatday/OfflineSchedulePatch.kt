/* SPDX-License-Identifier: GPL-3.0-only */
package app.dika.patches.greatday

import app.morphe.patcher.patch.ApkFileType
import app.morphe.patcher.patch.AppTarget
import app.morphe.patcher.patch.Compatibility
import app.morphe.patcher.patch.resourcePatch
import java.security.MessageDigest
import java.util.Properties
import org.w3c.dom.Element

private const val PREVIEW_ANCHOR = "this.defaultTimeoutAtt=5}ngOnInit(){"
private const val OFFLINE_INIT = "ngOnInit(){this.params=this.navigationService.getParams()||this.navParams.get(\"params\")}"
private const val INDEX = "assets/public/index.html"
private const val SHARED = "assets/public/61543.79fad183692bc090.js"
private const val MACHINE_ANCHOR = "this.livenessGestureStatus=!1}get googlePlayServicesAvailable(){"
private const val NAV_ANCHOR = "this.previousRouteData=\"\"}get previousRoute(){"
private const val SYNC_ANCHOR = "syncAttendanceOffline(w){var H=this;return(0,s.A)(function*(){try{if(H.stopSync||H.isSync)return;"

private val greatDayCompatibility = Compatibility(
    name = "GreatDay 8",
    packageName = "com.greatday.app",
    apkFileType = ApkFileType.APK,
    appIconColor = 0xFF7A00,
    targets = listOf(AppTarget(version = "1.79.1", isExperimental = true)),
)

// All selected features share one validation/injection transaction.
// An unnamed dependency is hidden from the selectable patch list.
val greatDayIntegrationPatch = resourcePatch {
    execute {
        fun resource(name: String): String = checkNotNull(
            object {}.javaClass.getResourceAsStream("/greatday8/$name")
        ) { "Missing bundled resource: $name" }.bufferedReader(Charsets.UTF_8).use { it.readText() }

        val fingerprints = Properties().apply { load(resource("targets.properties").reader()) }
        // Validate EVERYTHING before changing any asset. A version label alone
        // cannot identify this manually relabelled APK.
        for (path in fingerprints.stringPropertyNames()) {
            val file = get(path, true)
            check(file.isFile) { "Unsupported APK: missing $path" }
            val hash = MessageDigest.getInstance("SHA-256").digest(file.readBytes())
                .joinToString("") { "%02x".format(it.toInt() and 0xff) }
            check(hash == fingerprints.getProperty(path)) { "Unsupported APK content: $path. No files changed." }
        }
        val replacements = linkedMapOf<String, String>()
        fun exactlyOnce(text: String, anchor: String): Boolean {
            val first = text.indexOf(anchor)
            return first >= 0 && text.indexOf(anchor, first + anchor.length) < 0
        }
        for (path in fingerprints.stringPropertyNames().filter {
            it.endsWith(".js")
        }) {
            var content = get(path, true).readText()
            fun hook(anchor: String, replacement: String) {
                check(exactlyOnce(content, anchor)) { "Ambiguous hook: $path" }
                content = content.replace(anchor, replacement)
            }
            if (path == SHARED) {
                hook(MACHINE_ANCHOR, "this.livenessGestureStatus=!1;globalThis.DikaOffline?.attachMachine(this);}get googlePlayServicesAvailable(){")
                hook(NAV_ANCHOR, "this.previousRouteData=\"\";globalThis.DikaOffline?.attachNavigation(this);}get previousRoute(){")
                hook("this.resultSyncOffline$=new i.Subject}get isSync(){", "this.resultSyncOffline$=new i.Subject;globalThis.DikaOffline?.attachSync(this);}get isSync(){")
                hook("J.hideMap||null!=X&&X.isAttendanceBarcode&&J.networkService.isOffline||J.networkService.isOffline", "globalThis.DikaOffline?.requiresLocation(J)||J.hideMap||null!=X&&X.isAttendanceBarcode&&J.networkService.isOffline||J.networkService.isOffline")
                // Fails closed: without the runtime nothing queued is sent.
                hook(SYNC_ANCHOR, SYNC_ANCHOR + "if(!globalThis.DikaOffline||globalThis.DikaOffline.syncGate(w,H)===false)return;")
            } else {
                hook(PREVIEW_ANCHOR, "${PREVIEW_ANCHOR}globalThis.DikaOffline?.attachPreview(this);")
            }
            if (path != SHARED && !path.contains("86035.")) {
                hook(OFFLINE_INIT, OFFLINE_INIT.dropLast(1) + ";globalThis.DikaOffline?.attachOffline(this);}")
                val (argument, receiver, record) = if (path.contains("19123."))
                    Triple("f", "v", "b") else Triple("m", "d", "E")
                val method = "recordAttendance($argument){var $receiver=this;"
                hook(method, "recordAttendance($argument){const __dikaTicket=globalThis.DikaOffline?.ticketFor(this);var $receiver=this;")
                val captured = "$record.attOn=\"offline\",$receiver.navigationService.pushSide("
                hook(captured, "$record.attOn=\"offline\",globalThis.DikaOffline?.captured(__dikaTicket,$record),$receiver.navigationService.pushSide(")
            }
            replacements[path] = content
        }
        val html = get(INDEX, true).readText()
        check(exactlyOnce(html, "</head>")) { "Unsupported index document" }
        // The local server sends no charset for scripts; declare it to keep UTF-8 text intact.
        replacements[INDEX] = html.replace("</head>",
            listOf("features", "core", "runtime", "ui").joinToString("") {
                "<script charset=\"utf-8\" src=\"dika/$it.js\"></script>"
            } + "</head>")
        // Read all bundled code before applying the transformation.
        val core = resource("core.js")
        val runtime = resource("runtime.js")
        val ui = resource("ui.js")
        // The APK caps exact-alarm access at API 33; reminders need it on Android 14+ too.
        document("AndroidManifest.xml").use { manifest ->
            val android = "http://schemas.android.com/apk/res/android"
            val permissions = manifest.getElementsByTagName("uses-permission")
            val exact = (0 until permissions.length).map { permissions.item(it) as Element }
                .singleOrNull { it.getAttributeNS(android, "name") == "android.permission.SCHEDULE_EXACT_ALARM" }
                ?: error("Unsupported manifest: exact alarm permission is missing")
            exact.removeAttributeNS(android, "maxSdkVersion")
        }
        get("assets/public/dika/features.js", false).apply {
            parentFile.mkdirs()
            writeText("globalThis.DikaFeatures={scheduler:false,reminders:false,sendGate:false,diagnostics:false};")
        }
        get("assets/public/dika/core.js", false).apply { parentFile.mkdirs(); writeText(core) }
        get("assets/public/dika/runtime.js", false).apply { parentFile.mkdirs(); writeText(runtime) }
        get("assets/public/dika/ui.js", false).apply { parentFile.mkdirs(); writeText(ui) }
        replacements.forEach { (path, content) -> get(path, true).writeText(content) }
    }
}

private fun featurePatch(name: String, description: String, flag: String, selected: Boolean) = resourcePatch(
    name = name,
    description = description,
    default = selected,
) {
    compatibleWith(greatDayCompatibility)
    dependsOn(greatDayIntegrationPatch)
    execute {
        val file = get("assets/public/dika/features.js", true)
        val content = file.readText()
        val anchor = "$flag:false"
        check(content.indexOf(anchor) >= 0 && content.indexOf(anchor) == content.lastIndexOf(anchor)) { "Invalid feature configuration: $flag" }
        file.writeText(content.replace(anchor, "$flag:true"))
    }
}

@Suppress("unused")
val offlineSchedulePatch = featurePatch(
    "Absen terjadwal", "Catat kehadiran sesuai jadwal WITA saat GreatDay dibuka.", "scheduler", true,
)
@Suppress("unused")
val attendanceReminderPatch = featurePatch(
    "Pengingat absen", "Notifikasi sesuai jadwal masuk dan pulang.", "reminders", true,
)
@Suppress("unused")
val confirmOfflineSendPatch = featurePatch(
    "Konfirmasi sebelum kirim", "Tahan absensi offline sampai tombol Kirim ditekan.", "sendGate", true,
)
@Suppress("unused")
val attendanceDiagnosticsPatch = featurePatch(
    "Diagnostik", "Tampilkan rincian pemeriksaan dan ekspor log.", "diagnostics", false,
)
