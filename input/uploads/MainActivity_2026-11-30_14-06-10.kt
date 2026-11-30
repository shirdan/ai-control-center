package com.aud.voicerecorder

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.documentfile.provider.DocumentFile
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean
import android.media.MediaPlayer
import kotlin.math.sqrt

import com.github.axet.lamejni.Lame

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { VoiceRecorderApp() }
    }
}

private val AppBackground = Color(0xFF101318)
private val PanelColor = Color(0xFF1B2028)
private val AccentColor = Color(0xFF52D6A7)
private val MutedColor = Color(0xFF929AA8)
private val TextColor = Color(0xFFE9EDF2)
private val DangerColor = Color(0xFFFF647C)

private enum class RecordingState { Idle, Recording, Paused, Stopped, Playing }

private data class SavedRecording(
    val uri: Uri,
    val name: String,
    val size: Long,
    val date: Long
)

private data class AudioInputChoice(val id: Int?, val label: String)

@Composable
private fun VoiceRecorderApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val preferences = remember { context.getSharedPreferences("voice_recorder_settings", Context.MODE_PRIVATE) }

    var state by remember { mutableStateOf(RecordingState.Idle) }
    var elapsedSeconds by remember { mutableLongStateOf(0L) }
    var waveform by remember { mutableStateOf(List(64) { 0.04f }) }
    var currentFile by remember { mutableStateOf<File?>(null) }
    var recordings by remember { mutableStateOf<List<SavedRecording>>(emptyList()) }
    var playingName by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("Ready") }
    var folderUriText by remember { mutableStateOf(preferences.getString("folder_uri", null)) }
    var selectedInputId by remember { mutableStateOf(preferences.getString("input_id", "auto") ?: "auto") }
    var selectedSampleRate by remember { mutableIntStateOf(preferences.getInt("sample_rate", 44100)) }
    var inputChoices by remember { mutableStateOf(listOf(AudioInputChoice(null, "Automatic (Android chooses)"))) }
    var showSettings by remember { mutableStateOf(false) }
    var renameTarget by remember { mutableStateOf<SavedRecording?>(null) }
    var renameText by remember { mutableStateOf("") }

    val recorder = remember { RecorderEngine() }
    val player = remember { AudioFilePlayer() }

    fun refreshInputs() {
        val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val detected = audioManager.getDevices(AudioManager.GET_DEVICES_INPUTS).mapNotNull { device ->
            val label = when (device.type) {
                AudioDeviceInfo.TYPE_BUILTIN_MIC -> "Phone microphone"
                AudioDeviceInfo.TYPE_WIRED_HEADSET -> "Wired headset microphone"
                AudioDeviceInfo.TYPE_USB_HEADSET -> "USB headset microphone"
                AudioDeviceInfo.TYPE_USB_DEVICE -> "USB audio input"
                AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "Bluetooth headset microphone"
                else -> "${device.productName} (input)"
            }
            AudioInputChoice(device.id, "$label · ID ${device.id}")
        }
        inputChoices = listOf(AudioInputChoice(null, "Automatic (Android chooses)")) + detected
        if (selectedInputId != "auto" && detected.none { it.id.toString() == selectedInputId }) {
            selectedInputId = "auto"
            preferences.edit().putString("input_id", "auto").apply()
            message = "Previously selected microphone is not connected; using Automatic."
        }
    }

    fun refreshRecordings() {
        scope.launch {
            recordings = withContext(Dispatchers.IO) { loadSavedRecordings(context, folderUriText?.let(Uri::parse)) }
        }
    }

    LaunchedEffect(Unit) {
        refreshInputs()
        refreshRecordings()
    }

    val folderPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
        if (uri != null) {
            val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            try {
                context.contentResolver.takePersistableUriPermission(uri, flags)
                folderUriText = uri.toString()
                preferences.edit().putString("folder_uri", folderUriText).apply()
                message = "Recording folder updated"
                refreshRecordings()
            } catch (e: Exception) {
                message = "Could not access selected folder: ${e.message}"
            }
        }
    }

    val microphonePermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) startRecordingNow(
            context, recorder, selectedInputId, inputChoices, selectedSampleRate,
            onStarted = { state = RecordingState.Recording; message = "Recording" },
            onWaveform = { level -> waveform = (waveform + level).takeLast(64) },
            onTime = { elapsedSeconds = it },
            onError = { message = it }
        ) else message = "Microphone permission is required to record."
    }

    fun startRecording() {
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            startRecordingNow(
                context, recorder, selectedInputId, inputChoices, selectedSampleRate,
                onStarted = { state = RecordingState.Recording; message = "Recording" },
                onWaveform = { level -> waveform = (waveform + level).takeLast(64) },
                onTime = { elapsedSeconds = it },
                onError = { message = it }
            )
        } else microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
    }

    fun stopRecording() {
        scope.launch {
            val file = withContext(Dispatchers.IO) { recorder.stop() }
            currentFile = file
            state = RecordingState.Stopped
            message = if (file != null) "Recording ready to save" else "Recording stopped; no audio captured"
        }
    }

    fun saveRecording() {
        val file = currentFile ?: return
        scope.launch {
            val saved = withContext(Dispatchers.IO) { saveMp3(context, file, folderUriText?.let(Uri::parse)) }
            if (saved) {
                file.delete()
                message = if (folderUriText == null) "Saved to Music/VoiceRecorder" else "Saved to selected folder"
                currentFile = null
                refreshRecordings()
            } else message = "Could not save recording. Check the selected folder permissions."
        }
    }

    fun playFile(file: File, name: String) {
        player.stop()
        state = RecordingState.Playing
        playingName = name
        player.play(file, onFinished = {
            state = if (currentFile != null) RecordingState.Stopped else RecordingState.Idle
            playingName = ""
        }, onError = {
            state = RecordingState.Idle
            playingName = ""
            message = "Playback failed"
        })
    }

    fun stopPlayback() {
        player.stop()
        state = if (currentFile != null) RecordingState.Stopped else RecordingState.Idle
        playingName = ""
    }

    MaterialTheme {
        Surface(modifier = Modifier.fillMaxSize(), color = AppBackground) {
            Column(
                modifier = Modifier.fillMaxSize().padding(horizontal = 18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 20.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Default.GraphicEq, contentDescription = null, tint = AccentColor, modifier = Modifier.size(34.dp))
                    Spacer(Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text("VOICE RECORDER", color = TextColor, fontWeight = FontWeight.Bold, fontSize = 19.sp)
                        Text("Simple · Private · Offline", color = MutedColor, fontSize = 12.sp)
                    }
                    IconButton(onClick = { refreshInputs(); showSettings = true }) {
                        Icon(Icons.Default.Settings, contentDescription = "Settings", tint = AccentColor)
                    }
                }

                Card(modifier = Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = PanelColor), shape = RoundedCornerShape(22.dp)) {
                    Column(modifier = Modifier.fillMaxWidth().padding(18.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            when (state) {
                                RecordingState.Recording -> "RECORDING"
                                RecordingState.Paused -> "PAUSED"
                                RecordingState.Playing -> "PLAYING${if (playingName.isNotBlank()) " · $playingName" else ""}"
                                RecordingState.Stopped -> "RECORDING READY"
                                RecordingState.Idle -> "READY"
                            },
                            color = when (state) { RecordingState.Recording -> DangerColor; RecordingState.Paused -> Color(0xFFFFC66D); RecordingState.Playing -> AccentColor; else -> MutedColor },
                            fontWeight = FontWeight.SemiBold, letterSpacing = 1.5.sp, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(formatTime(elapsedSeconds), color = TextColor, fontSize = 42.sp, fontWeight = FontWeight.Light)
                        WaveformView(waveform, Modifier.fillMaxWidth().height(105.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                            ControlButton(DangerColor, state == RecordingState.Idle || state == RecordingState.Stopped, 62.dp, {
                                elapsedSeconds = 0; waveform = List(64) { 0.04f }; currentFile = null; startRecording()
                            }) { Box(Modifier.size(22.dp).clip(CircleShape).background(Color.White)) }
                            ControlButton(Color(0xFFFFC66D), state == RecordingState.Recording || state == RecordingState.Paused, 54.dp, {
                                if (state == RecordingState.Recording) { recorder.pause(); state = RecordingState.Paused; message = "Paused" }
                                else if (state == RecordingState.Paused) { recorder.resume(); state = RecordingState.Recording; message = "Recording" }
                            }) { Icon(if (state == RecordingState.Recording) Icons.Default.Pause else Icons.Default.PlayArrow, contentDescription = "Pause or resume", tint = Color.White) }
                            ControlButton(Color(0xFF687386), state == RecordingState.Recording || state == RecordingState.Paused, 54.dp, { stopRecording() }) {
                                Icon(Icons.Default.Stop, contentDescription = "Stop", tint = Color.White)
                            }
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            OutlinedButton(
                                onClick = { currentFile?.let { playFile(it, "Current recording") } },
                                enabled = currentFile != null && state != RecordingState.Recording && state != RecordingState.Paused,
                                modifier = Modifier.weight(1f)
                            ) { Icon(Icons.Default.PlayArrow, null); Spacer(Modifier.width(4.dp)); Text("Play") }
                            Button(
                                onClick = { saveRecording() }, enabled = currentFile != null,
                                modifier = Modifier.weight(1f),
                                colors = ButtonDefaults.buttonColors(containerColor = AccentColor, contentColor = AppBackground)
                            ) { Icon(Icons.Default.Save, null); Spacer(Modifier.width(4.dp)); Text("Save MP3") }
                        }
                        if (state == RecordingState.Playing) TextButton(onClick = { stopPlayback() }) { Text("Stop playback", color = DangerColor) }
                        Text(message, color = MutedColor, fontSize = 11.sp)
                    }
                }

                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("MY RECORDINGS", color = TextColor, fontWeight = FontWeight.Bold, fontSize = 14.sp, letterSpacing = 1.sp)
                        Text("${recordings.size} saved recording(s)", color = MutedColor, fontSize = 12.sp)
                    }
                    IconButton(onClick = { refreshRecordings() }) { Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = AccentColor) }
                }

                if (recordings.isEmpty()) {
                    Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(Icons.Default.Mic, contentDescription = null, tint = MutedColor, modifier = Modifier.size(40.dp))
                            Text("No saved recordings yet", color = MutedColor)
                            Text("Use Settings to choose a recording folder", color = MutedColor, fontSize = 11.sp)
                        }
                    }
                } else {
                    LazyColumn(modifier = Modifier.fillMaxWidth().weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(recordings, key = { it.uri.toString() }) { item ->
                            RecordingRow(
                                recording = item,
                                onPlay = {
                                    scope.launch {
                                        val temp = withContext(Dispatchers.IO) { copyUriToTemp(context, item.uri) }
                                        if (temp != null) playFile(temp, item.name) else message = "Unable to open recording"
                                    }
                                },
                                onRename = { renameTarget = item; renameText = item.name.substringBeforeLast('.', item.name) },
                                onShare = { shareRecording(context, item.uri, item.name) },
                                onDelete = {
                                    scope.launch {
                                        val deleted = withContext(Dispatchers.IO) { deleteRecording(context, item, folderUriText?.let(Uri::parse)) }
                                        message = if (deleted) "Recording deleted" else "Could not delete recording"
                                        refreshRecordings()
                                    }
                                }
                            )
                        }
                    }
                }
                Text("MP3 · 128 kbps · Saved locally on this device", modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp), color = MutedColor, fontSize = 10.sp)
            }
        }
    }

    if (showSettings) {
        AlertDialog(
            onDismissRequest = { showSettings = false },
            title = { Text("Settings") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("RECORDING LOCATION", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    Text(folderUriText?.let { folderDisplayName(Uri.parse(it)) } ?: "Default: Music/VoiceRecorder", color = MutedColor, fontSize = 12.sp)
                    OutlinedButton(onClick = { folderPicker.launch(null) }, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Default.FolderOpen, null); Spacer(Modifier.width(8.dp)); Text("Choose recording folder")
                    }
                    if (folderUriText != null) TextButton(onClick = {
                        folderUriText?.let { runCatching { context.contentResolver.releasePersistableUriPermission(Uri.parse(it), Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) } }
                        folderUriText = null
                        preferences.edit().remove("folder_uri").apply()
                        refreshRecordings()
                        message = "Using default Music/VoiceRecorder folder"
                    }) { Text("Use default folder") }
                    Text("AUDIO INPUT", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    var menuExpanded by remember { mutableStateOf(false) }
                    val selectedLabel = inputChoices.firstOrNull { (it.id?.toString() ?: "auto") == selectedInputId }?.label ?: "Automatic (Android chooses)"
                    Box {
                        OutlinedButton(onClick = { refreshInputs(); menuExpanded = true }, modifier = Modifier.fillMaxWidth()) { Text(selectedLabel, maxLines = 2, overflow = TextOverflow.Ellipsis) }
                        DropdownMenu(expanded = menuExpanded, onDismissRequest = { menuExpanded = false }) {
                            inputChoices.forEach { choice ->
                                DropdownMenuItem(text = { Text(choice.label) }, onClick = {
                                    selectedInputId = choice.id?.toString() ?: "auto"
                                    preferences.edit().putString("input_id", selectedInputId).apply()
                                    menuExpanded = false
                                    message = "Audio input preference saved"
                                })
                            }
                        }
                    }
                    Text("Only inputs detected by Android are listed. Connect your headset before opening this menu. The selected device is requested when the next recording starts.", color = MutedColor, fontSize = 11.sp)
                    Text("RECORDING QUALITY", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    var rateMenuExpanded by remember { mutableStateOf(false) }
                    Box {
                        OutlinedButton(onClick = { rateMenuExpanded = true }, modifier = Modifier.fillMaxWidth()) {
                            Text(if (selectedSampleRate == 48000) "48 kHz · Higher sample rate" else "44.1 kHz · Standard")
                        }
                        DropdownMenu(expanded = rateMenuExpanded, onDismissRequest = { rateMenuExpanded = false }) {
                            DropdownMenuItem(text = { Text("44.1 kHz · Standard") }, onClick = {
                                selectedSampleRate = 44100
                                preferences.edit().putInt("sample_rate", 44100).apply()
                                rateMenuExpanded = false
                            })
                            DropdownMenuItem(text = { Text("48 kHz · Higher sample rate") }, onClick = {
                                selectedSampleRate = 48000
                                preferences.edit().putInt("sample_rate", 48000).apply()
                                rateMenuExpanded = false
                            })
                        }
                    }
                    OutlinedButton(onClick = { refreshInputs() }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Default.Refresh, null); Spacer(Modifier.width(6.dp)); Text("Refresh connected devices") }
                }
            },
            confirmButton = { TextButton(onClick = { showSettings = false; refreshRecordings() }) { Text("Done") } }
        )
    }

    renameTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { renameTarget = null },
            title = { Text("Rename recording") },
            text = { OutlinedTextField(value = renameText, onValueChange = { renameText = it }, singleLine = true, label = { Text("Filename") }) },
            confirmButton = {
                TextButton(onClick = {
                    val newName = renameText.trim().removeSuffix(".wav").removeSuffix(".WAV") + ".wav"
                    if (newName.length > 4) {
                        scope.launch {
                            val ok = withContext(Dispatchers.IO) { renameRecording(context, target, newName, folderUriText?.let(Uri::parse)) }
                            message = if (ok) "Recording renamed" else "Could not rename recording"
                            renameTarget = null
                            refreshRecordings()
                        }
                    }
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { renameTarget = null }) { Text("Cancel") } }
        )
    }
}

