import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';
import 'package:screen_brightness/screen_brightness.dart';
import 'package:wakelock_plus/wakelock_plus.dart';
import '../models/media_item.dart';
import '../services/storage_service.dart';

class PlayerScreen extends StatefulWidget {
  final MobileMediaItem item;

  const PlayerScreen({super.key, required this.item});

  @override
  State<PlayerScreen> createState() => _PlayerScreenState();
}

class _PlayerScreenState extends State<PlayerScreen> {
  late final Player _player;
  late final VideoController _controller;

  bool _controlsVisible = true;
  bool _isLocked = false;
  bool _isBoosted2x = false;
  double _volumeBoost = 100; // 0% – 200% (libmpv native boost)
  double _brightness = 0.7;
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
    WakelockPlus.enable();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);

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
    await _player.open(Media(widget.item.uri));
    if (widget.item.positionMs > 3000 &&
        widget.item.positionMs < widget.item.durationMs - 5000) {
      await _player.seek(Duration(milliseconds: widget.item.positionMs));
      _showHud('Resumed at ${formatDuration(Duration(milliseconds: widget.item.positionMs))}');
    }
    _scheduleHideControls();
  }

  @override
  void dispose() {
    _saveProgress();
    _hideTimer?.cancel();
    _hudTimer?.cancel();
    _player.dispose();
    WakelockPlus.disable();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    super.dispose();
  }

  void _saveProgress() {
    final pos = _player.state.position.inMilliseconds;
    final dur = _player.state.duration.inMilliseconds;
    if (dur > 0 || widget.item.isNetwork) {
      StorageService.upsertRecent(
        widget.item.copyWith(positionMs: pos, durationMs: dur),
      );
    }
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
    if (details.localPosition.dx < width / 2) {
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

  void _showTrackSheet() {
    final audioTracks = _player.state.tracks.audio;
    final subTracks = _player.state.tracks.subtitle;

    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF1A1A1F),
      builder: (ctx) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          padding: const EdgeInsets.all(16),
          children: [
            const Text(
              'Audio Tracks',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
            ),
            const SizedBox(height: 6),
            ...audioTracks.map(
              (t) => ListTile(
                dense: true,
                title: Text(t.title ?? t.language ?? 'Track ${t.id}'),
                trailing: _player.state.track.audio == t
                    ? const Icon(Icons.check, color: Color(0xFFFF0033))
                    : null,
                onTap: () {
                  _player.setAudioTrack(t);
                  Navigator.pop(ctx);
                },
              ),
            ),
            const Divider(height: 24),
            const Text(
              'Subtitles',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
            ),
            const SizedBox(height: 6),
            ...subTracks.map(
              (t) => ListTile(
                dense: true,
                title: Text(t.id == 'no' ? 'Off' : (t.title ?? t.language ?? 'Sub ${t.id}')),
                trailing: _player.state.track.subtitle == t
                    ? const Icon(Icons.check, color: Color(0xFFFF0033))
                    : null,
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
              _player.setRate(1.0);
            },
            onVerticalDragUpdate: (d) => _handleVerticalDrag(d, width),
            child: Stack(
              fit: StackFit.expand,
              children: [
                Center(
                  child: Video(
                    controller: _controller,
                    fit: _fit,
                    controls: NoVideoControls,
                  ),
                ),

                if (widget.item.isAudio)
                  Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 112,
                          height: 112,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: const Color(0xFFFF0033).withValues(alpha: 0.16),
                            border: Border.all(color: const Color(0xFFFF0033), width: 2),
                          ),
                          child: const Icon(Icons.music_note, size: 52, color: Colors.white),
                        ),
                        const SizedBox(height: 16),
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 24),
                          child: Text(
                            widget.item.name,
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
                          // Top bar
                          Row(
                            children: [
                              IconButton(
                                icon: const Icon(Icons.arrow_back, color: Colors.white),
                                onPressed: () => Navigator.of(context).pop(),
                              ),
                              Expanded(
                                child: Text(
                                  widget.item.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                              IconButton(
                                icon: const Icon(Icons.subtitles_outlined, color: Colors.white),
                                tooltip: 'Audio & Subtitles',
                                onPressed: _showTrackSheet,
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

                          // Center play/seek controls
                          Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              IconButton(
                                iconSize: 36,
                                icon: const Icon(Icons.replay_10, color: Colors.white),
                                onPressed: () => _seekRelative(-10),
                              ),
                              const SizedBox(width: 24),
                              StreamBuilder<bool>(
                                stream: _player.stream.playing,
                                builder: (_, snap) {
                                  final playing = snap.data ?? _player.state.playing;
                                  return IconButton.filled(
                                    iconSize: 42,
                                    style: IconButton.styleFrom(
                                      backgroundColor: const Color(0xFFFF0033),
                                    ),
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
                              const SizedBox(width: 24),
                              IconButton(
                                iconSize: 36,
                                icon: const Icon(Icons.forward_10, color: Colors.white),
                                onPressed: () => _seekRelative(10),
                              ),
                            ],
                          ),

                          // Bottom seek bar
                          StreamBuilder<Duration>(
                            stream: _player.stream.position,
                            builder: (_, snap) {
                              final pos = snap.data ?? _player.state.position;
                              final dur = _player.state.duration;
                              final maxMs = dur.inMilliseconds > 0
                                  ? dur.inMilliseconds.toDouble()
                                  : 1.0;
                              final val = pos.inMilliseconds
                                  .toDouble()
                                  .clamp(0.0, maxMs);
                              return Padding(
                                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                                child: Row(
                                  children: [
                                    Text(
                                      formatDuration(pos),
                                      style: const TextStyle(color: Colors.white70, fontSize: 12),
                                    ),
                                    Expanded(
                                      child: Slider(
                                        activeColor: const Color(0xFFFF0033),
                                        inactiveColor: Colors.white24,
                                        min: 0,
                                        max: maxMs,
                                        value: val,
                                        onChanged: (ms) {
                                          _player.seek(Duration(milliseconds: ms.round()));
                                          _scheduleHideControls();
                                        },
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
