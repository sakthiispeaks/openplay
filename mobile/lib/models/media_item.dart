/// 100% mirrored from OpenPlay Desktop (`src/shared/mediaFormats.ts`).
class MediaFormats {
  static const List<String> videoExtensions = [
    // Tier 1 — Core & Modern
    'mp4', 'm4v', 'mp4v', 'mkv', 'mk3d', 'mov', 'qt', 'webm', 'avi', 'divx',
    // Tier 2 — Broadcast, Disc & Camera
    'ts', 'mts', 'm2ts', 'tp', 'tts', 'mpg', 'mpeg', 'mpe', 'mpv', 'm1v', 'm2v',
    'ps', 'vob', 'vro', 'iso', 'ifo', 'mxf', 'dv', 'dif',
    // Tier 3 — Legacy, Mobile & Niche
    'wmv', 'asf', 'wtv', 'dvr-ms', 'flv', 'f4v', '3gp', '3g2', '3gpp',
    'ogv', 'ogg', 'ogm', 'ogx', 'rm', 'rmvb', 'amv', 'bik', 'gxf',
    'nsv', 'nuv', 'rec', 'tod', 'yuv',
  ];

  static const List<String> audioExtensions = [
    'mp3', 'wav', 'flac', 'aac', 'm4a', 'oga', 'opus', 'wma', 'ac3',
    'eac3', 'dts', 'dtshd', 'truehd', 'mka', 'ape', 'alac', 'aiff',
    'aif', 'aifc', 'amr', 'awb', 'wv', 'tta', 'mpc', 'spx', 'caf',
    'au', 'snd', 'ra', 'm4b', 'm4r', 'mp2', 'mp1', 'mid', 'midi',
  ];

  static const List<String> subtitleExtensions = [
    'srt', 'ass', 'ssa', 'vtt', 'sub', 'idx', 'smi',
  ];

  static const List<String> playlistExtensions = [
    'm3u', 'm3u8', 'pls', 'xspf', 'cue',
  ];

  static const List<String> allMediaExtensions = [
    ...videoExtensions,
    ...audioExtensions,
  ];

  static bool isAudio(String ext) => audioExtensions.contains(ext.toLowerCase());
}

class MobileMediaItem {
  final String name;
  final String uri; // local path or http(s) URL
  final String ext;
  final bool isAudio;
  final bool isNetwork;
  final int positionMs;
  final int durationMs;
  final int lastPlayedAt;

  const MobileMediaItem({
    required this.name,
    required this.uri,
    required this.ext,
    required this.isAudio,
    this.isNetwork = false,
    this.positionMs = 0,
    this.durationMs = 0,
    this.lastPlayedAt = 0,
  });

  double get progress =>
      durationMs > 0 ? (positionMs / durationMs).clamp(0.0, 1.0) : 0.0;

  MobileMediaItem copyWith({
    int? positionMs,
    int? durationMs,
    int? lastPlayedAt,
  }) {
    return MobileMediaItem(
      name: name,
      uri: uri,
      ext: ext,
      isAudio: isAudio,
      isNetwork: isNetwork,
      positionMs: positionMs ?? this.positionMs,
      durationMs: durationMs ?? this.durationMs,
      lastPlayedAt: lastPlayedAt ?? this.lastPlayedAt,
    );
  }

  Map<String, dynamic> toJson() => {
        'name': name,
        'uri': uri,
        'ext': ext,
        'isAudio': isAudio,
        'isNetwork': isNetwork,
        'positionMs': positionMs,
        'durationMs': durationMs,
        'lastPlayedAt': lastPlayedAt,
      };

  factory MobileMediaItem.fromJson(Map<String, dynamic> json) {
    return MobileMediaItem(
      name: json['name'] as String? ?? 'Unknown',
      uri: json['uri'] as String? ?? '',
      ext: json['ext'] as String? ?? '',
      isAudio: json['isAudio'] as bool? ?? false,
      isNetwork: json['isNetwork'] as bool? ?? false,
      positionMs: json['positionMs'] as int? ?? 0,
      durationMs: json['durationMs'] as int? ?? 0,
      lastPlayedAt: json['lastPlayedAt'] as int? ?? 0,
    );
  }
}

String formatDuration(Duration d) {
  final total = d.inSeconds;
  final h = total ~/ 3600;
  final m = (total % 3600) ~/ 60;
  final s = total % 60;
  if (h > 0) {
    return '$h:${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  }
  return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
}