private fun startRecordingNow(
    context: Context,
    recorder: RecorderEngine,
    selectedInputId: String,
    choices: List<AudioInputChoice>,
    sampleRate: Int,
    onStarted: () -> Unit,
    onWaveform: (Float) -> Unit,
    onTime: (Long) -> Unit,
    onError: (String) -> Unit
) {
    try {
        val device = if (selectedInputId == "auto") null else choices.firstOrNull { it.id?.toString() == selectedInputId }?.id?.let { id ->
            val manager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            manager.getDevices(AudioManager.GET_DEVICES_INPUTS).firstOrNull { it.id == id }
        }
        recorder.start(context, device, sampleRate, onWaveform, onTime)
        onStarted()
    } catch (e: Exception) {
        onError("Unable to start microphone: ${e.message}")
    }
}

private class RecorderEngine {
    private var audioRecord: AudioRecord? = null
    private var recordingThread: Thread? = null
    private var rawFile: File? = null
    private var rawOutput: FileOutputStream? = null
    private val active = AtomicBoolean(false)
    private val paused = AtomicBoolean(false)
    private var totalSamples = 0L
    private var recordingSampleRate = 44100

    @SuppressLint("MissingPermission")
    fun start(context: Context, preferredDevice: AudioDeviceInfo?, sampleRate: Int, onWaveform: (Float) -> Unit, onTime: (Long) -> Unit) {
        if (active.get()) return
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            throw SecurityException("Microphone permission has not been granted")
        }
        recordingSampleRate = sampleRate
        val channelConfig = AudioFormat.CHANNEL_IN_MONO
        val encoding = AudioFormat.ENCODING_PCM_16BIT
        val minBuffer = AudioRecord.getMinBufferSize(sampleRate, channelConfig, encoding)
        if (minBuffer <= 0) throw IllegalStateException("Invalid microphone buffer size")
        val bufferSize = maxOf(minBuffer, sampleRate)
        val format = AudioFormat.Builder().setSampleRate(sampleRate).setChannelMask(channelConfig).setEncoding(encoding).build()
        val recorder = AudioRecord.Builder()
            .setAudioSource(MediaRecorder.AudioSource.MIC)
            .setAudioFormat(format)
            .setBufferSizeInBytes(bufferSize)
            .build()
        if (recorder.state != AudioRecord.STATE_INITIALIZED) {
            recorder.release()
            throw IllegalStateException("Microphone initialization failed")
        }
        if (preferredDevice != null && !recorder.setPreferredDevice(preferredDevice)) {
            recorder.release()
            throw IllegalStateException("Android could not select the requested microphone. Try Automatic or reconnect the headset.")
        }
        val file = File(context.cacheDir, "recording_${System.currentTimeMillis()}.pcm")
        try {
            rawOutput = FileOutputStream(file)
            rawFile = file
            audioRecord = recorder
            totalSamples = 0
            paused.set(false)
            active.set(true)
            recorder.startRecording()
        } catch (e: Exception) {
            active.set(false)
            runCatching { recorder.release() }
            runCatching { rawOutput?.close() }
            rawOutput = null
            throw e
        }
        recordingThread = Thread {
            val buffer = ShortArray(bufferSize / 2)
            var lastUpdate = System.currentTimeMillis()
            while (active.get()) {
                val read = try { recorder.read(buffer, 0, buffer.size, AudioRecord.READ_BLOCKING) } catch (_: Exception) { break }
                if (read <= 0) continue
                if (!paused.get()) {
                    val bytes = ByteBuffer.allocate(read * 2).order(ByteOrder.LITTLE_ENDIAN)
                    var sum = 0.0
                    for (i in 0 until read) {
                        val sample = buffer[i]
                        bytes.putShort(sample)
                        sum += sample.toDouble() * sample.toDouble()
                    }
                    try { rawOutput?.write(bytes.array()) } catch (_: Exception) { break }
                    totalSamples += read
                    val level = (sqrt(sum / read) / 10000.0).coerceIn(0.02, 1.0).toFloat()
                    val now = System.currentTimeMillis()
                    if (now - lastUpdate >= 100) {
                        val seconds = totalSamples / sampleRate
                        Handler(Looper.getMainLooper()).post { onWaveform(level); onTime(seconds) }
                        lastUpdate = now
                    }
                }
            }
        }.apply { name = "VoiceRecorderThread"; start() }
    }

    fun pause() { paused.set(true) }
    fun resume() { paused.set(false) }

	fun stop(): File? {
		active.set(false)
		runCatching { audioRecord?.stop() }
		runCatching { recordingThread?.join(1500) }
		runCatching { rawOutput?.flush(); rawOutput?.close() }
		runCatching { audioRecord?.release() }

		audioRecord = null
		recordingThread = null
		rawOutput = null

		val raw = rawFile ?: return null

		if (!raw.exists() || raw.length() == 0L) {
			raw.delete()
			rawFile = null
			return null
		}

		val mp3 = File(raw.parentFile, raw.nameWithoutExtension + ".mp3")

		return try {
			encodePcmToMp3(raw, mp3, recordingSampleRate)
			raw.delete()
			rawFile = null
			mp3
		} catch (e: Exception) {
			mp3.delete()
			raw.delete()
			rawFile = null
			null
		}
	}
}

