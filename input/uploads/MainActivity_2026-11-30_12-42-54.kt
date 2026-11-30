package com.aud.voicerecorder

import android.Manifest
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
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
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material3.*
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
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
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
import kotlin.math.sqrt

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts

import android.os.Handler
import android.os.Looper

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        setContent {
            VoiceRecorderApp()
        }
    }
}

private val AppBackground = Color(0xFF101318)
private val PanelColor = Color(0xFF1B2028)
private val AccentColor = Color(0xFF52D6A7)
private val MutedColor = Color(0xFF929AA8)
private val TextColor = Color(0xFFE9EDF2)
private val DangerColor = Color(0xFFFF647C)

private enum class RecordingState {
    Idle, Recording, Paused, Stopped, Playing
}

private data class SavedRecording(
    val uri: android.net.Uri,
    val name: String,
    val size: Long,
    val date: Long
)

@Composable
private fun VoiceRecorderApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var state by remember { mutableStateOf(RecordingState.Idle) }
    var elapsedSeconds by remember { mutableLongStateOf(0L) }
    var waveform by remember { mutableStateOf(List(64) { 0.04f }) }
    var currentFile by remember { mutableStateOf<File?>(null) }
    var recordings by remember { mutableStateOf<List<SavedRecording>>(emptyList()) }
    var playingName by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }

    val recorder = remember { RecorderEngine() }
    val player = remember { WavPlayer() }

    fun refreshRecordings() {
        scope.launch {
            recordings = withContext(Dispatchers.IO) {
                loadSavedRecordings(context)
            }
        }
    }

    LaunchedEffect(Unit) {
        refreshRecordings()
    }

    val microphonePermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            try {
                recorder.start(
                    context = context,
                    onWaveform = { level ->
                        waveform = (waveform + level).takeLast(64)
                    },
                    onTime = { seconds ->
                        elapsedSeconds = seconds
                    }
                )
                state = RecordingState.Recording
                message = "Recording"
            } catch (e: Exception) {
                state = RecordingState.Idle
                message = "Unable to start microphone: ${e.message}"
            }
        } else {
            message = "Microphone permission is required to record."
        }
    }

    fun startRecording() {
        val granted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED

        if (granted) {
            try {
                recorder.start(
                    context = context,
                    onWaveform = { level ->
                        waveform = (waveform + level).takeLast(64)
                    },
                    onTime = { seconds ->
                        elapsedSeconds = seconds
                    }
                )
                state = RecordingState.Recording
                message = "Recording"
            } catch (e: Exception) {
                message = "Recording failed: ${e.message}"
            }
        } else {
            microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    fun stopRecording() {
        scope.launch {
            val file = withContext(Dispatchers.IO) {
                recorder.stop()
            }
            currentFile = file
            state = RecordingState.Stopped
            message = if (file != null) "Recording ready to save" else "Recording stopped"
        }
    }

    fun saveRecording() {
        val file = currentFile ?: return

        scope.launch {
            val saved = withContext(Dispatchers.IO) {
                saveWavToMediaStore(context, file)
            }

            if (saved) {
                message = "Saved to Music/VoiceRecorder"
                refreshRecordings()
            } else {
                message = "Could not save recording"
            }
        }
    }

    fun playFile(file: File, name: String) {
        player.stop()
        state = RecordingState.Playing
        playingName = name

        player.play(
            file = file,
            onFinished = {
                state = if (currentFile != null) RecordingState.Stopped
                else RecordingState.Idle
                playingName = ""
            },
            onError = {
                state = RecordingState.Idle
                message = "Playback failed"
            }
        )
    }

    fun stopPlayback() {
        player.stop()
        state = if (currentFile != null) RecordingState.Stopped
        else RecordingState.Idle
        playingName = ""
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(AppBackground)
            .padding(horizontal = 20.dp)
    ) {
        // Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 26.dp, bottom = 18.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(46.dp)
                    .clip(RoundedCornerShape(15.dp))
                    .background(AccentColor.copy(alpha = 0.15f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Default.GraphicEq,
                    contentDescription = null,
                    tint = AccentColor,
                    modifier = Modifier.size(27.dp)
                )
            }

            Spacer(Modifier.width(12.dp))

            Column {
                Text(
                    "VOICE RECORDER",
                    color = TextColor,
                    fontWeight = FontWeight.Bold,
                    fontSize = 19.sp
                )
                Text(
                    "Simple · Private · Offline",
                    color = MutedColor,
                    fontSize = 12.sp
                )
            }
        }

        // Recording panel
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = PanelColor),
            shape = RoundedCornerShape(24.dp)
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    when (state) {
                        RecordingState.Recording -> "RECORDING"
                        RecordingState.Paused -> "PAUSED"
                        RecordingState.Playing -> "PLAYING"
                        RecordingState.Stopped -> "RECORDING READY"
                        RecordingState.Idle -> "READY"
                    },
                    color = when (state) {
                        RecordingState.Recording -> DangerColor
                        RecordingState.Paused -> Color(0xFFFFC66D)
                        RecordingState.Playing -> AccentColor
                        else -> MutedColor
                    },
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 2.sp,
                    fontSize = 12.sp
                )

                Spacer(Modifier.height(14.dp))

                Text(
                    formatTime(elapsedSeconds),
                    color = TextColor,
                    fontSize = 44.sp,
                    fontWeight = FontWeight.Light
                )

                Spacer(Modifier.height(20.dp))

                WaveformView(
                    values = waveform,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(130.dp)
                )

                Spacer(Modifier.height(18.dp))

                // Recording controls
                Row(
                    horizontalArrangement = Arrangement.spacedBy(18.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // Record
                    ControlButton(
                        color = DangerColor,
                        enabled = state == RecordingState.Idle ||
                                state == RecordingState.Stopped,
                        size = 66.dp,
                        onClick = {
                            elapsedSeconds = 0
                            waveform = List(64) { 0.04f }
                            currentFile = null
                            startRecording()
                        }
                    ) {
                        Box(
                            modifier = Modifier
                                .size(24.dp)
                                .clip(CircleShape)
                                .background(Color.White)
                        )
                    }

                    // Pause / Resume
                    ControlButton(
                        color = Color(0xFFFFC66D),
                        enabled = state == RecordingState.Recording ||
                                state == RecordingState.Paused,
                        size = 56.dp,
                        onClick = {
                            if (state == RecordingState.Recording) {
                                recorder.pause()
                                state = RecordingState.Paused
                                message = "Paused"
                            } else if (state == RecordingState.Paused) {
                                recorder.resume()
                                state = RecordingState.Recording
                                message = "Recording"
                            }
                        }
                    ) {
                        Icon(
                            if (state == RecordingState.Recording)
                                Icons.Default.Pause
                            else Icons.Default.PlayArrow,
                            contentDescription = "Pause or resume",
                            tint = Color.White
                        )
                    }

                    // Stop
                    ControlButton(
                        color = Color(0xFF687386),
                        enabled = state == RecordingState.Recording ||
                                state == RecordingState.Paused,
                        size = 56.dp,
                        onClick = { stopRecording() }
                    ) {
                        Icon(
                            Icons.Default.Stop,
                            contentDescription = "Stop",
                            tint = Color.White
                        )
                    }
                }

                Spacer(Modifier.height(18.dp))

                // Playback and Save
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    OutlinedButton(
                        onClick = {
                            currentFile?.let {
                                playFile(it, "Current recording")
                            }
                        },
                        enabled = currentFile != null &&
                                state != RecordingState.Recording &&
                                state != RecordingState.Paused,
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = AccentColor
                        )
                    ) {
                        Icon(Icons.Default.PlayArrow, contentDescription = null)
                        Spacer(Modifier.width(5.dp))
                        Text("Play")
                    }

                    Button(
                        onClick = { saveRecording() },
                        enabled = currentFile != null,
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AccentColor,
                            contentColor = AppBackground
                        )
                    ) {
                        Icon(Icons.Default.Save, contentDescription = null)
                        Spacer(Modifier.width(5.dp))
                        Text("Save WAV")
                    }
                }

                if (state == RecordingState.Playing) {
                    TextButton(onClick = { stopPlayback() }) {
                        Text("Stop playback", color = DangerColor)
                    }
                }

                Spacer(Modifier.height(6.dp))

                Text(
                    message,
                    color = MutedColor,
                    fontSize = 12.sp
                )
            }
        }

        Spacer(Modifier.height(22.dp))

        // Saved recordings section
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    "MY RECORDINGS",
                    color = TextColor,
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp,
                    letterSpacing = 1.sp
                )
                Text(
                    "${recordings.size} saved recording(s)",
                    color = MutedColor,
                    fontSize = 12.sp
                )
            }

            IconButton(onClick = { refreshRecordings() }) {
                Icon(
                    Icons.Default.Refresh,
                    contentDescription = "Refresh",
                    tint = AccentColor
                )
            }
        }

        Spacer(Modifier.height(8.dp))

        if (recordings.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(
                        Icons.Default.Mic,
                        contentDescription = null,
                        tint = MutedColor,
                        modifier = Modifier.size(42.dp)
                    )
                    Spacer(Modifier.height(10.dp))
                    Text(
                        "No saved recordings yet",
                        color = MutedColor,
                        fontSize = 14.sp
                    )
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(recordings, key = { it.uri.toString() }) { item ->
                    RecordingRow(
                        recording = item,
                        onPlay = {
                            scope.launch {
                                val tempFile = withContext(Dispatchers.IO) {
                                    copyUriToTemp(context, item.uri)
                                }
                                if (tempFile != null) {
                                    playFile(tempFile, item.name)
                                } else {
                                    message = "Unable to open recording"
                                }
                            }
                        },
                        onDelete = {
                            scope.launch {
                                withContext(Dispatchers.IO) {
                                    context.contentResolver.delete(
                                        item.uri,
                                        null,
                                        null
                                    )
                                }
                                refreshRecordings()
                                message = "Recording deleted"
                            }
                        }
                    )
                }
            }
        }

        Text(
            "Saved locally on this device · WAV · 44.1 kHz",
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 16.dp, top = 8.dp),
            color = MutedColor,
            fontSize = 11.sp
        )
    }
}




