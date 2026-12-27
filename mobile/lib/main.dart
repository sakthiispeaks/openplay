import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:media_kit/media_kit.dart';
import 'screens/home_screen.dart';
import 'services/storage_service.dart';

const String kMobileAppVersion = '1.1.0';

final ValueNotifier<String> themeIdNotifier = ValueNotifier<String>('dark-red');
final ValueNotifier<int?> accentColorNotifier = ValueNotifier<int?>(null);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  MediaKit.ensureInitialized();
  themeIdNotifier.value = await StorageService.loadThemeId();
  accentColorNotifier.value = await StorageService.loadAccentColorValue();

  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.light,
      systemNavigationBarColor: Color(0xFF0F0F0F),
      systemNavigationBarIconBrightness: Brightness.light,
    ),
  );
  runApp(const OpenPlayMobileApp());
}

class OpenPlayMobileApp extends StatelessWidget {
  const OpenPlayMobileApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<String>(
      valueListenable: themeIdNotifier,
      builder: (_, themeId, __) {
        return ValueListenableBuilder<int?>(
          valueListenable: accentColorNotifier,
          builder: (_, accentVal, __) {
            final preset = kThemePresets.firstWhere(
              (t) => t.id == themeId,
              orElse: () => kThemePresets.first,
            );
            final accent = accentVal != null ? Color(accentVal) : preset.accent;
            final brightness = preset.isLight ? Brightness.light : Brightness.dark;

            return MaterialApp(
              title: 'OpenPlay',
              debugShowCheckedModeBanner: false,
              theme: ThemeData(
                useMaterial3: true,
                brightness: brightness,
                scaffoldBackgroundColor: preset.bg,
                colorScheme: preset.isLight
                    ? ColorScheme.light(
                        primary: accent,
                        secondary: accent,
                        surface: preset.surface,
                      )
                    : ColorScheme.dark(
                        primary: accent,
                        secondary: accent,
                        surface: preset.surface,
                      ),
                appBarTheme: AppBarTheme(
                  backgroundColor: preset.bg,
                  elevation: 0,
                  centerTitle: false,
                ),
              ),
              home: const HomeScreen(),
            );
          },
        );
      },
    );
  }
}