private fun encodePcmToMp3(
    pcmFile: File,
    mp3File: File,
    sampleRate: Int
) {
    val encoder = Lame()

    // Mono input, 128 kbps, quality setting 5
    encoder.open(1, sampleRate, 128, 5)

    FileInputStream(pcmFile).use { input ->
        FileOutputStream(mp3File).use { output ->

            val byteBuffer = ByteArray(8192)
            val sampleBuffer = ShortArray(4096)

            while (true) {
                val bytesRead = input.read(byteBuffer)
                if (bytesRead <= 0) break

                // PCM 16-bit data must contain whole samples.
                val usableBytes = bytesRead - (bytesRead % 2)
                val samplesRead = usableBytes / 2

                for (i in 0 until samplesRead) {
                    val low = byteBuffer[i * 2].toInt() and 0xFF
                    val high = byteBuffer[i * 2 + 1].toInt()
                    sampleBuffer[i] = ((high shl 8) or low).toShort()
                }

                if (samplesRead > 0) {
                    val encoded = encoder.encode(
                        sampleBuffer,
                        0,
                        samplesRead
                    )

                    if (encoded != null && encoded.isNotEmpty()) {
                        output.write(encoded)
                    }
                }
            }

            // Flush the encoder's remaining MP3 data.
            val finalBytes = encoder.close()

            if (finalBytes != null && finalBytes.isNotEmpty()) {
                output.write(finalBytes)
            }
        }
    }
}


