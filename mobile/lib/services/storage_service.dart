import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/media_item.dart';

class AppThemePreset {
  final String id;
  final String name;
  final Color bg;
  final Color surface;
  final Color accent;
  final bool isLight;

  const AppThemePreset({
    required this.id,
    required this.name,
    required this.bg,
    required this.surface,
    required this.accent,
    this.isLight = false,
  });
}

const List<AppThemePreset> kThemePresets = [
  AppThemePreset(
    id: 'dark-red',
    name: 'Dark Red',
    bg: Color(0xFF0F0F0F),
    surface: Color(0xFF1A1A1F),
    accent: Color(0xFFFF0033),
  ),
  AppThemePreset(
    id: 'oled',
    name: 'OLED Black',
    bg: Color(0xFF000000),
    surface: Color(0xFF121216),
    accent: Color(0xFFF1F1F1),
  ),
  AppThemePreset(
    id: 'light',
    name: 'Light',
    bg: Color(0xFFF9F9F9),
    surface: Color(0xFFFFFFFF),
    accent: Color(0xFFFF0033),
    isLight: true,
  ),
  AppThemePreset(
    id: 'midnight',
    name: 'Midnight',
    bg: Color(0xFF0B1220),
    surface: Color(0xFF141E33),
    accent: Color(0xFF38BDF8),
  ),
  AppThemePreset(
    id: 'amber',
    name: 'Amber',
    bg: Color(0xFF141210),
    surface: Color(0xFF211C16),
    accent: Color(0xFFF59E0B),
  ),
];

const List<Color> kAccentSwatches = [
  Color(0xFFFF0033),
  Color(0xFFF43F5E),
  Color(0xFFF97316),
  Color(0xFFF59E0B),
  Color(0xFF10B981),
  Color(0xFF06B6D4),
  Color(0xFF38BDF8),
  Color(0xFF6366F1),
  Color(0xFFA855F7),
  Color(0xFFF1F1F1),
];

const List<int> kEqBands = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

const Map<String, List<double>> kEqPresets = {
  'Flat': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [7, 6, 4, 2, 0, 0, 0, 1, 2, 2],
  'Vocal Clarity': [-2, -2, -1, 1, 4, 5, 4, 2, 0, -1],
  'Cinema': [4, 3, 1, 0, -1, 1, 3, 4, 4, 3],
  'Treble Boost': [-1, 0, 0, 0, 1, 2, 4, 6, 7, 6],
  'Night Mode': [-4, -3, -1, 1, 3, 3, 1, -1, -3, -4],
};

class BookmarkItem {
  final String id;
  final int positionMs;
  final String label;

  const BookmarkItem({
    required this.id,
    required this.positionMs,
    required this.label,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'positionMs': positionMs,
        'label': label,
      };

  factory BookmarkItem.fromJson(Map<String, dynamic> json) => BookmarkItem(
        id: json['id'] as String? ?? '',
        positionMs: json['positionMs'] as int? ?? 0,
        label: json['label'] as String? ?? 'Bookmark',
      );
}

class PerVideoPrefs {
  final int? fitIndex;
  final double? zoom;
  final int? rotation;
  final bool? mirror;
  final int? subDelayMs;
  final int? audioDelayMs;
  final String? eqPreset;

  const PerVideoPrefs({
    this.fitIndex,
    this.zoom,
    this.rotation,
    this.mirror,
    this.subDelayMs,
    this.audioDelayMs,
    this.eqPreset,
  });

  Map<String, dynamic> toJson() => {
        if (fitIndex != null) 'fitIndex': fitIndex,
        if (zoom != null) 'zoom': zoom,
        if (rotation != null) 'rotation': rotation,
        if (mirror != null) 'mirror': mirror,
        if (subDelayMs != null) 'subDelayMs': subDelayMs,
        if (audioDelayMs != null) 'audioDelayMs': audioDelayMs,
        if (eqPreset != null) 'eqPreset': eqPreset,
      };

