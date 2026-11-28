import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  dailySet,
  dayKey,
  msUntilNextLocalMidnight,
  puzzleNumber as puzzleNumberFor,
} from './src/engine/daily';
import {
  emptyProgress,
  emptyStats,
  loadProgress,
  loadStats,
  recordDaily,
  recordEndless,
  saveProgress,
  saveStats,
  type DailyProgress,
  type Stats,
} from './src/state/storage';
import { defaultSettings, loadSettings, type Settings } from './src/state/settings';
import { theme } from './src/ui/theme';
import { SettingsProvider } from './src/ui/SettingsContext';
import { SettingsScreen } from './src/ui/SettingsScreen';
import { ReminderSync } from './src/ui/ReminderSync';
import { HomeScreen } from './src/ui/HomeScreen';
import { DailyScreen } from './src/ui/DailyScreen';
import { EndlessScreen } from './src/ui/EndlessScreen';
import { ResultsScreen } from './src/ui/ResultsScreen';
import { StatsScreen } from './src/ui/StatsScreen';
import { HowToPlay } from './src/ui/components/HowToPlay';
import { Tutorial } from './src/ui/components/Tutorial';

type Screen = 'home' | 'daily' | 'endless' | 'results' | 'stats' | 'settings';

export default function App() {
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>('home');
  const [showHowTo, setShowHowTo] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);

  const [today, setToday] = useState(() => dayKey());
  const [stats, setStats] = useState<Stats>(emptyStats);
  const [progress, setProgress] = useState<DailyProgress>(() => emptyProgress(dayKey()));
  const [initialSettings, setInitialSettings] = useState<Settings>(defaultSettings);

  // Bumped when the midnight timer fires without the date actually changing,
  // purely to re-arm the next timer.
  const [rollCheck, setRollCheck] = useState(0);

  const puzzles = useMemo(() => dailySet(today), [today]);
  const number = useMemo(() => puzzleNumberFor(), [today]);

  // Android's back button: menu screens return Home instead of closing the app.
  // Puzzle screens keep their own exits, which save progress first.
  useEffect(() => {
    if (screen !== 'stats' && screen !== 'settings' && screen !== 'results') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setScreen('home');
      return true;
    });
    return () => sub.remove();
  }, [screen]);

  /* Initial load ------------------------------------------------------- */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const key = dayKey();
      const [s, p, prefs] = await Promise.all([loadStats(), loadProgress(key), loadSettings()]);
      if (cancelled) return;
      setInitialSettings(prefs);
      setToday(key);
      setStats(s);
      setProgress(p);
      // New players learn by playing; the written rules stay under How to play.
      setShowTutorial(!s.seenIntro);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* Midnight rollover -------------------------------------------------- */
  const rollTo = useCallback((key: string) => {
    setToday(key);
    setScreen('home');
    void loadProgress(key).then(setProgress);
  }, []);

  useEffect(() => {
    // Case 1: the app was backgrounded across midnight.
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const key = dayKey();
      if (key !== today) rollTo(key);
    });
    return () => sub.remove();
  }, [today, rollTo]);

  useEffect(() => {
    // Case 2: the app is sitting in the foreground when midnight passes —
    // most likely on the Results screen, which invites the player to wait for
    // it. Without this timer no 'change' event ever arrives and the app keeps
    // serving yesterday's puzzle.
    const id = setTimeout(() => {
      const key = dayKey();
      if (key !== today) rollTo(key);
      else setRollCheck((n) => n + 1); // clock skew; just re-arm
    }, msUntilNextLocalMidnight() + 1500);
    return () => clearTimeout(id);
  }, [today, rollCheck, rollTo]);

  /* Actions ------------------------------------------------------------ */
  const persistProgress = useCallback((next: DailyProgress) => {
    setProgress(next);
    void saveProgress(next);
  }, []);

  const handleFinishDaily = useCallback(
    (final: DailyProgress) => {
      const next = recordDaily(stats, final.key, final.results);
      setStats(next);
      void saveStats(next);
      setScreen('results');
    },
    [stats],
  );

  const handleEndEndless = useCallback(
    (score: number) => {
      const next = recordEndless(stats, score);
      setStats(next);
      void saveStats(next);
    },
    [stats],
  );

  const handleCloseHowTo = useCallback(() => {
    setShowHowTo(false);
    if (!stats.seenIntro) {
      const next = { ...stats, seenIntro: true };
      setStats(next);
      void saveStats(next);
    }
  }, [stats]);

  const handleCloseTutorial = useCallback(() => {
    setShowTutorial(false);
    if (!stats.seenIntro) {
      const next = { ...stats, seenIntro: true };
      setStats(next);
      void saveStats(next);
    }
  }, [stats]);

  const handlePlayDaily = useCallback(() => {
    setScreen(progress.finished ? 'results' : 'daily');
  }, [progress.finished]);

  /* Render ------------------------------------------------------------- */
  if (!ready) {
    return (
      <View style={styles.loading}>
        <StatusBar style="light" />
        <ActivityIndicator color={theme.color.accent} />
      </View>
    );
  }

  return (
    <SafeAreaProvider style={styles.outer}>
      <SettingsProvider initial={initialSettings}>
        <View style={styles.root}>
          <StatusBar style="light" />
          <ReminderSync stats={stats} progress={progress} todayKey={today} />

          {screen === 'home' && (
            <HomeScreen
              puzzleNumber={number}
              todayKey={today}
              stats={stats}
              progress={progress}
              onPlayDaily={handlePlayDaily}
              onPlayEndless={() => setScreen('endless')}
              onStats={() => setScreen('stats')}
              onHowTo={() => setShowHowTo(true)}
              onSettings={() => setScreen('settings')}
            />
          )}

          {screen === 'daily' && (
            <DailyScreen
              puzzles={puzzles}
              progress={progress}
              onProgress={persistProgress}
              onFinish={handleFinishDaily}
              onExit={() => setScreen('home')}
            />
          )}

          {screen === 'endless' && (
            <EndlessScreen
              best={stats.endlessBest}
              onEnd={handleEndEndless}
              onExit={() => setScreen('home')}
            />
          )}

          {screen === 'results' && (
            <ResultsScreen
              puzzleNumber={number}
              puzzles={puzzles}
              todayKey={today}
              progress={progress}
              stats={stats}
              onStats={() => setScreen('stats')}
              onExit={() => setScreen('home')}
            />
          )}

          {screen === 'settings' && (
            <SettingsScreen onHowTo={() => setShowTutorial(true)} onExit={() => setScreen('home')} />
          )}

          {screen === 'stats' && (
            <StatsScreen stats={stats} todayKey={today} onExit={() => setScreen('home')} />
          )}

          <HowToPlay visible={showHowTo} onClose={handleCloseHowTo} />
          <Tutorial
            visible={showTutorial}
            onClose={handleCloseTutorial}
            onRules={() => {
              handleCloseTutorial();
              setShowHowTo(true);
            }}
            onPlay={() => {
              handleCloseTutorial();
              handlePlayDaily();
            }}
          />
        </View>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  // Fills the window behind the centred column on wide screens.
  outer: { flex: 1, backgroundColor: theme.color.bg },
  root: {
    flex: 1,
    backgroundColor: theme.color.bg,
    // Keep the phone-shaped column on tablets, foldables, Chromebooks and
    // desktop browsers instead of stretching tiles across a wide window.
    // Android 16 ignores the portrait lock on large screens, so this layout
    // is what those players see in landscape too.
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  loading: {
    flex: 1,
    backgroundColor: theme.color.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