private fun writeWavFile(rawFile: File, wavFile: File, sampleRate: Int) {
    val dataSize = rawFile.length()
    val channels = 1
    val bitsPerSample = 16
    val byteRate = sampleRate * channels * bitsPerSample / 8
    FileOutputStream(wavFile).use { output ->
        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        header.put("RIFF".toByteArray(Charsets.US_ASCII)); header.putInt((36 + dataSize).toInt())
        header.put("WAVE".toByteArray(Charsets.US_ASCII)); header.put("fmt ".toByteArray(Charsets.US_ASCII))
        header.putInt(16); header.putShort(1.toShort()); header.putShort(channels.toShort())
        header.putInt(sampleRate); header.putInt(byteRate); header.putShort((channels * bitsPerSample / 8).toShort())
        header.putShort(bitsPerSample.toShort()); header.put("data".toByteArray(Charsets.US_ASCII)); header.putInt(dataSize.toInt())
        output.write(header.array())
        FileInputStream(rawFile).use { it.copyTo(output) }
    }
}

private class WavPlayer {
    private var audioTrack: AudioTrack? = null
    private var playbackThread: Thread? = null
    private val playing = AtomicBoolean(false)

    fun play(file: File, onFinished: () -> Unit, onError: () -> Unit) {
        stop()
        playbackThread = Thread {
            try {
                val bytes = file.readBytes()
                if (bytes.size <= 44) { Handler(Looper.getMainLooper()).post { onError() }; return@Thread }
                val fileSampleRate = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).getInt(24).coerceAtLeast(8000)
                val pcm = bytes.copyOfRange(44, bytes.size)
                val shorts = ShortArray(pcm.size / 2)
                val buffer = ByteBuffer.wrap(pcm).order(ByteOrder.LITTLE_ENDIAN)
                for (i in shorts.indices) shorts[i] = buffer.short
                val minSize = AudioTrack.getMinBufferSize(fileSampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
                val track = AudioTrack.Builder()
                    .setAudioAttributes(android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_MEDIA).setContentType(android.media.AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    .setAudioFormat(AudioFormat.Builder().setSampleRate(fileSampleRate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                    .setBufferSizeInBytes(maxOf(minSize, 8192)).setTransferMode(AudioTrack.MODE_STREAM).build()
                audioTrack = track; playing.set(true); track.play()
                var offset = 0
                while (playing.get() && offset < shorts.size) {
                    val count = minOf(4096, shorts.size - offset)
                    val written = track.write(shorts, offset, count, AudioTrack.WRITE_BLOCKING)
                    if (written <= 0) break
                    offset += written
                }
                if (playing.get()) Handler(Looper.getMainLooper()).post { onFinished() }
                runCatching { track.stop() }; track.release(); audioTrack = null
            } catch (_: Exception) { Handler(Looper.getMainLooper()).post { onError() } }
            finally { playing.set(false) }
        }.apply { name = "WavPlaybackThread"; start() }
    }

    fun stop() {
        playing.set(false)
        runCatching { audioTrack?.pause(); audioTrack?.flush(); audioTrack?.stop(); audioTrack?.release() }
        audioTrack = null; playbackThread = null
    }
}

private fun saveMp3(
    context: Context,
    source: File,
    treeUri: Uri?
): Boolean {
    if (!source.exists()) return false

    val filename = "Recording_${SimpleDateFormat(
        "yyyyMMdd_HHmmss",
        Locale.getDefault()
    ).format(Date())}.mp3"

    return try {
        if (treeUri != null) {
            val directory = DocumentFile.fromTreeUri(context, treeUri)
                ?: return false

            val destination = directory.createFile("audio/mpeg", filename)
                ?: return false

            context.contentResolver.openOutputStream(destination.uri)?.use { output ->
                FileInputStream(source).use { input ->
                    input.copyTo(output)
                }
            } ?: return false
        } else {
            val values = ContentValues().apply {
                put(MediaStore.Audio.Media.DISPLAY_NAME, filename)
                put(MediaStore.Audio.Media.MIME_TYPE, "audio/mpeg")
                put(
                    MediaStore.Audio.Media.RELATIVE_PATH,
                    Environment.DIRECTORY_MUSIC + "/VoiceRecorder"
                )
                put(MediaStore.Audio.Media.IS_PENDING, 1)
            }

            val uri = context.contentResolver.insert(
                MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                values
            ) ?: return false

            try {
                context.contentResolver.openOutputStream(uri)?.use { output ->
                    FileInputStream(source).use { input ->
                        input.copyTo(output)
                    }
                } ?: throw IllegalStateException("Cannot open destination")

                context.contentResolver.update(
                    uri,
                    ContentValues().apply {
                        put(MediaStore.Audio.Media.IS_PENDING, 0)
                    },
                    null,
                    null
                )
            } catch (e: Exception) {
                context.contentResolver.delete(uri, null, null)
                throw e
            }
        }

        true
    } catch (_: Exception) {
        false
    }
}

private fun loadSavedRecordings(context: Context, treeUri: Uri?): List<SavedRecording> {
    if (treeUri != null) {
        val directory = DocumentFile.fromTreeUri(context, treeUri) ?: return emptyList()
        return directory.listFiles().filter {
    it.isFile &&
        (it.name?.endsWith(".wav", true) == true ||
         it.name?.endsWith(".mp3", true) == true)}
            .map { SavedRecording(it.uri, it.name ?: "Recording.wav", it.length(), it.lastModified()) }
            .sortedByDescending { it.date }
    }
    val collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
    val projection = arrayOf(MediaStore.Audio.Media._ID, MediaStore.Audio.Media.DISPLAY_NAME, MediaStore.Audio.Media.SIZE, MediaStore.Audio.Media.DATE_ADDED)
    val result = mutableListOf<SavedRecording>()
    context.contentResolver.query(
    collection,
    projection,
    "${MediaStore.Audio.Media.RELATIVE_PATH} = ? AND (${MediaStore.Audio.Media.DISPLAY_NAME} LIKE ? OR ${MediaStore.Audio.Media.DISPLAY_NAME} LIKE ?)",
    arrayOf("Music/VoiceRecorder/", "%.wav", "%.mp3"),
    "${MediaStore.Audio.Media.DATE_ADDED} DESC")?.use { cursor ->
        val idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
        val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME)
        val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.SIZE)
        val dateCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DATE_ADDED)
        while (cursor.moveToNext()) {
            val uri = android.content.ContentUris.withAppendedId(collection, cursor.getLong(idCol))
            result.add(SavedRecording(uri, cursor.getString(nameCol), cursor.getLong(sizeCol), cursor.getLong(dateCol) * 1000))
        }
    }
    return result
}

