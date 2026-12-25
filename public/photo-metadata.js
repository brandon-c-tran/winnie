// Read originals before resizing. EXIF wall time is not the phone's current time.
import { parse } from './vendor/exifr.mjs';
import tzlookup from './vendor/tz-lookup.mjs';

import { fixedOffsetInstant, wallInstants, wallTime } from "./time-zone.js?v=4.40";
export { wallInstants, wallTime };
export function captureInstant({timezone,wall,offset,capturedAt}) {
  const options=timezone ? wallInstants(wall,timezone) :
    [fixedOffsetInstant(wall,offset)].filter(Number.isFinite);
  // Retain the original seconds and any known occurrence of a repeated hour.
  if (Number.isFinite(capturedAt) && options.includes(Math.floor(capturedAt/60000)*60000))
    return capturedAt;
  return options.length===1 ? options[0] : NaN;
}
export function metadataFromTags(tags = {}, { includeLocation = true } = {}) {
  const result = { wall: '', timezone: '', capturedAt: null, origin: 'missing', pin: null };
  if (includeLocation && Number.isFinite(tags.latitude) && Math.abs(tags.latitude) <= 90 &&
      Number.isFinite(tags.longitude) && Math.abs(tags.longitude) <= 180) {
    result.pin = {lat: tags.latitude, lng: tags.longitude};
    result.timezone = tzlookup(tags.latitude, tags.longitude);
  }
  const raw = tags.DateTimeOriginal || tags.CreateDate;
  const match = typeof raw === 'string' && raw.match(/^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})/);
  if (!match) return result;
  result.wall = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}`;
  if (!wallInstants(result.wall,"UTC").length) {
    result.wall="";
    return result;
  }
  const offset = tags.OffsetTimeOriginal || tags.OffsetTimeDigitized;
  if (typeof offset === 'string' && /^[+-](0\d|1[0-4]):[0-5]\d$/.test(offset)) {
    const time = fixedOffsetInstant(result.wall,offset);
    if (Number.isFinite(time)) {
      result.capturedAt = time;
      result.offset = offset;
      result.origin = 'exif-offset';
      // Keep the camera clock even if its offset disagrees with a nearby timezone.
      if (result.timezone && wallTime(time, result.timezone) !== result.wall) result.timezone = '';
    }
  } else if (result.timezone) {
    const candidates = wallInstants(result.wall, result.timezone);
    if (candidates.length === 1) {
      result.capturedAt = candidates[0];
      result.origin = 'exif-gps-zone';
    } else result.origin = 'ambiguous';
  } else result.origin = 'exif-wall';
  return result;
}
export async function readPhotoMetadata(file, options) {
  let tags;
  try { tags = await parse(file, {reviveValues: false}); } catch { /* stripped or unsupported EXIF */ }
  const metadata = metadataFromTags(tags, options);
  const bytes = await file.arrayBuffer();
  metadata.fingerprint = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(x => x.toString(16).padStart(2, '0')).join('');
  return metadata;
}
