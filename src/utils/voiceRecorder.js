export function isVoiceRecordingSupported() {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof window.MediaRecorder === 'function'
  );
}

export async function startAudioCapture() {
  if (!isVoiceRecordingSupported()) {
    throw new Error('Voice capture is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const preferredMime = window.MediaRecorder.isTypeSupported?.('audio/webm') ? 'audio/webm' : '';
  const recorder = preferredMime ? new window.MediaRecorder(stream, { mimeType: preferredMime }) : new window.MediaRecorder(stream);
  const chunks = [];

  recorder.ondataavailable = event => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  recorder.start();

  return {
    stop: () =>
      new Promise((resolve, reject) => {
        recorder.onstop = () => {
          stream.getTracks().forEach(track => track.stop());
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Could not encode captured audio.'));
          reader.readAsDataURL(blob);
        };
        recorder.onerror = () => {
          stream.getTracks().forEach(track => track.stop());
          reject(new Error('Microphone recording failed.'));
        };
        recorder.stop();
      }),
  };
}