private fun copyUriToTemp(context: Context, uri: Uri): File? {
    return try {
        val file = File(context.cacheDir, "playback_${System.currentTimeMillis()}.wav")
        val input = context.contentResolver.openInputStream(uri) ?: return null
        input.use { source -> FileOutputStream(file).use { destination -> source.copyTo(destination) } }
        file
    } catch (_: Exception) { null }
}

private fun renameRecording(context: Context, item: SavedRecording, newName: String, treeUri: Uri?): Boolean = try {
    if (treeUri != null) DocumentFile.fromSingleUri(context, item.uri)?.renameTo(newName) == true
    else context.contentResolver.update(item.uri, ContentValues().apply { put(MediaStore.Audio.Media.DISPLAY_NAME, newName) }, null, null) > 0
} catch (_: Exception) { false }

private fun deleteRecording(context: Context, item: SavedRecording, treeUri: Uri?): Boolean = try {
    if (treeUri != null) DocumentFile.fromSingleUri(context, item.uri)?.delete() == true
    else context.contentResolver.delete(item.uri, null, null) > 0
} catch (_: Exception) { false }

private fun shareRecording(context: Context, uri: Uri, name: String) {
    try {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "audio/wav"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, name)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Share recording"))
    } catch (_: Exception) { }
}

private fun folderDisplayName(uri: Uri): String = uri.lastPathSegment?.substringAfterLast(':') ?: "Selected folder"

