import java.net.URLClassLoader

dependencies {
    testImplementation("app.morphe:morphe-patcher:2.2.0")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2")
}

// Optional read-only-to-device integration check against the exact local original APK.
tasks.register<JavaExec>("verifyTarget") {
    dependsOn("testClasses")
    classpath = sourceSets["test"].runtimeClasspath
    mainClass.set("app.dika.patches.greatday.VerifyTargetKt")
    maxHeapSize = "3g"
    doFirst {
        val apk = providers.gradleProperty("targetApk").orNull ?: error("Supply -PtargetApk=/path/to/original.apk")
        val output = layout.buildDirectory.dir("target-check").get().asFile.canonicalFile
        check(output.toPath().startsWith(rootProject.projectDir.canonicalFile.toPath()))
        args(file(apk).canonicalPath, output.path)
    }
}

group = "app.dika"

patches {
    about {
        name = "Dika GreatDay 8 patches"
        description = "Absen otomatis, pengingat, dan pengaturan GreatDay"
        source = "https://github.com/andikapramudya-project/dika-morphe-patches"
        author = "andikapramudyadika"
        contact = "https://github.com/andikapramudya-project/dika-morphe-patches/issues"
        website = "https://github.com/andikapramudya-project/dika-morphe-patches"
        license = "GPLv3"
    }
}

// Verify the compiled patch declarations, including the hidden shared dependency.
tasks.register("verifyPatchChoices") {
    dependsOn("classes")
    doLast {
        val paths = configurations.getByName("runtimeClasspath").files +
            layout.buildDirectory.dir("classes/kotlin/main").get().asFile +
            layout.buildDirectory.dir("resources/main").get().asFile
        URLClassLoader(paths.map { it.toURI().toURL() }.toTypedArray(), javaClass.classLoader).use { loader ->
            val declarations = loader.loadClass("app.dika.patches.greatday.OfflineSchedulePatchKt")
            val getters = listOf("getOfflineSchedulePatch", "getAttendanceReminderPatch", "getConfirmOfflineSendPatch", "getAttendanceDiagnosticsPatch")
            val expected = listOf("Absen terjadwal", "Pengingat absen", "Konfirmasi sebelum kirim", "Diagnostik")
            val shared = declarations.getMethod("getGreatDayIntegrationPatch").invoke(null)
            check(shared.javaClass.getMethod("getName").invoke(shared) == null)
            check((shared.javaClass.getMethod("getDependencies").invoke(shared) as Set<*>).isEmpty()) { "The integration patch must not pull in extra code" }
            getters.forEachIndexed { index, getter ->
                val patch = declarations.getMethod(getter).invoke(null)
                check(patch.javaClass.getMethod("getName").invoke(patch) == expected[index])
                check(patch.javaClass.getMethod("getDefault").invoke(patch) == (index < 3))
                val dependencies = patch.javaClass.getMethod("getDependencies").invoke(patch) as Set<*>
                check(dependencies == setOf(shared))
                logger.lifecycle("PASS patch choice: {} (default={})", expected[index], index < 3)
            }
        }
    }
}