// ============================================================
// RECORDER ENGINE
// ============================================================

private class RecorderEngine {

    private var audioRecord: AudioRecord? = null
    private var recordingThread: Thread? = null
    private var rawFile: File? = null
    private var rawOutput: FileOutputStream? = null

    private val active = AtomicBoolean(false)
    private val paused = AtomicBoolean(false)

    private var totalSamples = 0L

    private val sampleRate = 44100
    private val channelConfig = AudioFormat.CHANNEL_IN_MONO
    private val audioEncoding = AudioFormat.ENCODING_PCM_16BIT

    fun start(
        context: Context,
        onWaveform: (Float) -> Unit,
        onTime: (Long) -> Unit
    ) {
        if (active.get()) return
		
		if (
			androidx.core.content.ContextCompat.checkSelfPermission(
				context,
				Manifest.permission.RECORD_AUDIO
			) != PackageManager.PERMISSION_GRANTED
		) {
			throw SecurityException("Microphone permission has not been granted")
		}

        val minBuffer = AudioRecord.getMinBufferSize(
            sampleRate,
            channelConfig,
            audioEncoding
        )

        if (minBuffer <= 0) {
            throw IllegalStateException("Invalid microphone buffer size")
        }

        val bufferSize = maxOf(minBuffer, sampleRate / 2)

		val recorder = try {
			AudioRecord(
				MediaRecorder.AudioSource.MIC,
				sampleRate,
				channelConfig,
				audioEncoding,
				bufferSize
			)
		} catch (e: SecurityException) {
			throw SecurityException(
				"Microphone permission is required to start recording",
				e
			)
		}

		if (recorder.state != AudioRecord.STATE_INITIALIZED) {
			recorder.release()
			throw IllegalStateException("Microphone initialization failed")
		}

        val file = File(
            context.cacheDir,
            "recording_${System.currentTimeMillis()}.pcm"
        )

        rawFile = file
        rawOutput = FileOutputStream(file)
        audioRecord = recorder

        totalSamples = 0
        paused.set(false)
        active.set(true)

        recorder.startRecording()

        recordingThread = Thread {
            val buffer = ShortArray(bufferSize / 2)

            var lastUpdate = System.currentTimeMillis()

            while (active.get()) {
                val read = try {
                    recorder.read(
                        buffer,
                        0,
                        buffer.size,
                        AudioRecord.READ_BLOCKING
                    )
                } catch (_: Exception) {
                    break
                }

                if (read <= 0) continue

                if (!paused.get()) {
                    val byteBuffer = ByteBuffer
                        .allocate(read * 2)
                        .order(ByteOrder.LITTLE_ENDIAN)

                    var sum = 0.0

                    for (i in 0 until read) {
                        val sample = buffer[i]
                        byteBuffer.putShort(sample)
                        sum += sample.toDouble() * sample.toDouble()
                    }

                    try {
                        rawOutput?.write(byteBuffer.array())
                    } catch (_: Exception) {
                        break
                    }

                    totalSamples += read

                    val rms = sqrt(sum / read)
                    val normalized = (rms / 10000.0)
                        .coerceIn(0.02, 1.0)
                        .toFloat()

                    val now = System.currentTimeMillis()

                    if (now - lastUpdate >= 100) {
                        val seconds = totalSamples / sampleRate

                        Handler(Looper.getMainLooper()).post {
                            onWaveform(normalized)
                            onTime(seconds)
                        }

                        lastUpdate = now
                    }
                }
            }
        }.apply {
            name = "VoiceRecorderThread"
            start()
        }
    }