private fun formatTime(seconds: Long): String {
    val hours = seconds / 3600
    val minutes = (seconds % 3600) / 60
    val secs = seconds % 60
    return if (hours > 0) String.format(Locale.getDefault(), "%02d:%02d:%02d", hours, minutes, secs)
    else String.format(Locale.getDefault(), "%02d:%02d", minutes, secs)
}

@Composable
private fun WaveformView(values: List<Float>, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val centerY = size.height / 2
        val barWidth = size.width / (values.size * 1.8f)
        val gap = barWidth * 0.8f
        values.forEachIndexed { index, value ->
            val height = maxOf(4.dp.toPx(), value * size.height * 0.85f)
            val x = index * (barWidth + gap)
            drawLine(AccentColor, androidx.compose.ui.geometry.Offset(x + barWidth / 2, centerY - height / 2), androidx.compose.ui.geometry.Offset(x + barWidth / 2, centerY + height / 2), barWidth, StrokeCap.Round)
        }
    }
}

@Composable
private fun ControlButton(color: Color, enabled: Boolean, size: androidx.compose.ui.unit.Dp, onClick: () -> Unit, content: @Composable () -> Unit) {
    Box(Modifier.size(size).clip(CircleShape).background(if (enabled) color else color.copy(alpha = 0.3f)).clickable(enabled = enabled, onClick = onClick), contentAlignment = Alignment.Center) { content() }
}