  factory PerVideoPrefs.fromJson(Map<String, dynamic> json) => PerVideoPrefs(
        fitIndex: json['fitIndex'] as int?,
        zoom: (json['zoom'] as num?)?.toDouble(),
        rotation: json['rotation'] as int?,
        mirror: json['mirror'] as bool?,
        subDelayMs: json['subDelayMs'] as int?,
        audioDelayMs: json['audioDelayMs'] as int?,
        eqPreset: json['eqPreset'] as String?,
      );
}

class StorageService {
  static const String _recentKey = 'openplay_mobile_recent_v1';
  static const String _themeKey = 'openplay_mobile_theme_v1';
  static const String _accentKey = 'openplay_mobile_accent_v1';
  static const String _bookmarksKey = 'openplay_mobile_bookmarks_v1';
  static const String _videoPrefsKey = 'openplay_mobile_video_prefs_v1';
  static const String _favoritesKey = 'openplay_mobile_favorites_v1';
  static const String _lastSeenVersionKey = 'openplay_mobile_last_seen_version';
  static const int _maxRecent = 25;

  static Future<List<MobileMediaItem>> loadRecent() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_recentKey);
      if (raw == null || raw.isEmpty) return [];
      final decoded = jsonDecode(raw) as List<dynamic>;
      return decoded
          .map((e) => MobileMediaItem.fromJson(e as Map<String, dynamic>))
          .where((item) => item.uri.isNotEmpty)
          .toList();
    } catch (_) {
      return [];
    }
  }

  static Future<void> upsertRecent(MobileMediaItem item) async {
    try {
      final list = await loadRecent();
      list.removeWhere((x) => x.uri == item.uri);
      list.insert(
        0,
        item.copyWith(lastPlayedAt: DateTime.now().millisecondsSinceEpoch),
      );
      final trimmed = list.take(_maxRecent).map((e) => e.toJson()).toList();
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_recentKey, jsonEncode(trimmed));
    } catch (_) {
      // ignore storage errors
    }
  }

  static Future<void> clearRecent() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_recentKey);
  }

  static Future<String> loadThemeId() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_themeKey) ?? 'dark-red';
  }

  static Future<void> saveThemeId(String id) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_themeKey, id);
  }

  static Future<int?> loadAccentColorValue() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getInt(_accentKey);
  }

  static Future<void> saveAccentColorValue(int? value) async {
    final prefs = await SharedPreferences.getInstance();
    if (value == null) {
      await prefs.remove(_accentKey);
    } else {
      await prefs.setInt(_accentKey, value);
    }
  }

  static Future<List<BookmarkItem>> loadBookmarks(String uri) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_bookmarksKey);
      if (raw == null || raw.isEmpty) return [];
      final map = jsonDecode(raw) as Map<String, dynamic>;
      final list = map[uri] as List<dynamic>? ?? [];
      return list
          .map((e) => BookmarkItem.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (_) {
      return [];
    }
  }

  static Future<void> saveBookmarks(String uri, List<BookmarkItem> items) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_bookmarksKey);
      final map = raw != null && raw.isNotEmpty
          ? (jsonDecode(raw) as Map<String, dynamic>)
          : <String, dynamic>{};
      map[uri] = items.map((e) => e.toJson()).toList();
      await prefs.setString(_bookmarksKey, jsonEncode(map));
    } catch (_) {
      // ignore storage errors
    }
  }

  static Future<PerVideoPrefs?> loadPerVideoPrefs(String uri) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_videoPrefsKey);
      if (raw == null || raw.isEmpty) return null;
      final map = jsonDecode(raw) as Map<String, dynamic>;
      final entry = map[uri];
      if (entry is Map<String, dynamic>) {
        return PerVideoPrefs.fromJson(entry);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  static Future<void> savePerVideoPrefs(String uri, PerVideoPrefs value) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_videoPrefsKey);
      final map = raw != null && raw.isNotEmpty
          ? (jsonDecode(raw) as Map<String, dynamic>)
          : <String, dynamic>{};
      map[uri] = value.toJson();
      await prefs.setString(_videoPrefsKey, jsonEncode(map));
    } catch (_) {
      // ignore storage errors
    }
  }

  static Future<String?> loadLastSeenVersion() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_lastSeenVersionKey);
  }

  static Future<void> saveLastSeenVersion(String version) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_lastSeenVersionKey, version);
  }

  static Future<Set<String>> loadFavorites() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final list = prefs.getStringList(_favoritesKey) ?? const [];
      return list.toSet();
    } catch (_) {
      return {};
    }
  }

  static Future<void> saveFavorites(Set<String> uris) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList(_favoritesKey, uris.toList());
    } catch (_) {
      // ignore storage errors
    }
  }
}
