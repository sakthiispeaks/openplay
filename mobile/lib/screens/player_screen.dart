import 'dart:async';
import 'dart:math' as math;
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';
import 'package:screen_brightness/screen_brightness.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:wakelock_plus/wakelock_plus.dart';
import '../models/media_item.dart';
import '../services/storage_service.dart';

class PlayerScreen extends StatefulWidget {
  final MobileMediaItem item;
  final List<MobileMediaItem> queue;

  const PlayerScreen({
    super.key,
    required this.item,
    this.queue = const [],
  });

  @override
  State<PlayerScreen> createState() => _PlayerScreenState();
}

class _PlayerScreenState extends State<PlayerScreen>
    with SingleTickerProviderStateMixin {
  late final Player _player;
  late final VideoController _controller;
  late final AnimationController _vizController;

  late List<MobileMediaItem> _queue;
  late int _queueIndex;
  MobileMediaItem get _currentItem => _queue[_queueIndex];

  bool _controlsVisible = true;
  bool _isLocked = false;
  bool _isBoosted2x = false;
  double _playbackRate = 1.0;
  double _volumeBoost = 100; // 0% – 200% (libmpv native boost)
  double _brightness = 0.7;
  int _subDelayMs = 0;
  int _audioDelayMs = 0;
  double _subFontSize = 32;
  Color _subColor = Colors.white;
  String _subFont = 'sans';
  double _subBgOpacity = 0.65;
  double _subBottomMargin = 24; // vertical offset (Bottom / Raised / High)
  String _repeatMode = 'off'; // 'off' | 'one' | 'all'
  bool _shuffle = false;
  final math.Random _rng = math.Random();
  String _eqPreset = 'Flat';
  List<double> _eqGains = List<double>.filled(10, 0);
  int _rotation = 0;
  bool _mirror = false;
  double _zoom = 1.0;
  double _videoBrightness = 0; // -100 to 100
  double _videoContrast = 0;   // -100 to 100
  double _videoSaturation = 0; // -100 to 100
  double? _preFadeVolume;
  int? _upNextSeconds;
  Timer? _upNextTimer;
  double _dragStartX = 0;
  int _dragStartPosMs = 0;

  String _buildEqAfString(List<double> gains) {
    final parts = <String>[];
    for (var i = 0; i < kEqBands.length; i++) {
      final g = gains[i];
      if (g.abs() < 0.1) continue;
      parts.add('equalizer=f=${kEqBands[i]}:width_type=o:w=1.5:g=${g.toStringAsFixed(1)}');
    }
    return parts.join(',');
  }

  String get _subFontFamily => _subFont == 'serif'
      ? 'serif'
      : _subFont == 'mono'
          ? 'monospace'
          : 'sans-serif';

  int? _loopAMs;
  int? _loopBMs;
  int? _sleepSecondsLeft;
  bool _sleepAtEnd = false;
  Timer? _sleepTimer;
  List<BookmarkItem> _bookmarks = [];
  StreamSubscription<Duration>? _posSub;
  StreamSubscription<bool>? _completedSub;
  StreamSubscription<bool>? _playingSub;

  BoxFit _fit = BoxFit.contain;
  String _fitLabel = 'Fit';
  String? _hudMessage;
  Timer? _hideTimer;
  Timer? _hudTimer;

  static const _fits = [
    (BoxFit.contain, 'Fit'),
    (BoxFit.cover, 'Fill'),
    (BoxFit.fill, 'Stretch'),
  ];
  int _fitIndex = 0;

  @override
  void initState() {
    super.initState();
    _queue = widget.queue.isNotEmpty ? [...widget.queue] : [widget.item];
    final idx = _queue.indexWhere((x) => x.uri == widget.item.uri);
    _queueIndex = idx >= 0 ? idx : 0;

    WakelockPlus.enable();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);

    _vizController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 850),
    );

    _player = Player(
      configuration: const PlayerConfiguration(
        title: 'OpenPlay',
      ),
    );
    _controller = VideoController(_player);
    _initPlayback();
  }

  Future<void> _initPlayback() async {
    try {
      _brightness = await ScreenBrightness().application;
    } catch (_) {
      _brightness = 0.7;
    }
    _bookmarks = await StorageService.loadBookmarks(widget.item.uri);

    _posSub = _player.stream.position.listen((pos) {
      if (_loopAMs != null &&
          _loopBMs != null &&
          _loopBMs! > _loopAMs! &&
          pos.inMilliseconds >= _loopBMs!) {
        _player.seek(Duration(milliseconds: _loopAMs!));
      }
    });

    _completedSub = _player.stream.completed.listen((done) {
      if (!done) return;
      if (_sleepAtEnd) {
        _sleepAtEnd = false;
        _player.pause();
        _showHud('Sleep timer ended');
      } else if (_repeatMode == 'one') {
        _player.seek(Duration.zero);
        _player.play();
      } else if (_shuffle && _queue.length > 1) {
        var next = _rng.nextInt(_queue.length);
        if (next == _queueIndex) next = (next + 1) % _queue.length;
        _playQueueIndex(next);
      } else if (_queueIndex < _queue.length - 1) {
        _startUpNextCountdown();
      } else if (_repeatMode == 'all' && _queue.isNotEmpty) {
        _playQueueIndex(0);
      }
    });

    _playingSub = _player.stream.playing.listen((playing) {
      if (playing && _currentItem.isAudio) {
        _vizController.repeat(reverse: true);
      } else {
        _vizController.stop();
      }
    });

    await _player.open(Media(_currentItem.uri));
    if (_rotation != 0) await _setMpvProperty('video-rotate', '$_rotation');
    if (_mirror) await _setMpvProperty('vf', 'hflip');
    if (_subDelayMs != 0) await _setMpvProperty('sub-delay', (_subDelayMs / 1000).toStringAsFixed(3));
    if (_audioDelayMs != 0) await _setMpvProperty('audio-delay', (_audioDelayMs / 1000).toStringAsFixed(3));
    final eqAf = _buildEqAfString(_eqGains);
    if (eqAf.isNotEmpty) await _setMpvProperty('af', eqAf);

    if (_currentItem.positionMs > 3000 &&
        _currentItem.positionMs < _currentItem.durationMs - 5000) {
      await _player.seek(Duration(milliseconds: _currentItem.positionMs));
      _showHud(
          'Resumed at ${formatDuration(Duration(milliseconds: _currentItem.positionMs))}');
    }
    _scheduleHideControls();
  }

  void _startUpNextCountdown() {
    _upNextTimer?.cancel();
    if (!mounted) return;
    setState(() => _upNextSeconds = 5);
    _upNextTimer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      if ((_upNextSeconds ?? 0) <= 1) {
        t.cancel();
        setState(() => _upNextSeconds = null);
        _playQueueIndex(_queueIndex + 1);
      } else {
        setState(() => _upNextSeconds = _upNextSeconds! - 1);
      }
    });
  }

  void _cancelUpNext() {
    _upNextTimer?.cancel();
    setState(() => _upNextSeconds = null);
  }

  Future<void> _stepFrame(bool forward) async {
    await _player.pause();
    final platform = _player.platform;
    if (platform is NativePlayer) {
      await platform.command([forward ? 'frame-step' : 'frame-back-step']);
    }
    _showHud(forward ? 'Frame +1' : 'Frame −1');
  }

  Future<void> _playQueueIndex(int idx) async {
    if (idx < 0 || idx >= _queue.length) return;
    _cancelUpNext();
    _saveProgress();
    setState(() {
      _queueIndex = idx;
      _loopAMs = null;
      _loopBMs = null;
    });
    _bookmarks = await StorageService.loadBookmarks(_currentItem.uri);
    final savedPrefs = await StorageService.loadPerVideoPrefs(_currentItem.uri);
    if (savedPrefs != null) {
      if (savedPrefs.fitIndex != null && savedPrefs.fitIndex! >= 0 && savedPrefs.fitIndex! < _fits.length) {
        _fitIndex = savedPrefs.fitIndex!;
        _fit = _fits[_fitIndex].$1;
        _fitLabel = _fits[_fitIndex].$2;
      }
      if (savedPrefs.zoom != null) _zoom = savedPrefs.zoom!;
      if (savedPrefs.rotation != null) _rotation = savedPrefs.rotation!;
      if (savedPrefs.mirror != null) _mirror = savedPrefs.mirror!;
      if (savedPrefs.subDelayMs != null) _subDelayMs = savedPrefs.subDelayMs!;
      if (savedPrefs.audioDelayMs != null) _audioDelayMs = savedPrefs.audioDelayMs!;
      if (savedPrefs.eqPreset != null && kEqPresets.containsKey(savedPrefs.eqPreset)) {
        _eqPreset = savedPrefs.eqPreset!;
        _eqGains = List<double>.from(kEqPresets[_eqPreset]!);
      }
    }
    await _player.open(Media(_currentItem.uri));
    _showHud('Playing ${idx + 1}/${_queue.length}: ${_currentItem.name}');
  }

  void _showMediaInfo() {
    final w = _player.state.width;
    final h = _player.state.height;
    final resText = (w != null && h != null && w > 0) ? '$w × $h' : '—';
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Media Info'),
        content: Text(
          'File: ${_currentItem.name}\n'
          'Format: ${_currentItem.ext.toUpperCase()}\n'
          'Type: ${_currentItem.isAudio ? "Audio" : "Video"}\n'
          'Resolution: $resText\n'
          'Engine: libmpv (Hardware Accelerated)\n'
          'Speed: ${_playbackRate}×\n'
          'Volume Boost: ${_volumeBoost.round()}%\n'
          'Audio Delay: ${_audioDelayMs}ms\n'
          'Subtitle Delay: ${_subDelayMs}ms\n'
          'EQ Preset: $_eqPreset\n'
          'Queue: ${_queueIndex + 1} / ${_queue.length}',
        ),
        actions: [
          FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
        ],
      ),
    );
  }

  Future<void> _searchOnlineSubtitles() async {
    final base = _currentItem.name
        .replaceAll(RegExp(r'\.[^.]+$'), '')
        .replaceAll(RegExp(r'[@._-]+'), ' ')
        .trim();
    final url = Uri.parse(
      'https://www.opensubtitles.org/en/search2/sublanguageid-all/moviename-${Uri.encodeComponent(base)}',
    );
    await launchUrl(url, mode: LaunchMode.externalApplication);
  }

  @override
  void dispose() {
    _saveProgress();
    _posSub?.cancel();
    _completedSub?.cancel();
    _playingSub?.cancel();
    _sleepTimer?.cancel();
    _upNextTimer?.cancel();
    _hideTimer?.cancel();
    _hudTimer?.cancel();
    _vizController.dispose();
    _player.dispose();
    WakelockPlus.disable();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    super.dispose();
  }

  Future<void> _setMpvProperty(String key, String value) async {
    final platform = _player.platform;
    if (platform is NativePlayer) {
      await platform.setProperty(key, value);
    }
  }

  void _saveProgress() {
    final pos = _player.state.position.inMilliseconds;
    final dur = _player.state.duration.inMilliseconds;
    if (dur > 0 || _currentItem.isNetwork) {
      StorageService.upsertRecent(
        _currentItem.copyWith(positionMs: pos, durationMs: dur),
      );
    }
    StorageService.savePerVideoPrefs(
      _currentItem.uri,
      PerVideoPrefs(
        fitIndex: _fitIndex,
        zoom: _zoom,
        rotation: _rotation,
        mirror: _mirror,
        subDelayMs: _subDelayMs,
        audioDelayMs: _audioDelayMs,
        eqPreset: _eqPreset,
      ),
    );
  }

  void _showHud(String text) {
    _hudTimer?.cancel();
    if (!mounted) return;
    setState(() => _hudMessage = text);
    _hudTimer = Timer(const Duration(milliseconds: 950), () {
      if (mounted) setState(() => _hudMessage = null);
    });
  }

  void _scheduleHideControls() {
    _hideTimer?.cancel();
    _hideTimer = Timer(const Duration(seconds: 3), () {
      if (mounted && _player.state.playing) {
        setState(() => _controlsVisible = false);
      }
    });
  }

  void _toggleControls() {
    setState(() => _controlsVisible = !_controlsVisible);
    if (_controlsVisible) _scheduleHideControls();
  }

  void _seekRelative(int seconds) {
    final current = _player.state.position;
    final dur = _player.state.duration;
    var target = current + Duration(seconds: seconds);
    if (target < Duration.zero) target = Duration.zero;
    if (dur > Duration.zero && target > dur) target = dur;
    _player.seek(target);
    _showHud(seconds > 0 ? '+${seconds}s' : '${seconds}s');
  }

  void _cycleAspect() {
    _fitIndex = (_fitIndex + 1) % _fits.length;
    setState(() {
      _fit = _fits[_fitIndex].$1;
      _fitLabel = _fits[_fitIndex].$2;
    });
    _showHud('Aspect: $_fitLabel');
  }

  void _handleVerticalDrag(DragUpdateDetails details, double width) {
    if (_isLocked) return;
    final delta = -details.delta.dy / 220;
    if (details.localPosition.dx < width * 0.5) {
      final next = (_brightness + delta).clamp(0.1, 1.0);
      _brightness = next;
      ScreenBrightness().setApplicationScreenBrightness(next);
      _showHud('Brightness ${(next * 100).round()}%');
    } else {
      final nextVol = (_volumeBoost + delta * 150).clamp(0.0, 200.0);
      _volumeBoost = nextVol;
      _player.setVolume(nextVol);
      _showHud('Volume ${nextVol.round()}%');
    }
  }

  Future<void> _loadExternalSubtitle() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['srt', 'ass', 'ssa', 'vtt', 'sub', 'smi'],
    );
    final pathStr = result?.files.singleOrNull?.path;
    if (pathStr == null) return;
    await _player.setSubtitleTrack(SubtitleTrack.uri(pathStr));
    _showHud('External subtitle loaded');
  }

  void _setSleepTimer(int? minutes, {bool atEnd = false}) {
    _sleepTimer?.cancel();
    if (_preFadeVolume != null) {
      _player.setVolume(_preFadeVolume!);
      _preFadeVolume = null;
    }
    setState(() {
      _sleepAtEnd = atEnd;
      _sleepSecondsLeft = minutes != null ? minutes * 60 : null;
    });
    if (minutes != null) {
      _showHud('Sleep timer: ${minutes}m');
      _sleepTimer = Timer.periodic(const Duration(seconds: 1), (t) {
        if (!mounted) {
          t.cancel();
          return;
        }
        final left = _sleepSecondsLeft ?? 0;
        if (left <= 1) {
          t.cancel();
          _player.pause();
          if (_preFadeVolume != null) {
            _player.setVolume(_preFadeVolume!);
            _preFadeVolume = null;
          }
          setState(() => _sleepSecondsLeft = null);
          _showHud('Sleep timer: Paused');
        } else {
          // Smooth 5-second volume fade-out before pausing
          if (left <= 5) {
            _preFadeVolume ??= _volumeBoost;
            final ratio = (left - 1) / 5.0;
            _player.setVolume((_preFadeVolume! * ratio).clamp(0.0, 200.0));
          }
          setState(() => _sleepSecondsLeft = left - 1);
        }
      });
    } else if (atEnd) {
      _showHud('Sleep at end of video');
    } else {
      _showHud('Sleep timer off');
    }
  }

  Future<void> _addBookmark() async {
    final posMs = _player.state.position.inMilliseconds;
    final next = BookmarkItem(
      id: DateTime.now().millisecondsSinceEpoch.toString(),
      positionMs: posMs,
      label: 'Bookmark ${_bookmarks.length + 1}',
    );
    final updated = [..._bookmarks, next]
      ..sort((a, b) => a.positionMs.compareTo(b.positionMs));
    setState(() => _bookmarks = updated);
    await StorageService.saveBookmarks(_currentItem.uri, updated);
    _showHud('Bookmarked ${formatDuration(Duration(milliseconds: posMs))}');
  }

  void _showStudioSheet() {
    final accent = Theme.of(context).colorScheme.primary;
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Theme.of(context).colorScheme.surface,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          return SafeArea(
            child: DraggableScrollableSheet(
              expand: false,
              initialChildSize: 0.65,
              maxChildSize: 0.9,
              builder: (_, scrollCtrl) => ListView(
                controller: scrollCtrl,
                padding: const EdgeInsets.all(16),
                children: [
                  const Text(
                    'OpenPlay Studio',
                    style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 14),

                  // Volume Boost 0-200%
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Volume Boost', style: TextStyle(fontWeight: FontWeight.w600)),
                      Text('${_volumeBoost.round()}%', style: TextStyle(color: _volumeBoost > 150 ? Colors.redAccent : _volumeBoost > 100 ? Colors.amber : accent)),
                    ],
                  ),
                  Slider(
                    min: 0,
                    max: 200,
                    value: _volumeBoost,
                    activeColor: _volumeBoost > 150 ? Colors.redAccent : _volumeBoost > 100 ? Colors.amber : accent,
                    onChanged: (v) {
                      setState(() => _volumeBoost = v);
                      setSheetState(() {});
                      _player.setVolume(v);
                    },
                  ),

                  // Speed
                  const Text('Playback Speed', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    children: [0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map((r) {
                      return ChoiceChip(
                        label: Text('${r}×'),
                        selected: (_playbackRate - r).abs() < 0.01,
                        onSelected: (_) {
                          setState(() => _playbackRate = r);
                          setSheetState(() {});
                          _player.setRate(r);
                        },
                      );
                    }).toList(),
                  ),

                  const Divider(height: 24),

                  // Audio Delay
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Audio Delay', style: TextStyle(fontWeight: FontWeight.w600)),
                      Text('${_audioDelayMs > 0 ? '+$_audioDelayMs' : _audioDelayMs} ms'),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () {
                            _audioDelayMs = (_audioDelayMs - 50).clamp(-2000, 2000);
                            _setMpvProperty('audio-delay', (_audioDelayMs / 1000).toStringAsFixed(3));
                            setSheetState(() {});
                          },
                          child: const Text('−50ms'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () {
                            _audioDelayMs = 0;
                            _setMpvProperty('audio-delay', '0');
                            setSheetState(() {});
                          },
                          child: const Text('Reset'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () {
                            _audioDelayMs = (_audioDelayMs + 50).clamp(-2000, 2000);
                            _setMpvProperty('audio-delay', (_audioDelayMs / 1000).toStringAsFixed(3));
                            setSheetState(() {});
                          },
                          child: const Text('+50ms'),
                        ),
                      ),
                    ],
                  ),

                  const Divider(height: 24),

                  // Subtitles Styling + Delay + External
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Subtitle Delay', style: TextStyle(fontWeight: FontWeight.w600)),
                      Text('${_subDelayMs > 0 ? '+$_subDelayMs' : _subDelayMs} ms'),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () {
                            _subDelayMs = (_subDelayMs - 50).clamp(-5000, 5000);
                            _setMpvProperty('sub-delay', (_subDelayMs / 1000).toStringAsFixed(3));
                            setSheetState(() {});
                          },
                          child: const Text('−50ms'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () {
                            _subDelayMs = 0;
                            _setMpvProperty('sub-delay', '0');
                            setSheetState(() {});
                          },
                          child: const Text('Reset'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () {
                            _subDelayMs = (_subDelayMs + 50).clamp(-5000, 5000);
                            _setMpvProperty('sub-delay', (_subDelayMs / 1000).toStringAsFixed(3));
                            setSheetState(() {});
                          },
                          child: const Text('+50ms'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  const Text('Subtitle Color & Size', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    children: [
                      ('White', Colors.white),
                      ('Yellow', const Color(0xFFFFE600)),
                      ('Cyan', const Color(0xFF38BDF8)),
                      ('Green', const Color(0xFF4ADE80)),
                    ].map((entry) {
                      return ChoiceChip(
                        label: Text(entry.$1),
                        selected: _subColor == entry.$2,
                        onSelected: (_) {
                          setState(() => _subColor = entry.$2);
                          setSheetState(() {});
                        },
                      );
                    }).toList(),
                  ),
                  Slider(
                    min: 20,
                    max: 52,
                    divisions: 8,
                    value: _subFontSize,
                    label: '${_subFontSize.round()}px',
                    onChanged: (v) {
                      setState(() => _subFontSize = v);
                      setSheetState(() {});
                    },
                  ),
                  const Text('Subtitle Font', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    children: [
                      ('Sans', 'sans'),
                      ('Serif', 'serif'),
                      ('Mono', 'mono'),
                    ].map((entry) {
                      return ChoiceChip(
                        label: Text(entry.$1),
                        selected: _subFont == entry.$2,
                        onSelected: (_) {
                          setState(() => _subFont = entry.$2);
                          setSheetState(() {});
                        },
                      );
                    }).toList(),
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Subtitle Background Opacity', style: TextStyle(fontSize: 12)),
                      Text('${(_subBgOpacity * 100).round()}%', style: const TextStyle(fontSize: 12)),
                    ],
                  ),
                  Slider(
                    min: 0,
                    max: 1,
                    value: _subBgOpacity,
                    onChanged: (v) {
                      setState(() => _subBgOpacity = v);
                      setSheetState(() {});
                    },
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Subtitle Position (Bottom Offset)', style: TextStyle(fontSize: 12)),
                      Text('${_subBottomMargin.round()}px', style: const TextStyle(fontSize: 12)),
                    ],
                  ),
                  Slider(
                    min: 12,
                    max: 140,
                    value: _subBottomMargin,
                    onChanged: (v) {
                      setState(() => _subBottomMargin = v);
                      setSheetState(() {});
                    },
                  ),
                  FilledButton.tonalIcon(
                    onPressed: () async {
                      Navigator.pop(ctx);
                      await _loadExternalSubtitle();
                    },
                    icon: const Icon(Icons.subtitles),
                    label: const Text('Load External Subtitle (.srt / .ass / .vtt)'),
                  ),
                  const SizedBox(height: 6),
                  OutlinedButton.icon(
                    onPressed: () {
                      Navigator.pop(ctx);
                      _searchOnlineSubtitles();
                    },
                    icon: const Icon(Icons.search),
                    label: const Text('Search Online Subtitles (OpenSubtitles)'),
                  ),

                  const Divider(height: 24),

                  // 10-Band Custom Audio EQ + Presets (via libmpv af)
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('10-Band Audio Equalizer', style: TextStyle(fontWeight: FontWeight.w600)),
                      TextButton(
                        onPressed: () {
                          _eqPreset = 'Flat';
                          _eqGains = List<double>.filled(10, 0);
                          _setMpvProperty('af', '');
                          setState(() {});
                          setSheetState(() {});
                        },
                        child: const Text('Reset'),
                      ),
                    ],
                  ),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: kEqPresets.entries.map((entry) {
                      return ChoiceChip(
                        label: Text(entry.key),
                        selected: _eqPreset == entry.key,
                        onSelected: (_) {
                          _eqPreset = entry.key;
                          _eqGains = List<double>.from(entry.value);
                          _setMpvProperty('af', _buildEqAfString(_eqGains));
                          setState(() {});
                          setSheetState(() {});
                          _showHud('EQ: ${entry.key}');
                        },
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 8),
                  SizedBox(
                    height: 148,
                    child: ListView.builder(
                      scrollDirection: Axis.horizontal,
                      itemCount: kEqBands.length,
                      itemBuilder: (_, idx) {
                        final freq = kEqBands[idx];
                        final label = freq >= 1000 ? '${freq ~/ 1000}k' : '$freq';
                        return SizedBox(
                          width: 44,
                          child: Column(
                            children: [
                              Text(
                                '${_eqGains[idx] >= 0 ? '+' : ''}${_eqGains[idx].round()}',
                                style: const TextStyle(fontSize: 10, color: Colors.white70),
                              ),
                              Expanded(
                                child: RotatedBox(
                                  quarterTurns: 3,
                                  child: Slider(
                                    min: -12,
                                    max: 12,
                                    value: _eqGains[idx],
                                    onChanged: (v) {
                                      _eqPreset = 'Custom';
                                      _eqGains[idx] = v;
                                      _setMpvProperty('af', _buildEqAfString(_eqGains));
                                      setSheetState(() {});
                                    },
                                  ),
                                ),
                              ),
                              Text(label, style: const TextStyle(fontSize: 10, color: Colors.white54)),
                            ],
                          ),
                        );
                      },
                    ),
                  ),

                  const Divider(height: 24),

                  // Video Adjustments (Rotation, Mirror, Zoom, Color)
                  const Text('Video Controls', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      OutlinedButton.icon(
                        icon: const Icon(Icons.rotate_right, size: 16),
                        label: Text('Rotate $_rotation°'),
                        onPressed: () {
                          _rotation = (_rotation + 90) % 360;
                          _setMpvProperty('video-rotate', '$_rotation');
                          setState(() {});
                          setSheetState(() {});
                        },
                      ),
                      OutlinedButton.icon(
                        icon: const Icon(Icons.flip, size: 16),
                        label: Text(_mirror ? 'Mirrored' : 'Mirror'),
                        onPressed: () {
                          _mirror = !_mirror;
                          _setMpvProperty('vf', _mirror ? 'hflip' : '');
                          setState(() {});
                          setSheetState(() {});
                        },
                      ),
                      OutlinedButton.icon(
                        icon: const Icon(Icons.zoom_in, size: 16),
                        label: Text('Zoom ${(_zoom * 100).round()}%'),
                        onPressed: () {
                          const zooms = [1.0, 1.15, 1.25, 1.33];
                          final nextIdx = (zooms.indexOf(_zoom) + 1) % zooms.length;
                          _zoom = zooms[nextIdx];
                          setState(() {});
                          setSheetState(() {});
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text('Brightness: ${_videoBrightness.round()}', style: const TextStyle(fontSize: 12)),
                  Slider(
                    min: -50,
                    max: 50,
                    value: _videoBrightness,
                    onChanged: (v) {
                      _videoBrightness = v;
                      _setMpvProperty('brightness', '${v.round()}');
                      setSheetState(() {});
                    },
                  ),
                  Text('Contrast: ${_videoContrast.round()}', style: const TextStyle(fontSize: 12)),
                  Slider(
                    min: -50,
                    max: 50,
                    value: _videoContrast,
                    onChanged: (v) {
                      _videoContrast = v;
                      _setMpvProperty('contrast', '${v.round()}');
                      setSheetState(() {});
                    },
                  ),
                  Text('Saturation: ${_videoSaturation.round()}', style: const TextStyle(fontSize: 12)),
                  Slider(
                    min: -50,
                    max: 50,
                    value: _videoSaturation,
                    onChanged: (v) {
                      _videoSaturation = v;
                      _setMpvProperty('saturation', '${v.round()}');
                      setSheetState(() {});
                    },
                  ),

                  const Divider(height: 24),

                  // A-B Loop
                  const Text('A–B Scene Loop', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () {
                            _loopAMs = _player.state.position.inMilliseconds;
                            _loopBMs = null;
                            _showHud('Loop A: ${formatDuration(Duration(milliseconds: _loopAMs!))}');
                            setSheetState(() {});
                          },
                          child: Text(_loopAMs == null
                              ? 'Set A'
                              : 'A: ${formatDuration(Duration(milliseconds: _loopAMs!))}'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () {
                            final now = _player.state.position.inMilliseconds;
                            if (_loopAMs != null && now > _loopAMs! + 500) {
                              _loopBMs = now;
                              _showHud('Loop B: ${formatDuration(Duration(milliseconds: now))}');
                              setSheetState(() {});
                            }
                          },
                          child: Text(_loopBMs == null
                              ? 'Set B'
                              : 'B: ${formatDuration(Duration(milliseconds: _loopBMs!))}'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      IconButton(
                        icon: const Icon(Icons.clear),
                        tooltip: 'Clear A-B Loop',
                        onPressed: () {
                          setState(() {
                            _loopAMs = null;
                            _loopBMs = null;
                          });
                          setSheetState(() {});
                        },
                      ),
                    ],
                  ),

                  const Divider(height: 24),

                  // Sleep Timer
                  const Text('Sleep Timer', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    children: [
                      ChoiceChip(
                        label: const Text('Off'),
                        selected: _sleepSecondsLeft == null && !_sleepAtEnd,
                        onSelected: (_) {
                          _setSleepTimer(null);
                          setSheetState(() {});
                        },
                      ),
                      ...[15, 30, 45, 60].map(
                        (m) => ChoiceChip(
                          label: Text('${m}m'),
                          selected: false,
                          onSelected: (_) {
                            _setSleepTimer(m);
                            setSheetState(() {});
                          },
                        ),
                      ),
                      ChoiceChip(
                        label: const Text('End'),
                        selected: _sleepAtEnd,
                        onSelected: (_) {
                          _setSleepTimer(null, atEnd: true);
                          setSheetState(() {});
                        },
                      ),
                    ],
                  ),

                  const Divider(height: 24),

                  // Bookmarks
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Scene Bookmarks', style: TextStyle(fontWeight: FontWeight.w600)),
                      TextButton.icon(
                        onPressed: () async {
                          await _addBookmark();
                          setSheetState(() {});
                        },
                        icon: const Icon(Icons.bookmark_add_outlined, size: 18),
                        label: const Text('Add'),
                      ),
                    ],
                  ),
                  if (_bookmarks.isEmpty)
                    const Text('No bookmarks saved for this video yet.',
                        style: TextStyle(color: Colors.white54, fontSize: 12))
                  else
                    ..._bookmarks.map(
                      (bm) => ListTile(
                        dense: true,
                        leading: Icon(Icons.bookmark, color: accent, size: 18),
                        title: Text(
                            '${bm.label} • ${formatDuration(Duration(milliseconds: bm.positionMs))}'),
                        onTap: () {
                          _player.seek(Duration(milliseconds: bm.positionMs));
                          Navigator.pop(ctx);
                        },
                        trailing: IconButton(
                          icon: const Icon(Icons.close, size: 16),
                          onPressed: () async {
                            final updated = _bookmarks.where((x) => x.id != bm.id).toList();
                            setState(() => _bookmarks = updated);
                            await StorageService.saveBookmarks(_currentItem.uri, updated);
                            setSheetState(() {});
                          },
                        ),
                      ),
                    ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  void _showTrackSheet() {
    final audioTracks = _player.state.tracks.audio;
    final subTracks = _player.state.tracks.subtitle;
    final accent = Theme.of(context).colorScheme.primary;

    showModalBottomSheet(
      context: context,
      backgroundColor: Theme.of(context).colorScheme.surface,
      builder: (ctx) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          padding: const EdgeInsets.all(16),
          children: [
            const Text('Audio Tracks', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
            const SizedBox(height: 6),
            ...audioTracks.map(
              (t) => ListTile(
                dense: true,
                title: Text(t.title ?? t.language ?? 'Track ${t.id}'),
                trailing: _player.state.track.audio == t ? Icon(Icons.check, color: accent) : null,
                onTap: () {
                  _player.setAudioTrack(t);
                  Navigator.pop(ctx);
                },
              ),
            ),
            const Divider(height: 24),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Subtitles', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                TextButton(
                  onPressed: () async {
                    Navigator.pop(ctx);
                    await _loadExternalSubtitle();
                  },
                  child: const Text('Load File…'),
                ),
              ],
            ),
            ...subTracks.map(
              (t) => ListTile(
                dense: true,
                title: Text(t.id == 'no' ? 'Off' : (t.title ?? t.language ?? 'Sub ${t.id}')),
                trailing: _player.state.track.subtitle == t ? Icon(Icons.check, color: accent) : null,
                onTap: () {
                  _player.setSubtitleTrack(t);
                  Navigator.pop(ctx);
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final accent = Theme.of(context).colorScheme.primary;

    return Scaffold(
      backgroundColor: Colors.black,
      body: LayoutBuilder(
        builder: (context, constraints) {
          final width = constraints.maxWidth;
          return GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: _toggleControls,
            onDoubleTapDown: (details) {
              if (_isLocked) return;
              if (details.localPosition.dx < width * 0.42) {
                _seekRelative(-10);
              } else if (details.localPosition.dx > width * 0.58) {
                _seekRelative(10);
              } else {
                _player.playOrPause();
              }
            },
            onLongPressStart: (_) {
              if (_isLocked) return;
              setState(() => _isBoosted2x = true);
              _player.setRate(2.0);
              _showHud('2× Speed');
            },
            onLongPressEnd: (_) {
              if (!_isBoosted2x) return;
              setState(() => _isBoosted2x = false);
              _player.setRate(_playbackRate);
            },
            onVerticalDragUpdate: (d) => _handleVerticalDrag(d, width),
            onHorizontalDragStart: (d) {
              if (_isLocked) return;
              _dragStartX = d.localPosition.dx;
              _dragStartPosMs = _player.state.position.inMilliseconds;
            },
            onHorizontalDragUpdate: (d) {
              if (_isLocked) return;
              final durMs = _player.state.duration.inMilliseconds;
              if (durMs <= 0) return;
              final deltaSec = ((d.localPosition.dx - _dragStartX) / width) * 90;
              final targetMs = (_dragStartPosMs + (deltaSec * 1000).round()).clamp(0, durMs);
              _showHud('Seek ${formatDuration(Duration(milliseconds: targetMs))}');
            },
            onHorizontalDragEnd: (d) {
              if (_isLocked) return;
              final durMs = _player.state.duration.inMilliseconds;
              if (durMs <= 0) return;
              final deltaSec = ((d.localPosition.dx - _dragStartX) / width) * 90;
              final targetMs = (_dragStartPosMs + (deltaSec * 1000).round()).clamp(0, durMs);
              _player.seek(Duration(milliseconds: targetMs));
            },
            child: Stack(
              fit: StackFit.expand,
              children: [
                Center(
                  child: Transform.scale(
                    scale: _zoom,
                    child: Video(
                      controller: _controller,
                      fit: _fit,
                      controls: NoVideoControls,
                      subtitleViewConfiguration: SubtitleViewConfiguration(
                        padding: EdgeInsets.fromLTRB(24, 24, 24, _subBottomMargin),
                        style: TextStyle(
                          fontSize: _subFontSize,
                          color: _subColor,
                          fontFamily: _subFontFamily,
                          fontWeight: FontWeight.w600,
                          backgroundColor: Colors.black.withValues(alpha: _subBgOpacity),
                        ),
                      ),
                    ),
                  ),
                ),

                if (_currentItem.isAudio)
                  Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 112,
                          height: 112,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: accent.withValues(alpha: 0.16),
                            border: Border.all(color: accent, width: 2),
                          ),
                          child: const Icon(Icons.music_note, size: 52, color: Colors.white),
                        ),
                        const SizedBox(height: 18),
                        AnimatedBuilder(
                          animation: _vizController,
                          builder: (_, __) => Row(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: List.generate(14, (i) {
                              final wave = ((_vizController.value + i * 0.13) % 1.0);
                              final barH = 10.0 + (wave > 0.5 ? 1 - wave : wave) * 56.0;
                              return Container(
                                width: 5,
                                height: barH,
                                margin: const EdgeInsets.symmetric(horizontal: 2.5),
                                decoration: BoxDecoration(
                                  color: accent,
                                  borderRadius: BorderRadius.circular(99),
                                ),
                              );
                            }),
                          ),
                        ),
                        const SizedBox(height: 16),
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 24),
                          child: Text(
                            _currentItem.name,
                            textAlign: TextAlign.center,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  ),

                // Top-center non-blinking HUD pill
                if (_hudMessage != null)
                  Positioned(
                    top: 38,
                    left: 0,
                    right: 0,
                    child: Center(
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.72),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          _hudMessage!,
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w600,
                            fontSize: 13,
                          ),
                        ),
                      ),
                    ),
                  ),

                // Lock overlay
                if (_isLocked && _controlsVisible)
                  Positioned(
                    left: 20,
                    top: 0,
                    bottom: 0,
                    child: Center(
                      child: IconButton.filled(
                        style: IconButton.styleFrom(
                          backgroundColor: Colors.black.withValues(alpha: 0.65),
                        ),
                        icon: const Icon(Icons.lock_open, color: Colors.white),
                        onPressed: () {
                          setState(() => _isLocked = false);
                          _showHud('Unlocked');
                        },
                      ),
                    ),
                  ),

                // Player controls
                if (!_isLocked && _controlsVisible)
                  Container(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Colors.black.withValues(alpha: 0.68),
                          Colors.transparent,
                          Colors.transparent,
                          Colors.black.withValues(alpha: 0.8),
                        ],
                      ),
                    ),
                    child: SafeArea(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: [
                              IconButton(
                                icon: const Icon(Icons.arrow_back, color: Colors.white),
                                onPressed: () => Navigator.of(context).pop(),
                              ),
                              Expanded(
                                child: Text(
                                  _currentItem.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                              IconButton(
                                icon: const Icon(Icons.info_outline, color: Colors.white),
                                tooltip: 'Media Info',
                                onPressed: _showMediaInfo,
                              ),
                              if (_sleepSecondsLeft != null)
                                Padding(
                                  padding: const EdgeInsets.only(right: 4),
                                  child: Chip(
                                    label: Text(
                                      formatDuration(Duration(seconds: _sleepSecondsLeft!)),
                                      style: const TextStyle(fontSize: 11),
                                    ),
                                    visualDensity: VisualDensity.compact,
                                  ),
                                ),
                              IconButton(
                                icon: const Icon(Icons.subtitles_outlined, color: Colors.white),
                                tooltip: 'Audio & Subtitles',
                                onPressed: _showTrackSheet,
                              ),
                              IconButton(
                                icon: const Icon(Icons.tune, color: Colors.white),
                                tooltip: 'Studio Tools',
                                onPressed: _showStudioSheet,
                              ),
                              IconButton(
                                icon: const Icon(Icons.aspect_ratio, color: Colors.white),
                                tooltip: 'Aspect Ratio',
                                onPressed: _cycleAspect,
                              ),
                              IconButton(
                                icon: const Icon(Icons.lock_outline, color: Colors.white),
                                tooltip: 'Lock Controls',
                                onPressed: () {
                                  setState(() => _isLocked = true);
                                  _showHud('Locked');
                                },
                              ),
                            ],
                          ),

                          Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              if (_queue.length > 1)
                                IconButton(
                                  iconSize: 30,
                                  icon: const Icon(Icons.skip_previous, color: Colors.white),
                                  onPressed: _queueIndex > 0
                                      ? () => _playQueueIndex(_queueIndex - 1)
                                      : null,
                                ),
                              IconButton(
                                iconSize: 26,
                                tooltip: 'Previous Frame',
                                icon: const Icon(Icons.chevron_left, color: Colors.white70),
                                onPressed: () => _stepFrame(false),
                              ),
                              IconButton(
                                iconSize: 36,
                                icon: const Icon(Icons.replay_10, color: Colors.white),
                                onPressed: () => _seekRelative(-10),
                              ),
                              const SizedBox(width: 12),
                              StreamBuilder<bool>(
                                stream: _player.stream.playing,
                                builder: (_, snap) {
                                  final playing = snap.data ?? _player.state.playing;
                                  return IconButton.filled(
                                    iconSize: 42,
                                    style: IconButton.styleFrom(backgroundColor: accent),
                                    icon: Icon(
                                      playing ? Icons.pause : Icons.play_arrow,
                                      color: Colors.white,
                                    ),
                                    onPressed: () {
                                      _player.playOrPause();
                                      _scheduleHideControls();
                                    },
                                  );
                                },
                              ),
                              const SizedBox(width: 12),
                              IconButton(
                                iconSize: 36,
                                icon: const Icon(Icons.forward_10, color: Colors.white),
                                onPressed: () => _seekRelative(10),
                              ),
                              IconButton(
                                iconSize: 26,
                                tooltip: 'Next Frame',
                                icon: const Icon(Icons.chevron_right, color: Colors.white70),
                                onPressed: () => _stepFrame(true),
                              ),
                              if (_queue.length > 1)
                                IconButton(
                                  iconSize: 30,
                                  icon: const Icon(Icons.skip_next, color: Colors.white),
                                  onPressed: _queueIndex < _queue.length - 1
                                      ? () => _playQueueIndex(_queueIndex + 1)
                                      : null,
                                ),
                            ],
                          ),

                          StreamBuilder<Duration>(
                            stream: _player.stream.position,
                            builder: (_, snap) {
                              final pos = snap.data ?? _player.state.position;
                              final dur = _player.state.duration;
                              final maxMs = dur.inMilliseconds > 0
                                  ? dur.inMilliseconds.toDouble()
                                  : 1.0;
                              final val = pos.inMilliseconds.toDouble().clamp(0.0, maxMs);
                              return Padding(
                                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                                child: Row(
                                  children: [
                                    Text(
                                      formatDuration(pos),
                                      style: const TextStyle(color: Colors.white70, fontSize: 12),
                                    ),
                                    Expanded(
                                      child: LayoutBuilder(
                                        builder: (_, barConstraints) => Stack(
                                          alignment: Alignment.centerLeft,
                                          children: [
                                            Slider(
                                              activeColor: accent,
                                              inactiveColor: Colors.white24,
                                              min: 0,
                                              max: maxMs,
                                              value: val,
                                              onChanged: (ms) {
                                                _player.seek(Duration(milliseconds: ms.round()));
                                                _scheduleHideControls();
                                              },
                                            ),
                                            ..._bookmarks.map((bm) {
                                              if (dur.inMilliseconds <= 0) return const SizedBox.shrink();
                                              final frac = (bm.positionMs / dur.inMilliseconds).clamp(0.0, 1.0);
                                              return Positioned(
                                                left: frac * (barConstraints.maxWidth - 24) + 12,
                                                top: 8,
                                                child: Container(
                                                  width: 6,
                                                  height: 6,
                                                  decoration: const BoxDecoration(
                                                    color: Color(0xFFF59E0B),
                                                    shape: BoxShape.circle,
                                                  ),
                                                ),
                                              );
                                            }),
                                          ],
                                        ),
                                      ),
                                    ),
                                    Text(
                                      formatDuration(dur),
                                      style: const TextStyle(color: Colors.white70, fontSize: 12),
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                          // Quick bar: Skip Intro (+85s), Repeat, Shuffle
                          Padding(
                            padding: const EdgeInsets.fromLTRB(12, 0, 12, 6),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                              children: [
                                TextButton.icon(
                                  onPressed: () {
                                    _seekRelative(85);
                                    _showHud('Skipped Intro (+85s)');
                                  },
                                  icon: const Icon(Icons.fast_forward, size: 16, color: Colors.white70),
                                  label: const Text(
                                    'Skip Intro +85s',
                                    style: TextStyle(color: Colors.white70, fontSize: 12),
                                  ),
                                ),
                                IconButton(
                                  iconSize: 20,
                                  tooltip: 'Repeat: $_repeatMode',
                                  icon: Icon(
                                    _repeatMode == 'one' ? Icons.repeat_one : Icons.repeat,
                                    color: _repeatMode == 'off' ? Colors.white54 : accent,
                                  ),
                                  onPressed: () {
                                    setState(() {
                                      _repeatMode = _repeatMode == 'off'
                                          ? 'all'
                                          : _repeatMode == 'all'
                                              ? 'one'
                                              : 'off';
                                    });
                                    _showHud('Repeat: ${_repeatMode.toUpperCase()}');
                                  },
                                ),
                                IconButton(
                                  iconSize: 20,
                                  tooltip: _shuffle ? 'Shuffle On' : 'Shuffle Off',
                                  icon: Icon(
                                    Icons.shuffle,
                                    color: _shuffle ? accent : Colors.white54,
                                  ),
                                  onPressed: () {
                                    setState(() => _shuffle = !_shuffle);
                                    _showHud(_shuffle ? 'Shuffle On' : 'Shuffle Off');
                                  },
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                // YouTube-style Up Next 5s end-screen countdown card
                if (_upNextSeconds != null && _queueIndex < _queue.length - 1)
                  Positioned(
                    right: 16,
                    bottom: 64,
                    child: Container(
                      width: 240,
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF16161C).withValues(alpha: 0.94),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: Colors.white24),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            'Up Next in ${_upNextSeconds}s',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: Colors.white70,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            _queue[_queueIndex + 1].name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                          ),
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              Expanded(
                                child: FilledButton(
                                  onPressed: () => _playQueueIndex(_queueIndex + 1),
                                  child: const Text('Play Now'),
                                ),
                              ),
                              const SizedBox(width: 8),
                              TextButton(
                                onPressed: _cancelUpNext,
                                child: const Text('Cancel'),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}
