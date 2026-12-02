// DeviceProfile for the Samsung LE37C650 (2010 C-series, native "UNIPLAYER").
// Built from the on-device capability test (codectest.py, 2026-11-28):
//   PLAY : TS/MP4/MKV/AVI/MOV/FLV containers; H.264 baseline..high up to 1080p30 (L5.1 accepted
//          at 720p), 20 Mbit/s 1080p; MPEG-2 (ts, mpg); MPEG-4 ASP / Xvid (avi, mkv); MJPEG (avi);
//          AAC-LC, AC3, E-AC3, MP3, MP2, PCM; 5.1 AAC/AC3/E-AC3 in TS.
//   ERR2 : H.264 1080p50/60, High10; HEVC in MKV; VP8/VP9; WMV2; Sorenson H.263 (flv)
//   ERR3 : HE-AAC, FLAC, Opus, Vorbis, TrueHD; AAC in m2ts
//   ERR4 : 2160p
//   Unclear (position advanced but not verified visually): HEVC in TS, DTS 5.1 -> treated as unsupported.
// Extra quirk: H.264 with SPS constraint_set4_flag=1 (Jellyfin's GPU encoder) -> ERR2; the server
// plugin's HLS clears that flag. Direct play stays off (a static file URL gave Play -1 on the TV):
// always a server stream, the video copied when it fits the H.264 profile below, otherwise
// re-encoded; a copy that still fails on the TV falls back to an encode (ui/player.ts).
// MKV is deliberately NOT direct-playable: the TV's Lavf52 MKV demuxer stalls on real-world files,
// so the server remuxes MKV -> TS (TranscodingProfiles, video/audio copied when compatible).

/** upper bound for a copied H.264 video stream (the TV's tested 1080p maximum) */
export const VIDEO_BITRATE_CAP = 20000000;

