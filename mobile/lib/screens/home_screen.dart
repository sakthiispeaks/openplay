import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;
import 'package:url_launcher/url_launcher.dart';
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
  }

  Future<void> _loadRecent() async {
    final items = await StorageService.loadRecent();
    if (mounted) setState(() => _recent = items);
  }

  Future<void> _openMediaFile() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: MediaFormats.allMediaExtensions,
    );
    final file = result?.files.singleOrNull;
    if (file?.path == null) return;
    final pathStr = file!.path!;
    final ext = p.extension(pathStr).replaceFirst('.', '').toLowerCase();
    final item = MobileMediaItem(
      name: p.basename(pathStr),
      uri: pathStr,
      ext: ext,
      isAudio: MediaFormats.isAudio(ext),
    );
    await _launchPlayer(item);
  }

  Future<void> _showOpenUrlDialog() async {
    final controller = TextEditingController();
    final url = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF1A1A1F),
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

  Future<void> _launchPlayer(MobileMediaItem item) async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => PlayerScreen(item: item)),
    );
    await _loadRecent();
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _search.trim().isEmpty
        ? _recent
        : _recent
            .where((x) => x.name.toLowerCase().contains(_search.toLowerCase()))
            .toList();

    return Scaffold(
      appBar: AppBar(
        title: const Row(
          children: [
            Icon(Icons.play_circle_filled, color: Color(0xFFFF0033), size: 28),
            SizedBox(width: 8),
            Text(
              'OpenPlay',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 20),
            ),
          ],
        ),
        actions: [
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
                  fillColor: const Color(0xFF1A1A1F),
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
                                color: const Color(0xFF1A1A1F),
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
                                        color: const Color(0xFFFF0033),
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
                                        color: const Color(0xFFFF0033),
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