    fun pause() {
        paused.set(true)
    }

    fun resume() {
        paused.set(false)
    }

    fun stop(): File? {
        active.set(false)

        try {
            audioRecord?.stop()
        } catch (_: Exception) {
        }

        try {
            recordingThread?.join(1500)
        } catch (_: InterruptedException) {
        }

        try {
            rawOutput?.flush()
            rawOutput?.close()
        } catch (_: Exception) {
        }

        audioRecord?.release()
        audioRecord = null
        recordingThread = null
        rawOutput = null

        val raw = rawFile ?: return null

        if (!raw.exists() || raw.length() == 0L) {
            raw.delete()
            rawFile = null
            return null
        }

        val wavFile = File(
            raw.parentFile,
            raw.nameWithoutExtension + ".wav"
        )

        try {
            writeWavFile(raw, wavFile, sampleRate)
            raw.delete()
            rawFile = null
            return wavFile
        } catch (_: Exception) {
            raw.delete()
            rawFile = null
            return null
        }
    }
}

// ============================================================
// WAV FILE CREATION
// ============================================================

private fun writeWavFile(
    rawFile: File,
    wavFile: File,
    sampleRate: Int
) {
    val dataSize = rawFile.length()
    val channels = 1
    val bitsPerSample = 16
    val byteRate = sampleRate * channels * bitsPerSample / 8

    FileOutputStream(wavFile).use { output ->

        val header = ByteBuffer.allocate(44)
            .order(ByteOrder.LITTLE_ENDIAN)

        header.put("RIFF".toByteArray(Charsets.US_ASCII))
        header.putInt((36 + dataSize).toInt())
        header.put("WAVE".toByteArray(Charsets.US_ASCII))
        header.put("fmt ".toByteArray(Charsets.US_ASCII))
        header.putInt(16)
        header.putShort(1.toShort())
        header.putShort(channels.toShort())
        header.putInt(sampleRate)
        header.putInt(byteRate)
        header.putShort((channels * bitsPerSample / 8).toShort())
        header.putShort(bitsPerSample.toShort())
        header.put("data".toByteArray(Charsets.US_ASCII))
        header.putInt(dataSize.toInt())

        output.write(header.array())

        FileInputStream(rawFile).use { input ->
            input.copyTo(output)
        }
    }
}