export const deviceProfile = {
  Name: 'Samsung C-series 2010 (SamsungMapleFin)',
  MaxStreamingBitrate: 20000000,
  MaxStaticBitrate: 30000000,
  MusicStreamingTranscodingBitrate: 192000,
  DirectPlayProfiles: [
    { Container: 'ts,mpegts,mp4,m4v,mov', Type: 'Video', VideoCodec: 'h264,mpeg2video', AudioCodec: 'aac,ac3,eac3,mp3,mp2' },
    { Container: 'avi', Type: 'Video', VideoCodec: 'h264,mpeg4,msmpeg4v3,mjpeg', AudioCodec: 'mp3,ac3,aac,pcm_s16le' },
    { Container: 'mpeg,mpg', Type: 'Video', VideoCodec: 'mpeg2video', AudioCodec: 'mp2,ac3' },
    { Container: 'mp3', Type: 'Audio' },
    { Container: 'aac,m4a', Type: 'Audio', AudioCodec: 'aac' },
  ],
  TranscodingProfiles: [
    {
      Container: 'ts',
      Type: 'Video',
      VideoCodec: 'h264',
      AudioCodec: 'aac,ac3',
      Protocol: 'http',
      Context: 'Streaming',
      MaxAudioChannels: '6',
      BreakOnNonKeyFrames: false,
    },
    { Container: 'mp3', Type: 'Audio', AudioCodec: 'mp3', Protocol: 'http', Context: 'Streaming', MaxAudioChannels: '2' },
  ],
  ContainerProfiles: [],
  CodecProfiles: [
    // video COPY (remux) only within what the C-series decoder takes; anything else -> Jellyfin
    // re-encodes the picture (HEVC / VP9 / AV1 are not in the transcoding profile at all). The same
    // conditions steer the encoder (h264 level 4.1, 8 bit, <= 30 fps) when it does re-encode.
    {
      Type: 'Video',
      Codec: 'h264',
      Conditions: [
        { Condition: 'EqualsAny', Property: 'VideoProfile', Value: 'high|main|baseline|constrained baseline', IsRequired: false },
        { Condition: 'LessThanEqual', Property: 'VideoLevel', Value: '41', IsRequired: false },
        { Condition: 'LessThanEqual', Property: 'VideoBitDepth', Value: '8', IsRequired: false },
        { Condition: 'LessThanEqual', Property: 'Width', Value: '1920', IsRequired: false },
        { Condition: 'LessThanEqual', Property: 'Height', Value: '1088', IsRequired: false },
        // 23.976 / 25 / 29.97 / 30 pass; 50 / 59.94 / 60 (ERR2 on the TV) do not
        { Condition: 'LessThanEqual', Property: 'VideoFramerate', Value: '30', IsRequired: false },
        // replaced per request by min(20 Mb/s, the quality limit): setVideoBitrateCap()
        { Condition: 'LessThanEqual', Property: 'VideoBitrate', Value: String(VIDEO_BITRATE_CAP), IsRequired: false },
        { Condition: 'NotEquals', Property: 'IsAnamorphic', Value: 'true', IsRequired: false },
        { Condition: 'NotEquals', Property: 'IsInterlaced', Value: 'true', IsRequired: false },
      ],
    },
    {
      // level 4.1 at 1080p: the decoded picture buffer holds 4 reference frames (720p may use more)
      Type: 'Video',
      Codec: 'h264',
      ApplyConditions: [{ Condition: 'GreaterThanEqual', Property: 'Width', Value: '1281', IsRequired: false }],
      Conditions: [{ Condition: 'LessThanEqual', Property: 'RefFrames', Value: '4', IsRequired: false }],
    },
    {
      Type: 'VideoAudio',
      Codec: 'aac',
      Conditions: [
        { Condition: 'NotEquals', Property: 'AudioProfile', Value: 'HE-AAC', IsRequired: false },
        { Condition: 'NotEquals', Property: 'AudioProfile', Value: 'HE-AACv2', IsRequired: false },
        { Condition: 'LessThanEqual', Property: 'AudioChannels', Value: '6', IsRequired: false },
      ],
    },
    {
      Type: 'VideoAudio',
      Conditions: [{ Condition: 'LessThanEqual', Property: 'AudioChannels', Value: '6', IsRequired: false }],
    },
  ],
  // filled per playback by subtitleProfiles() (follows the subtitle method setting)
  SubtitleProfiles: [] as { Format: string; Method: string }[],
  ResponseProfiles: [],
};

/** the copy limit for this request: min(VIDEO_BITRATE_CAP, the user's quality limit) */
export function setVideoBitrateCap(maxBps: number): void {
  const cap = Math.min(VIDEO_BITRATE_CAP, maxBps > 0 ? maxBps : VIDEO_BITRATE_CAP);
  const c = deviceProfile.CodecProfiles[0].Conditions;
  for (let i = 0; i < c.length; i++) if (c[i].Property === 'VideoBitrate') c[i].Value = String(cap);
}

/**
 * SubtitleProfiles matching the subtitle method: text formats the app draws are 'External'
 * (Stream.vtt), everything else 'Encode' (burned in). Image formats are always burned in.
 */
export function subtitleProfiles(method: 'text' | 'burn' | 'auto'): { Format: string; Method: string }[] {
  const plain = ['srt', 'subrip', 'vtt', 'webvtt', 'mov_text'];
  const styled = ['ass', 'ssa'];
  const image = ['pgssub', 'dvdsub', 'dvbsub'];
  const out: { Format: string; Method: string }[] = [];
  for (let i = 0; i < plain.length; i++) out.push({ Format: plain[i], Method: method === 'burn' ? 'Encode' : 'External' });
  for (let j = 0; j < styled.length; j++) out.push({ Format: styled[j], Method: method === 'text' ? 'External' : 'Encode' });
  for (let k = 0; k < image.length; k++) out.push({ Format: image[k], Method: 'Encode' });
  return out;
}
