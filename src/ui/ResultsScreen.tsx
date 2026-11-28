import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from './haptics';

import { theme } from './theme';
import { Button } from './components/Button';
import { buildShareCard, buildShareText, formatTime, slotEmoji } from '../share';
import { shareResult } from '../shareResult';
import { imageShareLabel, shareImage } from '../shareImage';
import { ShareCard } from './components/ShareCard';
import { msUntilNextLocalMidnight } from '../engine/daily';
import type { DailyProgress, Stats } from '../state/storage';
import { effectiveStreak, shieldNewsToday } from '../state/storage';
import { useSettings } from './SettingsContext';
import { SolutionsSheet } from './components/SolutionsSheet';
import type { Puzzle } from '../engine/puzzle';

interface Props {
  puzzleNumber: number;
  todayKey: string;
  /** Today's five puzzles, for the solutions sheet. */
  puzzles: Puzzle[];
  progress: DailyProgress;
  stats: Stats;
  onStats: () => void;
  onExit: () => void;
}

function countdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function ResultsScreen({ puzzleNumber, todayKey, puzzles, progress, stats, onStats, onExit }: Props) {
  const insets = useSafeAreaInsets();
  const [untilTomorrow, setUntilTomorrow] = useState(() => msUntilNextLocalMidnight());
  const [shareLabel, setShareLabel] = useState<string | null>(null);
  const [imageLabel, setImageLabel] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const cardRef = useRef<View>(null);
  const { settings } = useSettings();
  const [showSolutions, setShowSolutions] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setUntilTomorrow(msUntilNextLocalMidnight()), 1000);
    return () => clearInterval(id);
  }, []);

  const solved = progress.results.filter((r) => r?.status === 'solved').length;
  // "At par" means the green square: par moves, no hints.
  const atPar = progress.results.filter((r) => slotEmoji(r) === '🟩').length;
  const streak = effectiveStreak(stats, todayKey);
  const shieldNews = shieldNewsToday(stats, todayKey);
  const shieldLine = shieldNews.saved
    ? shieldNews.earned
      ? 'Your shield covered yesterday, and you earned a new one.'
      : 'Your shield covered yesterday. Streak saved.'
    : shieldNews.earned
      ? 'Streak shield earned. It covers one missed day.'
      : null;

  const handleShare = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const message = buildShareText({
      puzzleNumber,
      results: progress.results,
      elapsedMs: progress.elapsedMs,
      streak,
      showTime: settings.showTimer,
      palette: settings.highContrast ? 'contrast' : 'standard',
    });
    void shareResult(message).then((outcome) => {
      const label =
        outcome === 'copied' ? 'Copied' : outcome === 'failed' ? 'Couldn’t share' : null;
      if (label) {
        setShareLabel(label);
        AccessibilityInfo.announceForAccessibility(label);
      }
    });
  }, [progress.elapsedMs, progress.results, puzzleNumber, settings.showTimer, settings.highContrast, streak]);

  const palette = settings.highContrast ? 'contrast' : 'standard';
  const card = useMemo(
    () =>
      buildShareCard({
        puzzleNumber,
        results: progress.results,
        elapsedMs: progress.elapsedMs,
        streak,
        showTime: settings.showTimer,
        palette,
      }),
    [palette, progress.elapsedMs, progress.results, puzzleNumber, settings.showTimer, streak],
  );
  const defaultImageLabel = useMemo(() => imageShareLabel(), []);

  const handleShareImage = useCallback(() => {
    if (imageBusy) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setImageBusy(true);
    void shareImage({ view: cardRef, card, filename: `sumday-${puzzleNumber}.png` })
      .then((outcome) => {
        const label = outcome === 'saved' ? 'Image saved' : outcome === 'failed' ? 'Couldn’t share' : null;
        if (label) {
          setImageLabel(label);
          AccessibilityInfo.announceForAccessibility(label);
        }
      })
      .finally(() => setImageBusy(false));
  }, [card, imageBusy, puzzleNumber]);

  // The confirmation reads on the button itself, then reverts.
  useEffect(() => {
    if (shareLabel === null) return;
    const id = setTimeout(() => setShareLabel(null), 2200);
    return () => clearTimeout(id);
  }, [shareLabel]);

  useEffect(() => {
    if (imageLabel === null) return;
    const id = setTimeout(() => setImageLabel(null), 2200);
    return () => clearTimeout(id);
  }, [imageLabel]);

  const headline =
    atPar === 5
      ? 'Flawless'
      : solved === 5
        ? 'Clean sweep'
        : solved >= 3
          ? 'Nicely done'
          : solved > 0
            ? 'On the board'
            : 'Tomorrow, then';

  return (
    <View
      style={[
        styles.wrap,
        { paddingTop: insets.top + theme.space(10), paddingBottom: insets.bottom + theme.space(4) },
      ]}
    >
      <Animated.Text entering={FadeInDown.duration(400)} style={styles.headline}>
        {headline}
      </Animated.Text>
      <Animated.Text entering={FadeInDown.delay(60).duration(400)} style={styles.sub}>
        Sumday No. {puzzleNumber}
      </Animated.Text>

      <Animated.View entering={FadeIn.delay(200).duration(500)} style={styles.grid}>
        {progress.results.map((r, i) => (
          <Animated.Text
            key={i}
            entering={FadeInDown.delay(250 + i * 80).duration(360)}
            style={styles.square}
          >
            {slotEmoji(r, settings.highContrast ? 'contrast' : 'standard')}
          </Animated.Text>
        ))}
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(620).duration(400)} style={styles.statRow}>
        <Stat value={`${solved}/5`} label="solved" />
        <Stat value={String(atPar)} label="at par" />
        {settings.showTimer ? <Stat value={formatTime(progress.elapsedMs)} label="time" /> : null}
        <Stat value={String(streak)} label="streak" accent={streak > 0} />
      </Animated.View>

      {shieldLine ? (
        <Animated.View
          entering={FadeInDown.delay(680).duration(400)}
          style={styles.shieldBanner}
          accessible
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.shieldText}>🛡 {shieldLine}</Text>
        </Animated.View>
      ) : null}

      <View style={styles.spacer} />

      <Animated.View entering={FadeInDown.delay(720).duration(400)}>
        <Text style={styles.nextLabel}>NEXT PUZZLE IN</Text>
        <Text style={styles.nextTime}>{countdown(untilTomorrow)}</Text>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(800).duration(400)} style={styles.actions}>
        <View style={styles.pair}>
          <Button
            label={shareLabel ?? 'Share text'}
            variant="primary"
            onPress={handleShare}
            style={styles.shareBtn}
          />
          <Button
            label={imageLabel ?? defaultImageLabel}
            onPress={handleShareImage}
            disabled={imageBusy}
            style={styles.shareBtn}
          />
        </View>
        <View style={styles.pair}>
          <Button label="Solutions" onPress={() => setShowSolutions(true)} style={styles.half} />
          <Button label="Statistics" onPress={onStats} style={styles.half} />
        </View>
        <Button label="Back" variant="ghost" onPress={onExit} />
      </Animated.View>

      {Platform.OS !== 'web' ? (
        // Laid out off screen so it can be captured; web draws the same card on a canvas.
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.offscreen}
        >
          <ShareCard ref={cardRef} card={card} />
        </View>
      ) : null}

      <SolutionsSheet
        visible={showSolutions}
        puzzles={puzzles}
        results={progress.results}
        onClose={() => setShowSolutions(false)}
      />
    </View>
  );
}

