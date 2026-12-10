function hasPrefix(buf, bytes, offset = 0) {
  if (!Buffer.isBuffer(buf) || buf.length < offset + bytes.length) return false;
  return bytes.every((b, idx) => buf[offset + idx] === b);
}

function validateImageMagicBytes(dataUrl) {
  const cleanUrl = String(dataUrl || '').trim();
  const match = cleanUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new Error('Image must be a valid PNG, JPEG, or WebP base64 upload.');
  }
  if (cleanUrl.length > 5.5 * 1024 * 1024) {
    throw new Error('Uploaded image exceeds the 4MB limit.');
  }

  const declared = match[1].toLowerCase();
  const buf = Buffer.from(match[2], 'base64');
  if (!buf.length) {
    throw new Error('Image must be a valid non-empty PNG, JPEG, or WebP upload.');
  }

  const isPng = hasPrefix(buf, [0x89, 0x50, 0x4e, 0x47]);
  const isJpeg = hasPrefix(buf, [0xff, 0xd8, 0xff]);
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';

  if (declared === 'png' && isPng) return { ext: 'png', buf, cleanUrl };
  if ((declared === 'jpeg' || declared === 'jpg') && isJpeg) return { ext: 'jpg', buf, cleanUrl };
  if (declared === 'webp' && isWebp) return { ext: 'webp', buf, cleanUrl };

  throw new Error('Image file signature does not match declared PNG, JPEG, or WebP format.');
}

function validateAudioMagicBytes(dataUrl) {
  const cleanUrl = String(dataUrl || '').trim();
  const match = cleanUrl.match(/^data:audio\/(webm|wav|mpeg|mp3|ogg|mp4|m4a)(?:;codecs=[^;]+)?;base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new Error('Audio must be a valid WebM, WAV, MP3, OGG, or M4A base64 recording.');
  }
  const buf = Buffer.from(match[2], 'base64');
  if (!buf.length) {
    throw new Error('Audio recording cannot be empty.');
  }
  if (buf.length > 4.5 * 1024 * 1024) {
    throw new Error('Audio recording exceeds the 4.5MB limit.');
  }

  const declared = match[1].toLowerCase();
  const isWebm = hasPrefix(buf, [0x1a, 0x45, 0xdf, 0xa3]);
  const isWav =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WAVE';
  const isOgg = buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'OggS';
  const isMp3 =
    hasPrefix(buf, [0x49, 0x44, 0x33]) || // ID3
    (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
  const isMp4 = buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp';

  if (declared === 'webm' && isWebm) return { ext: 'webm', mime: 'webm', buf };
  if (declared === 'wav' && isWav) return { ext: 'wav', mime: 'wav', buf };
  if (declared === 'ogg' && isOgg) return { ext: 'ogg', mime: 'ogg', buf };
  if ((declared === 'mp3' || declared === 'mpeg') && isMp3) return { ext: 'mp3', mime: match[1], buf };
  if ((declared === 'm4a' || declared === 'mp4') && isMp4) return { ext: 'm4a', mime: match[1], buf };

  throw new Error('Audio file signature does not match declared WebM, WAV, MP3, OGG, or M4A format.');
}

module.exports = {
  validateImageMagicBytes,
  validateAudioMagicBytes,
};