@Composable
private fun RecordingRow(recording: SavedRecording, onPlay: () -> Unit, onRename: () -> Unit, onShare: () -> Unit, onDelete: () -> Unit) {
    Card(modifier = Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = PanelColor), shape = RoundedCornerShape(14.dp)) {
        Row(modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.GraphicEq, contentDescription = null, tint = AccentColor, modifier = Modifier.padding(horizontal = 5.dp))
            Column(Modifier.weight(1f)) {
                Text(recording.name, color = TextColor, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("${formatFileSize(recording.size)} · ${SimpleDateFormat("MMM d, HH:mm", Locale.getDefault()).format(Date(recording.date))}", color = MutedColor, fontSize = 10.sp)
            }
            IconButton(onClick = onPlay) { Icon(Icons.Default.PlayArrow, "Play", tint = AccentColor) }
            IconButton(onClick = onRename) { Icon(Icons.Default.Edit, "Rename", tint = MutedColor) }
            IconButton(onClick = onShare) { Icon(Icons.Default.Share, "Share", tint = MutedColor) }
            IconButton(onClick = onDelete) { Icon(Icons.Default.Delete, "Delete", tint = DangerColor) }
        }
    }
}

private fun formatFileSize(bytes: Long): String = when {
    bytes < 1024 -> "$bytes B"
    bytes < 1024 * 1024 -> String.format(Locale.getDefault(), "%.1f KB", bytes / 1024.0)
    else -> String.format(Locale.getDefault(), "%.1f MB", bytes / (1024.0 * 1024.0))
}