// ============================================================
// WAV PLAYER
// ============================================================

private class WavPlayer {

    private var audioTrack: AudioTrack? = null
    private var playbackThread: Thread? = null

    private val playing = AtomicBoolean(false)

    fun play(
        file: File,
        onFinished: () -> Unit,
        onError: () -> Unit
    ) {
        stop()

        playbackThread = Thread {
            try {
                val bytes = file.readBytes()

                if (bytes.size <= 44) {
                    Handler(Looper.getMainLooper()).post { onError() }
                    return@Thread
                }

                val pcmBytes = bytes.copyOfRange(44, bytes.size)

                val shorts = ShortArray(pcmBytes.size / 2)

                val byteBuffer = ByteBuffer
                    .wrap(pcmBytes)
                    .order(ByteOrder.LITTLE_ENDIAN)

                for (i in shorts.indices) {
                    shorts[i] = byteBuffer.short
                }

                val sampleRate = 44100

                val minSize = AudioTrack.getMinBufferSize(
                    sampleRate,
                    AudioFormat.CHANNEL_OUT_MONO,
                    AudioFormat.ENCODING_PCM_16BIT
                )

                val track = AudioTrack.Builder()
                    .setAudioAttributes(
                        android.media.AudioAttributes.Builder()
                            .setUsage(
                                android.media.AudioAttributes.USAGE_MEDIA
                            )
                            .setContentType(
                                android.media.AudioAttributes.CONTENT_TYPE_MUSIC
                            )
                            .build()
                    )
                    .setAudioFormat(
                        AudioFormat.Builder()
                            .setSampleRate(sampleRate)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .build()
                    )
                    .setBufferSizeInBytes(maxOf(minSize, 8192))
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .build()

                audioTrack = track
                playing.set(true)

                track.play()

                var offset = 0

                while (playing.get() && offset < shorts.size) {
                    val count = minOf(4096, shorts.size - offset)

                    val written = track.write(
                        shorts,
                        offset,
                        count,
                        AudioTrack.WRITE_BLOCKING
                    )

                    if (written <= 0) break
                    offset += written
                }

                if (playing.get()) {
                    track.stop()
                    Handler(Looper.getMainLooper()).post {
                        onFinished()
                    }
                }

                track.release()
                audioTrack = null

            } catch (_: Exception) {
                Handler(Looper.getMainLooper()).post {
                    onError()
                }
            } finally {
                playing.set(false)
            }
        }.apply {
            name = "WavPlaybackThread"
            start()
        }
    }

