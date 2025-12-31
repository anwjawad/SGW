
const worker = new Worker('worker.js', { type: 'module' });

const fileInput = document.getElementById('file-input');
const dropArea = document.getElementById('drop-area');
const startBtn = document.getElementById('start-btn');
const statusSection = document.getElementById('status-section');
const statusText = document.getElementById('status-text');
const progressBar = document.getElementById('progress-bar');
const resultSection = document.getElementById('result-section');
const outputText = document.getElementById('output-text');
const downloadBtn = document.getElementById('download-btn');
const modelSelect = document.getElementById('model-select');
const languageSelect = document.getElementById('language-select');

let currentFile = null;
let audioContext = null;

// UI Interactions
dropArea.addEventListener('click', () => fileInput.click());

dropArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropArea.classList.add('dragover');
});

dropArea.addEventListener('dragleave', () => {
    dropArea.classList.remove('dragover');
});

dropArea.addEventListener('drop', (e) => {
    e.preventDefault();
    dropArea.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) {
        handleFileSelection(e.dataTransfer.files[0]);
    }
});

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        handleFileSelection(e.target.files[0]);
    }
});

function handleFileSelection(file) {
    currentFile = file;
    dropArea.querySelector('.upload-content p').textContent = `Selected: ${file.name}`;
    startBtn.disabled = false;

    // Reset UI
    statusSection.hidden = true;
    resultSection.hidden = true;
    progressBar.style.width = '0%';
}

startBtn.addEventListener('click', async () => {
    if (!currentFile) return;

    startBtn.disabled = true;
    statusSection.hidden = false;
    statusText.textContent = "Extracting audio...";
    progressBar.style.width = '5%';

    try {
        const audioData = await readAudioFromVideo(currentFile);

        statusText.textContent = "Loading Model (this may take a while first time)...";
        progressBar.style.width = '10%';

        const model = modelSelect.value;
        const language = languageSelect.value;

        worker.postMessage({
            type: 'transcribe',
            audio: audioData,
            model: model,
            language: language
        });

    } catch (err) {
        console.error(err);
        statusText.textContent = "Error extracting audio: " + err.message;
        startBtn.disabled = false;
    }
});

// Worker Messages
worker.onmessage = (e) => {
    const { status, data } = e.data;

    if (status === 'loading') {
        // data has .status (progress, done, initiate) and .file, .progress (percentage)
        if (data.status === 'progress') {
            const p = data.progress || 0;
            const percent = 10 + (p * 40); // Map 0-100 of loading to 10-50% of total bar
            progressBar.style.width = `${percent}%`;
            statusText.textContent = `Loading Model... ${Math.round(p)}%`;
        } else if (data.status === 'done') {
            statusText.textContent = "Model Loaded. Starting Transcription...";
            progressBar.style.width = '50%';
        }
    }

    else if (status === 'transcribing') {
        statusText.textContent = "Transcribing... (This depends on your device speed)";
        progressBar.style.width = '60%';
        // Simulate progress for inference since we don't get granular updates easily
        let pretendProgress = 60;
        const interval = setInterval(() => {
            if (pretendProgress < 90) {
                pretendProgress += 1;
                progressBar.style.width = `${pretendProgress}%`;
            } else {
                clearInterval(interval);
            }
        }, 500);
    }

    else if (status === 'complete') {
        progressBar.style.width = '100%';
        statusText.textContent = "Done!";

        const srtContent = convertToSRT(data);
        outputText.value = srtContent;
        resultSection.hidden = false;
        startBtn.disabled = false;
    }

    else if (status === 'error') {
        statusText.textContent = "Error: " + data;
        statusText.style.color = '#ef4444';
        startBtn.disabled = false;
    }
};

downloadBtn.addEventListener('click', () => {
    const text = outputText.value;
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = currentFile.name.replace(/\.[^/.]+$/, "") + ".srt";
    a.click();
    URL.revokeObjectURL(url);
});


// Helper: Read Audio
async function readAudioFromVideo(file) {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

    // Get float32 array directly
    // If multiple channels, mix down to mono
    let audio = audioBuffer.getChannelData(0);

    // If we need to resample manually (though context definition usually handles it if browser supports)
    // Transformers.js expects 16000Hz. If context was rejected and gave 44100/48000, we'd need resampling logic.
    // However, specifying sampleRate: 16000 in constructor usually works in modern browsers.

    return audio;
}

// Helper: Convert Transformers.js output to SRT
function convertToSRT(output) {
    // output comes as { text: "...", chunks: [ { text, timestamp: [start, end] } ] }
    if (!output.chunks) return "";

    return output.chunks.map((chunk, index) => {
        const start = formatTimestamp(chunk.timestamp[0]);
        const end = formatTimestamp(chunk.timestamp[1]);
        return `${index + 1}\n${start} --> ${end}\n${chunk.text.trim()}\n`;
    }).join('\n');
}

function formatTimestamp(seconds) {
    if (!seconds) return "00:00:00,000";

    const date = new Date(seconds * 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = date.getUTCMinutes();
    const secs = date.getUTCSeconds();
    const ms = date.getUTCMilliseconds();

    const h = hours.toString().padStart(2, '0');
    const m = minutes.toString().padStart(2, '0');
    const s = secs.toString().padStart(2, '0');
    const mil = ms.toString().padStart(3, '0');

    return `${h}:${m}:${s},${mil}`;
}
