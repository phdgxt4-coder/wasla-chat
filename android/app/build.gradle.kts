import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Push needs google-services.json, which stays out of git (CI writes it from a repo secret).
// Without it the app still builds and runs; it just cannot receive FCM.
val hasFirebaseConfig = file("google-services.json").exists()
if (hasFirebaseConfig) apply(plugin = "com.google.gms.google-services")

// Signing: android/keystore.properties locally (never committed), or the four env vars in CI.
// The keystore is the same one the WebView app used, so a release build installs over it.
val signingProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun signingValue(key: String, env: String): String? =
    (signingProps.getProperty(key) ?: System.getenv(env))?.takeIf { it.isNotBlank() }

android {
    namespace = "com.mora.wasla"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.mora.wasla"
        minSdk = 26
        targetSdk = 35
        versionCode = 10
        versionName = "0.2"   // stays 0.x until it replaces the WebView shell
        resourceConfigurations += listOf("ar", "en")
        // WebRTC ships big native libraries; keep the two phone ABIs that matter (no x86 emulator builds).
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
    }

    signingConfigs {
        val store = signingValue("storeFile", "WASLA_KEYSTORE")
        if (store != null) {
            create("release") {
                storeFile = file(store)
                storePassword = signingValue("storePassword", "WASLA_STORE_PASSWORD")
                keyAlias = signingValue("keyAlias", "WASLA_KEY_ALIAS") ?: "wasla"
                keyPassword = signingValue("keyPassword", "WASLA_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            // Dev builds install next to the current app, never over it.
            applicationIdSuffix = ".dev"
            versionNameSuffix = "-dev"
        }
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            // No release keystore supplied (keystore.properties locally, or the CI secrets): fall
            // back to the debug key so a test build is still installable. Such a build cannot
            // install over an app signed with a different key.
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        compose = true
    }
    testOptions {
        unitTests.isReturnDefaultValues = true
    }
    packaging {
        resources.excludes += setOf("/META-INF/{AL2.0,LGPL2.1}")
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation(platform("androidx.compose:compose-bom:2024.10.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    // Calls are WebRTC; the server only relays SDP and ICE, exactly like the website's vc.js.
    implementation("io.github.webrtc-sdk:android:125.6422.07")
    implementation(platform("com.google.firebase:firebase-bom:33.5.1"))
    implementation("com.google.firebase:firebase-messaging")

    // JVM tests: the API contract and the wire frames, so logic can be proven without a device.
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
