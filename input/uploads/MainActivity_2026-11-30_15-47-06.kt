
package com.aud.callrecorder

import android.Manifest
import android.app.Activity
import android.os.Bundle
import android.os.Build
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioFormat
import android.media.MediaRecorder
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

class MainActivity : Activity() {

    private lateinit var statusText: TextView
    private lateinit var detailsText: TextView
    private lateinit var checkButton: Button

    private val backgroundColor = Color.rgb(247, 248, 250)
    private val accentColor = Color.rgb(35, 105, 190)
    private val textColor = Color.rgb(35, 40, 48)

    private val permissionRequestCode = 1001

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        createInterface()
        checkDeviceCompatibility()
    }

    private fun createInterface() {

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(28, 36, 28, 28)
            setBackgroundColor(backgroundColor)
        }

        val scrollView = ScrollView(this)

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        val title = TextView(this).apply {
            text = "CallRecorder"
            textSize = 30f
            setTextColor(textColor)
            gravity = Gravity.CENTER
        }

        val subtitle = TextView(this).apply {
            text = "Two-way call recording"
            textSize = 15f
            setTextColor(Color.DKGRAY)
            gravity = Gravity.CENTER
            setPadding(0, 8, 0, 30)
        }

        val statusTitle = TextView(this).apply {
            text = "DEVICE COMPATIBILITY"
            textSize = 13f
            setTextColor(accentColor)
            setPadding(0, 12, 0, 12)
        }

        statusText = TextView(this).apply {
            textSize = 18f
            setTextColor(textColor)
            setPadding(0, 8, 0, 12)
        }

        detailsText = TextView(this).apply {
            textSize = 15f
            setTextColor(Color.DKGRAY)
            setPadding(0, 8, 0, 20)
        }

        checkButton = Button(this).apply {
            text = "CHECK DEVICE AGAIN"
            setOnClickListener {
                checkDeviceCompatibility()
            }
        }

        val information = TextView(this).apply {
            text = """
                ABOUT CALLRECORDER

                Intended recording modes:

                • WhatsApp voice calls
                • WhatsApp video calls
                • Other VoIP applications
                • Regular cellular calls

                Recording requirements:

                • Capture both participants
                • Work without loudspeaker
                • Save recordings locally
                • Provide playback and file management

                IMPORTANT

                Microphone availability does not guarantee
                access to the other participant's audio.

                Android restricts third-party applications
                from capturing private call audio.

                This version performs device diagnostics.
                It does not yet record calls.
            """.trimIndent()

            textSize = 14f
            setTextColor(textColor)
            setPadding(0, 28, 0, 20)
        }

        content.addView(title)
        content.addView(subtitle)
        content.addView(statusTitle)
        content.addView(statusText)
        content.addView(detailsText)
        content.addView(checkButton)
        content.addView(information)

        scrollView.addView(content)

        root.addView(
            scrollView,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.MATCH_PARENT
            )
        )

        setContentView(root)
    }

    private fun checkDeviceCompatibility() {

        statusText.text = "Checking device..."
        detailsText.text = "Please wait."

        checkButton.isEnabled = false

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            checkSelfPermission(Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(
                arrayOf(Manifest.permission.RECORD_AUDIO),
                permissionRequestCode
            )
            return
        }

        runAudioDiagnostics()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(
            requestCode,
            permissions,
            grantResults
        )

        if (requestCode == permissionRequestCode) {

            if (grantResults.isNotEmpty() &&
                grantResults[0] == PackageManager.PERMISSION_GRANTED
            ) {
                runAudioDiagnostics()
            } else {
                statusText.text = "Microphone permission denied"
                detailsText.text = """
                    Microphone permission is required
                    to perform the audio input test.

                    Please allow microphone access in
                    Android Settings and try again.
                """.trimIndent()

                checkButton.isEnabled = true
            }
        }
    }

    private fun runAudioDiagnostics() {

        Thread {

            val microphoneResult = performMicrophoneTest()
            val inputDevices = getAvailableInputDevices()

            val manufacturer = Build.MANUFACTURER
            val model = Build.MODEL
            val androidVersion = Build.VERSION.RELEASE
            val sdkVersion = Build.VERSION.SDK_INT

            val playbackInformation = if (
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            ) {
                """
                Android playback capture: API available.

                A MediaProjection permission grant and
                source-app capture policy are required.
                Private voice-call audio is not guaranteed
                to be accessible.
                """.trimIndent()
            } else {
                """
                Android playback capture: Not available
                through the Android 10+ playback capture API.
                """.trimIndent()
            }

            runOnUiThread {

                statusText.text = if (microphoneResult.first) {
                    "Microphone test passed"
                } else {
                    "Microphone test failed"
                }

                detailsText.text = """
                    DEVICE INFORMATION

                    Manufacturer: $manufacturer
                    Device: $model
                    Android: $androidVersion
                    SDK level: $sdkVersion

                    MICROPHONE TEST

                    ${microphoneResult.second}

                    AVAILABLE AUDIO INPUTS

                    $inputDevices

                    PLAYBACK CAPTURE

                    $playbackInformation

                    TWO-WAY WHATSAPP RECORDING

                    Not verified.

                    LOUDSPEAKER-INDEPENDENT RECORDING

                    Not verified.

                    CONCLUSION

                    This test verifies microphone input only.
                    It cannot establish whether Android permits
                    access to the other participant's call audio.
                """.trimIndent()

                checkButton.isEnabled = true
            }

        }.start()
    }

    private fun performMicrophoneTest(): Pair<Boolean, String> {

        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED
        ) {
            return Pair(false, "Microphone permission is missing.")
        }

        val sampleRate = 16000

        val bufferSize = AudioRecord.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        )

        if (bufferSize <= 0) {
            return Pair(
                false,
                "Android could not provide a valid audio buffer."
            )
        }

        var recorder: AudioRecord? = null

        return try {

            @Suppress("DEPRECATION")
            recorder = AudioRecord(
                MediaRecorder.AudioSource.MIC,
                sampleRate,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                bufferSize * 2
            )

            if (recorder.state != AudioRecord.STATE_INITIALIZED) {
                Pair(false, "AudioRecord could not initialize.")
            } else {

                recorder.startRecording()

                if (recorder.recordingState !=
                    AudioRecord.RECORDSTATE_RECORDING
                ) {
                    Pair(false, "Microphone recording could not start.")
                } else {

                    val samples = ShortArray(1024)

                    val readResult = recorder.read(
                        samples,
                        0,
                        samples.size
                    )

                    if (readResult > 0) {
                        Pair(
                            true,
                            "PASS: Microphone initialized and returned $readResult audio samples."
                        )
                    } else {
                        Pair(
                            false,
                            "Microphone started, but audio read failed. Result: $readResult"
                        )
                    }
                }
            }

        } catch (e: SecurityException) {
            Pair(false, "Permission/security error: ${e.message}")
        } catch (e: Exception) {
            Pair(false, "Audio error: ${e.message}")
        } finally {
            try {
                recorder?.stop()
            } catch (_: Exception) {
            }

            recorder?.release()
        }
    }

    private fun getAvailableInputDevices(): String {

        val audioManager =
            getSystemService(Context.AUDIO_SERVICE) as AudioManager

        val devices = audioManager.getDevices(
            AudioManager.GET_DEVICES_INPUTS
        )

        if (devices.isEmpty()) {
            return "No audio input devices reported."
        }

        return devices.mapIndexed { index, device ->

            val typeName = when (device.type) {
                AudioDeviceInfo.TYPE_BUILTIN_MIC -> "Built-in microphone"
                AudioDeviceInfo.TYPE_USB_DEVICE -> "USB device"
                AudioDeviceInfo.TYPE_USB_HEADSET -> "USB headset"
                AudioDeviceInfo.TYPE_WIRED_HEADSET -> "Wired headset"
                AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "Bluetooth headset"
                AudioDeviceInfo.TYPE_BLUETOOTH_A2DP -> "Bluetooth audio"
                AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> "Earpiece"
                else -> "Other audio device (type ${device.type})"
            }

            "${index + 1}. $typeName"
        }.joinToString("\n")
    }
}