    fun stop() {
        playing.set(false)

        try {
            audioTrack?.pause()
            audioTrack?.flush()
            audioTrack?.stop()
            audioTrack?.release()
        } catch (_: Exception) {
        }

        audioTrack = null
        playbackThread = null
    }
}

// ============================================================
// SAVE WAV INTO ANDROID MUSIC FOLDER
// ============================================================

private fun saveWavToMediaStore(
    context: Context,
    sourceFile: File
): Boolean {
    if (!sourceFile.exists()) return false

    val filename = "Recording_${
        SimpleDateFormat(
            "yyyyMMdd_HHmmss",
            Locale.getDefault()
        ).format(Date())
    }.wav"

    val values = ContentValues().apply {
        put(MediaStore.Audio.Media.DISPLAY_NAME, filename)
        put(MediaStore.Audio.Media.MIME_TYPE, "audio/wav")
        put(
            MediaStore.Audio.Media.RELATIVE_PATH,
            Environment.DIRECTORY_MUSIC + "/VoiceRecorder"
        )
        put(MediaStore.Audio.Media.IS_PENDING, 1)
    }

    val resolver = context.contentResolver

    val uri = resolver.insert(
        MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
        values
    ) ?: return false

    try {
        resolver.openOutputStream(uri)?.use { output ->
            FileInputStream(sourceFile).use { input ->
                input.copyTo(output)
            }
        } ?: throw IllegalStateException("Cannot open destination")

        val completed = ContentValues().apply {
            put(MediaStore.Audio.Media.IS_PENDING, 0)
        }

        resolver.update(uri, completed, null, null)

        return true

    } catch (_: Exception) {
        resolver.delete(uri, null, null)
        return false
    }
}

// ============================================================
// LOAD SAVED RECORDINGS
// ============================================================

private fun loadSavedRecordings(
    context: Context
): List<SavedRecording> {

    val collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI

    val projection = arrayOf(
        MediaStore.Audio.Media._ID,
        MediaStore.Audio.Media.DISPLAY_NAME,
        MediaStore.Audio.Media.SIZE,
        MediaStore.Audio.Media.DATE_ADDED,
        MediaStore.Audio.Media.RELATIVE_PATH
    )

    val recordings = mutableListOf<SavedRecording>()

    val selection =
        "${MediaStore.Audio.Media.RELATIVE_PATH} = ?"

    val selectionArgs = arrayOf("Music/VoiceRecorder/")

    context.contentResolver.query(
        collection,
        projection,
        selection,
        selectionArgs,
        "${MediaStore.Audio.Media.DATE_ADDED} DESC"
    )?.use { cursor ->

        val idColumn = cursor.getColumnIndexOrThrow(
            MediaStore.Audio.Media._ID
        )
        val nameColumn = cursor.getColumnIndexOrThrow(
            MediaStore.Audio.Media.DISPLAY_NAME
        )
        val sizeColumn = cursor.getColumnIndexOrThrow(
            MediaStore.Audio.Media.SIZE
        )
        val dateColumn = cursor.getColumnIndexOrThrow(
            MediaStore.Audio.Media.DATE_ADDED
        )

        while (cursor.moveToNext()) {
            val id = cursor.getLong(idColumn)

            val uri = android.content.ContentUris.withAppendedId(
                collection,
                id
            )

            recordings.add(
                SavedRecording(
                    uri = uri,
                    name = cursor.getString(nameColumn),
                    size = cursor.getLong(sizeColumn),
                    date = cursor.getLong(dateColumn) * 1000
                )
            )
        }
    }

    return recordings
}

