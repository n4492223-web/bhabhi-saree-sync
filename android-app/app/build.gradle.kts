plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val runNum = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1

android {
    namespace = "com.vastrasync.shop"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.vastrasync.shop"
        minSdk = 24
        targetSdk = 34
        versionCode = runNum
        versionName = "1.0.$runNum"
    }

    flavorDimensions += "edition"
    productFlavors {
        create("staff") {
            dimension = "edition"
        }
        create("father") {
            dimension = "edition"
            applicationIdSuffix = ".father"
        }
    }

    signingConfigs {
        getByName("debug") {
            val ks = file("shop-debug.keystore")
            if (ks.exists()) {
                storeFile = ks
                storePassword = "bhabhisarees2026"
                keyAlias = "bhabhisarees"
                keyPassword = "bhabhisarees2026"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
}
