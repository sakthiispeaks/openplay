import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/media_item.dart';

class StorageService {
  static const String _recentKey = 'openplay_mobile_recent_v1';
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
}
