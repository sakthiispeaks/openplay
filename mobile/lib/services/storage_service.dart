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

  const AppThemePreset({
    required this.id,
    required this.name,
    required this.bg,
    required this.surface,
    required this.accent,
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

class StorageService {
  static const String _recentKey = 'openplay_mobile_recent_v1';
  static const String _themeKey = 'openplay_mobile_theme_v1';
  static const String _bookmarksKey = 'openplay_mobile_bookmarks_v1';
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

  static Future<String?> loadLastSeenVersion() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_lastSeenVersionKey);
  }

  static Future<void> saveLastSeenVersion(String version) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_lastSeenVersionKey, version);
  }
}
