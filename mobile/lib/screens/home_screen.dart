import 'dart:convert';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;
import 'package:url_launcher/url_launcher.dart';
import '../main.dart';
import '../models/media_item.dart';
import '../services/storage_service.dart';
import 'player_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<MobileMediaItem> _recent = [];
  String _search = '';

  @override
  void initState() {
    super.initState();
    _loadRecent();
    Future.delayed(const Duration(milliseconds: 1200), _checkStartupDialogs);
  }

  Future<void> _loadRecent() async {
    final items = await StorageService.loadRecent();
    if (mounted) setState(() => _recent = items);
  }

  int _compareVersions(String a, String b) {
    final pa = a.split('.').map((e) => int.tryParse(e) ?? 0).toList();
    final pb = b.split('.').map((e) => int.tryParse(e) ?? 0).toList();
    final len = pa.length > pb.length ? pa.length : pb.length;
    for (var i = 0; i < len; i++) {
      final diff = (i < pa.length ? pa[i] : 0) - (i < pb.length ? pb[i] : 0);
      if (diff != 0) return diff;
    }
    return 0;
  }

  Future<void> _checkStartupDialogs() async {
    if (!mounted) return;
    final lastSeen = await StorageService.loadLastSeenVersion();
    if (lastSeen != kMobileAppVersion) {
      await StorageService.saveLastSeenVersion(kMobileAppVersion);
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text("What's New in OpenPlay v$kMobileAppVersion"),
          content: const Text(
            '• External subtitles (.srt, .ass, .vtt, .sub)\n'
            '• Subtitle delay (±50ms), size & color picker\n'
            '• Audio delay (±50ms) & 0%–200% Volume Boost\n'
            '• Playback speed (0.5×–2.0×) & A–B Scene Loop\n'
            '• Sleep Timer & persistent Scene Bookmarks\n'
            '• Animated Audio Visualizer & custom themes\n'
            '• Open Network Stream URL & update checker',
          ),
          actions: [
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Got it'),
            ),
          ],
        ),
      );
      return;
    }
    await _checkForUpdates(silent: true);
  }

  Future<void> _checkForUpdates({bool silent = false}) async {
    const releasesUrl = 'https://github.com/sakthiispeaks/openplay/releases';
    try {
      final client = HttpClient();
      final req = await client.getUrl(
        Uri.parse('https://api.github.com/repos/sakthiispeaks/openplay/releases'),
      );
      req.headers.set('User-Agent', 'OpenPlay-Mobile/$kMobileAppVersion');
      final res = await req.close();
      if (res.statusCode != 200) throw Exception('HTTP ${res.statusCode}');
      final body = await res.transform(utf8.decoder).join();
      final list = jsonDecode(body) as List<dynamic>;
      client.close();

      Map<String, dynamic>? latestMobile;
      for (final item in list) {
        final m = item as Map<String, dynamic>;
        final tag = (m['tag_name'] as String? ?? '');
        if (tag.startsWith('mobile-v')) {
          latestMobile = m;
          break;
        }
      }

      if (latestMobile == null) {
        if (!silent && mounted) _showInfo('Up to date', 'OpenPlay v$kMobileAppVersion is the latest version.');
        return;
      }

      final tag = latestMobile['tag_name'] as String? ?? '';
      final ver = tag.replaceFirst('mobile-v', '');
      final url = latestMobile['html_url'] as String? ?? releasesUrl;

      if (_compareVersions(ver, kMobileAppVersion) > 0 && mounted) {
        await showDialog<void>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Update Available'),
            content: Text(
              'OpenPlay Mobile v$ver is available!\n\nYou are using v$kMobileAppVersion. Open the GitHub release page to download the latest APK / IPA.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(),
                child: const Text('Later'),
              ),
              FilledButton(
                onPressed: () {
                  Navigator.of(ctx).pop();
                  launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
                },
                child: const Text('Download'),
              ),
            ],
          ),
        );
      } else if (!silent && mounted) {
        _showInfo('You\'re up to date!', 'OpenPlay Mobile v$kMobileAppVersion is the latest version.');
      }
    } catch (_) {
      if (!silent && mounted) {
        _showInfo('Update Check Failed', 'Could not reach GitHub right now.');
      }
    }
  }

  void _showInfo(String title, String message) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  void _showThemePicker() {
    showModalBottomSheet(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Customise OpenPlay',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: kThemePresets.map((preset) {
                  final active = themeIdNotifier.value == preset.id;
                  return ChoiceChip(
                    selected: active,
                    label: Text(preset.name),
                    avatar: CircleAvatar(backgroundColor: preset.accent, radius: 7),
                    onSelected: (_) async {
                      themeIdNotifier.value = preset.id;
                      await StorageService.saveThemeId(preset.id);
                      if (ctx.mounted) Navigator.pop(ctx);
                    },
                  );
                }).toList(),
              ),
              const SizedBox(height: 12),
              const Text(
                'Version $kMobileAppVersion • MIT License',
                style: TextStyle(fontSize: 11.5, color: Colors.white54),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openMediaFile() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowMultiple: true,
      allowedExtensions: MediaFormats.allMediaExtensions,
    );
    final files = result?.files.where((f) => f.path != null).toList() ?? [];
    if (files.isEmpty) return;
    final items = files.map((f) {
      final pathStr = f.path!;
      final ext = p.extension(pathStr).replaceFirst('.', '').toLowerCase();
      return MobileMediaItem(
        name: p.basename(pathStr),
        uri: pathStr,
        ext: ext,
        isAudio: MediaFormats.isAudio(ext),
      );
    }).toList();
    await _launchPlayer(items.first, queue: items);
  }

  Future<void> _showOpenUrlDialog() async {
    final controller = TextEditingController();
    final url = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Open Network Stream'),
        content: TextField(
          controller: controller,
          autofocus: true,
          keyboardType: TextInputType.url,
          decoration: const InputDecoration(
            hintText: 'https://example.com/video.m3u8',
            border: OutlineInputBorder(),
          ),
          onSubmitted: (v) => Navigator.of(ctx).pop(v.trim()),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(controller.text.trim()),
            child: const Text('Play Stream'),
          ),
        ],
      ),
    );
    if (url == null || url.isEmpty) return;
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter a valid http:// or https:// URL')),
      );
      return;
    }
    final uri = Uri.tryParse(url);
    final seg = (uri?.pathSegments.isNotEmpty ?? false)
        ? uri!.pathSegments.last
        : (uri?.host ?? 'Network Stream');
    final ext = p.extension(seg).replaceFirst('.', '').toLowerCase();
    await _launchPlayer(
      MobileMediaItem(
        name: seg,
        uri: url,
        ext: ext.isEmpty ? 'stream' : ext,
        isAudio: MediaFormats.isAudio(ext),
        isNetwork: true,
      ),
    );
  }

  Future<void> _launchPlayer(MobileMediaItem item, {List<MobileMediaItem>? queue}) async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => PlayerScreen(
          item: item,
          queue: queue ?? [item],
        ),
      ),
    );
    await _loadRecent();
  }

  @override
  Widget build(BuildContext context) {
    final accent = Theme.of(context).colorScheme.primary;
    final surface = Theme.of(context).colorScheme.surface;
    final filtered = _search.trim().isEmpty
        ? _recent
        : _recent
            .where((x) => x.name.toLowerCase().contains(_search.toLowerCase()))
            .toList();

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            Icon(Icons.play_circle_filled, color: accent, size: 28),
            const SizedBox(width: 8),
            const Text(
              'OpenPlay',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 20),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.system_update_alt),
            tooltip: 'Check for Updates',
            onPressed: () => _checkForUpdates(silent: false),
          ),
          IconButton(
            icon: const Icon(Icons.palette_outlined),
            tooltip: 'Customise Theme',
            onPressed: _showThemePicker,
          ),
          IconButton(
            icon: const Icon(Icons.coffee_outlined, color: Color(0xFFFFE24A)),
            tooltip: 'Buy me a coffee',
            onPressed: () => launchUrl(
              Uri.parse('https://buymeacoffee.com/sakthiispeaks'),
              mode: LaunchMode.externalApplication,
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: _openMediaFile,
                      icon: const Icon(Icons.folder_open),
                      label: const Text('Open Media'),
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _showOpenUrlDialog,
                      icon: const Icon(Icons.public),
                      label: const Text('Open Stream'),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              TextField(
                onChanged: (v) => setState(() => _search = v),
                decoration: InputDecoration(
                  hintText: 'Search Continue Watching…',
                  prefixIcon: const Icon(Icons.search, size: 20),
                  filled: true,
                  fillColor: surface,
                  contentPadding: const EdgeInsets.symmetric(vertical: 0),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: BorderSide.none,
                  ),
                ),
              ),
              const SizedBox(height: 18),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'CONTINUE WATCHING',
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.8,
                      color: Colors.white54,
                    ),
                  ),
                  if (_recent.isNotEmpty)
                    TextButton(
                      onPressed: () async {
                        await StorageService.clearRecent();
                        await _loadRecent();
                      },
                      child: const Text('Clear'),
                    ),
                ],
              ),
              const SizedBox(height: 4),
              Expanded(
                child: filtered.isEmpty
                    ? Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.movie_outlined,
                              size: 56,
                              color: Colors.white.withValues(alpha: 0.2),
                            ),
                            const SizedBox(height: 12),
                            const Text(
                              'Tap Open Media to play MKV, MP4, AVI,\nMOV, FLAC, MP3 & more',
                              textAlign: TextAlign.center,
                              style: TextStyle(color: Colors.white54),
                            ),
                          ],
                        ),
                      )
                    : ListView.separated(
                        itemCount: filtered.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (_, idx) {
                          final item = filtered[idx];
                          return InkWell(
                            borderRadius: BorderRadius.circular(12),
                            onTap: () => _launchPlayer(item),
                            child: Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: surface,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: Colors.white.withValues(alpha: 0.08),
                                ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Icon(
                                        item.isNetwork
                                            ? Icons.wifi_tethering
                                            : item.isAudio
                                                ? Icons.music_note
                                                : Icons.video_file,
                                        color: accent,
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Text(
                                          item.name,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Text(
                                        item.ext.toUpperCase(),
                                        style: const TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.w700,
                                          color: Colors.white54,
                                        ),
                                      ),
                                    ],
                                  ),
                                  if (item.durationMs > 0) ...[
                                    const SizedBox(height: 8),
                                    ClipRRect(
                                      borderRadius: BorderRadius.circular(99),
                                      child: LinearProgressIndicator(
                                        value: item.progress,
                                        minHeight: 3,
                                        backgroundColor: Colors.white12,
                                        color: accent,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      '${formatDuration(Duration(milliseconds: item.positionMs))} / ${formatDuration(Duration(milliseconds: item.durationMs))}',
                                      style: const TextStyle(
                                        fontSize: 11,
                                        color: Colors.white54,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
