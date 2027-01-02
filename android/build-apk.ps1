$ErrorActionPreference = 'Stop'

$androidProject = $PSScriptRoot
$repoRoot = Split-Path -Parent $androidProject
$bundledGradle = 'E:\android-build-tools\gradle\gradle-8.9\bin\gradle.bat'
$gradleCommand = Get-Command gradle -ErrorAction SilentlyContinue
$gradle = if (Test-Path -LiteralPath $bundledGradle) { $bundledGradle } elseif ($gradleCommand) { $gradleCommand.Source } else { $null }
if (-not $gradle) {
    throw 'Gradle 8.9 was not found. Install Gradle 8.9 or add it to PATH.'
}

if (-not $env:JAVA_HOME -or -not (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
    $env:JAVA_HOME = 'E:\android-build-tools\jdk\jdk-17.0.20.1+1'
}
if (-not $env:ANDROID_HOME -or -not (Test-Path -LiteralPath (Join-Path $env:ANDROID_HOME 'platforms\android-35'))) {
    $env:ANDROID_HOME = 'E:\android-build-tools\sdk'
}
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME

if (-not (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
    throw "Java 17 was not found under JAVA_HOME=$env:JAVA_HOME"
}
if (-not (Test-Path -LiteralPath (Join-Path $env:ANDROID_HOME 'platforms\android-35'))) {
    throw "Android SDK platform 35 was not found under ANDROID_HOME=$env:ANDROID_HOME"
}

Push-Location $androidProject
try {
    & $gradle --no-daemon assembleDebug
    if ($LASTEXITCODE -ne 0) {
        throw "Gradle failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

$builtApk = Join-Path $androidProject 'app\build\outputs\apk\debug\app-debug.apk'
$dist = Join-Path $repoRoot 'dist'
$releaseApk = Join-Path $dist 'maopi-house-debug.apk'
New-Item -ItemType Directory -Path $dist -Force | Out-Null
Copy-Item -LiteralPath $builtApk -Destination $releaseApk -Force
Write-Output "APK: $releaseApk"