// ============================================================
// COPY CONTENT URI TO TEMP FILE FOR PLAYBACK
// ============================================================

private fun copyUriToTemp(
    context: Context,
    uri: android.net.Uri
): File? {
    return try {
        val file = File(
            context.cacheDir,
            "playback_${System.currentTimeMillis()}.wav"
        )

        context.contentResolver.openInputStream(uri)?.use { input ->
            FileOutputStream(file).use { output ->
                input.copyTo(output)
            }
        } ?: return null

        file
    } catch (_: Exception) {
        null
    }
}

// ============================================================
// TIME FORMATTING
// ============================================================

private fun formatTime(seconds: Long): String {
    val hours = seconds / 3600
    val minutes = (seconds % 3600) / 60
    val secs = seconds % 60

    return if (hours > 0) {
        String.format(
            Locale.getDefault(),
            "%02d:%02d:%02d",
            hours,
            minutes,
            secs
        )
    } else {
        String.format(
            Locale.getDefault(),
            "%02d:%02d",
            minutes,
            secs
        )
    }
}

// ============================================================
// WAVEFORM UI
// ============================================================

@Composable
private fun WaveformView(
    values: List<Float>,
    modifier: Modifier = Modifier
) {
    Canvas(modifier = modifier) {

        val centerY = size.height / 2
        val barWidth = size.width / (values.size * 1.8f)
        val gap = barWidth * 0.8f

        values.forEachIndexed { index, value ->

            val height = maxOf(
                4.dp.toPx(),
                value * size.height * 0.85f
            )

            val x = index * (barWidth + gap)

            drawLine(
                color = AccentColor,
                start = androidx.compose.ui.geometry.Offset(
                    x + barWidth / 2,
                    centerY - height / 2
                ),
                end = androidx.compose.ui.geometry.Offset(
                    x + barWidth / 2,
                    centerY + height / 2
                ),
                strokeWidth = barWidth,
                cap = StrokeCap.Round
            )
        }
    }
}

// ============================================================
// CONTROL BUTTON
// ============================================================

@Composable
private fun ControlButton(
    color: Color,
    enabled: Boolean,
    size: androidx.compose.ui.unit.Dp,
    onClick: () -> Unit,
    content: @Composable () -> Unit
) {
    Box(
        modifier = Modifier
            .size(size)
            .clip(CircleShape)
            .background(
                if (enabled) color
                else color.copy(alpha = 0.3f)
            )
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        content()
    }
}

// ============================================================
// RECORDING HISTORY ROW
// ============================================================

@Composable
private fun RecordingRow(
    recording: SavedRecording,
    onPlay: () -> Unit,
    onDelete: () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = PanelColor
        ),
        shape = RoundedCornerShape(16.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(42.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(AccentColor.copy(alpha = 0.12f)),
                contentAlignment = Alignment.Center
            ) {
                Text("♫", color = AccentColor, fontSize = 20.sp)
            }

            Spacer(Modifier.width(10.dp))

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Text(
                    recording.name,
                    color = TextColor,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )

                Text(
                    "${formatFileSize(recording.size)} · ${
                        SimpleDateFormat(
                            "MMM d, HH:mm",
                            Locale.getDefault()
                        ).format(Date(recording.date))
                    }",
                    color = MutedColor,
                    fontSize = 11.sp
                )
            }

            IconButton(onClick = onPlay) {
                Icon(
                    Icons.Default.PlayArrow,
                    contentDescription = "Play",
                    tint = AccentColor
                )
            }

            IconButton(onClick = onDelete) {
                Icon(
                    Icons.Default.Delete,
                    contentDescription = "Delete",
                    tint = DangerColor
                )
            }
        }
    }
}

private fun formatFileSize(bytes: Long): String {
    return when {
        bytes < 1024 -> "$bytes B"
        bytes < 1024 * 1024 ->
            String.format(Locale.getDefault(), "%.1f KB", bytes / 1024.0)
        else ->
            String.format(
                Locale.getDefault(),
                "%.1f MB",
                bytes / (1024.0 * 1024.0)
            )
    }
}