
// Worker script to handle the heavy lifting (Model Inference)

import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.14.0';

// Skip local model checks since we are running in browser
env.allowLocalModels = false;
env.useBrowserCache = true;

class PipelineSingleton {
    static task = 'automatic-speech-recognition';
    static model = 'Xenova/whisper-tiny';
    static instance = null;

    static async getInstance(progress_callback = null, model_id = null) {
        if (this.instance === null || (model_id && model_id !== this.model)) {
            if (model_id) this.model = model_id;

            this.instance = await pipeline(this.task, this.model, {
                progress_callback
            });
        }
        return this.instance;
    }
}

self.addEventListener('message', async (event) => {
    const { type, audio, model, language } = event.data;

    if (type === 'transcribe') {
        try {
            const transcriber = await PipelineSingleton.getInstance((data) => {
                // Relay progress for model loading
                self.postMessage({
                    status: 'loading',
                    data: data
                });
            }, model);

            self.postMessage({ status: 'transcribing' });

            // Run inference
            // Note: Transformers.js ASR pipeline expects float32 array or URL. 
            // We should have received a Float32Array 'audio'.

            const options = {
                chunk_length_s: 30,
                stride_length_s: 5,
                return_timestamps: true,
            };

            if (language && language !== 'auto') {
                options.language = language;
            }

            const output = await transcriber(audio, options);

            self.postMessage({
                status: 'complete',
                data: output
            });

        } catch (error) {
            self.postMessage({
                status: 'error',
                data: error.message
            });
        }
    }
});