function Stat({ value, label, accent }: { value: string; label: string; accent?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, accent && styles.statAccent]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: theme.space(6), alignItems: 'center' },
  headline: {
    color: theme.color.text,
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  sub: {
    color: theme.color.textFaint,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 2,
    marginTop: theme.space(2),
  },
  grid: { flexDirection: 'row', marginTop: theme.space(9), gap: theme.space(2) },
  square: { fontSize: 34 },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
    marginTop: theme.space(9),
    paddingHorizontal: theme.space(2),
  },
  stat: { alignItems: 'center', flex: 1 },
  statValue: {
    color: theme.color.text,
    fontSize: 22,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  statAccent: { color: theme.color.gold },
  statLabel: {
    color: theme.color.textFaint,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: 4,
  },
  shieldBanner: {
    alignSelf: 'stretch',
    marginTop: theme.space(6),
    paddingVertical: theme.space(3),
    paddingHorizontal: theme.space(4),
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.gold,
    backgroundColor: 'rgba(255,198,75,0.08)',
  },
  shieldText: { color: theme.color.gold, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  spacer: { flex: 1, minHeight: theme.space(6) },
  nextLabel: {
    color: theme.color.textFaint,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 3,
    textAlign: 'center',
  },
  nextTime: {
    color: theme.color.textDim,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 1,
    textAlign: 'center',
    marginTop: theme.space(1),
    fontVariant: ['tabular-nums'],
  },
  actions: { alignSelf: 'stretch', gap: theme.space(3), marginTop: theme.space(8) },
  pair: { flexDirection: 'row', gap: theme.space(3) },
  half: { flex: 1, justifyContent: 'center' },
  shareBtn: { flex: 1, justifyContent: 'center', paddingHorizontal: theme.space(3) },
  offscreen: { position: 'absolute', left: -10000, top: 0 },
});
