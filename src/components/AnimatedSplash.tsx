import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

/**
 * Animated in-app splash (Variant C).
 *
 * Seamlessly continues the native splash composition — navy background,
 * giant ح watermark centred behind, white Hazir lockup in front — then
 * animates: watermark gentle pulse/glow, lockup fade+scale in, loading
 * dots. Exits with a fade once the app is `ready` (session/theme loaded)
 * and the minimum display time has elapsed; a hard timeout guarantees it
 * never hangs even if the session check fails.
 */

const MIN_DISPLAY_MS = 1200;
const HARD_TIMEOUT_MS = 4000;
const EXIT_MS = 350;

interface AnimatedSplashProps {
  /** True once session/theme/language initial load has settled. */
  ready: boolean;
  onFinish: () => void;
}

export function AnimatedSplash({ ready, onFinish }: AnimatedSplashProps) {
  const { width } = useWindowDimensions();
  const [minElapsed, setMinElapsed] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const finishedRef = useRef(false);

  const watermarkPulse = useRef(new Animated.Value(0)).current;
  const lockupIn = useRef(new Animated.Value(0)).current;
  const exitAnim = useRef(new Animated.Value(0)).current;
  const dotAnims = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    });
    const minTimer = setTimeout(() => setMinElapsed(true), MIN_DISPLAY_MS);
    const hardTimer = setTimeout(() => {
      if (!finishedRef.current) {
        finishedRef.current = true;
        onFinish();
      }
    }, HARD_TIMEOUT_MS);
    return () => {
      mounted = false;
      clearTimeout(minTimer);
      clearTimeout(hardTimer);
    };
    // onFinish is stable from the parent (useCallback / setState wrapper).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    Animated.timing(lockupIn, {
      toValue: 1,
      duration: reduceMotion ? 0 : 600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    if (reduceMotion) return;

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(watermarkPulse, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(watermarkPulse, {
          toValue: 0,
          duration: 1600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    pulse.start();

    const dots = dotAnims.map((anim, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(index * 160),
          Animated.timing(anim, {
            toValue: 1,
            duration: 320,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0,
            duration: 320,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.delay(320),
        ]),
      ),
    );
    dots.forEach((dot) => dot.start());

    return () => {
      pulse.stop();
      dots.forEach((dot) => dot.stop());
    };
  }, [dotAnims, lockupIn, reduceMotion, watermarkPulse]);

  useEffect(() => {
    if (!ready || !minElapsed || finishedRef.current) return;
    finishedRef.current = true;
    Animated.timing(exitAnim, {
      toValue: 1,
      duration: reduceMotion ? 0 : EXIT_MS,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => onFinish());
  }, [exitAnim, minElapsed, onFinish, ready, reduceMotion]);

  const watermarkSize = width * 0.8;
  const lockupWidth = width * 0.62;

  return (
    <Animated.View
      style={[
        styles.root,
        {
          opacity: exitAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 0],
          }),
          transform: [
            {
              scale: exitAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [1, 1.04],
              }),
            },
          ],
        },
      ]}
    >
      <StatusBar barStyle="light-content" />
      <View style={[styles.glow, styles.glowTop]} />
      <View style={[styles.glow, styles.glowBottom]} />
      <Animated.Image
        source={require('../../assets/hazir-mark.png')}
        resizeMode="contain"
        style={{
          position: 'absolute',
          width: watermarkSize,
          height: watermarkSize,
          opacity: watermarkPulse.interpolate({
            inputRange: [0, 1],
            outputRange: [0.16, 0.26],
          }),
          transform: [
            {
              scale: watermarkPulse.interpolate({
                inputRange: [0, 1],
                outputRange: [1, 1.04],
              }),
            },
          ],
        }}
      />
      <Animated.Image
        source={require('../../assets/brand/hazir-logo-full-white.png')}
        resizeMode="contain"
        style={{
          width: lockupWidth,
          height: lockupWidth * (404 / 992),
          opacity: lockupIn,
          transform: [
            {
              scale: lockupIn.interpolate({
                inputRange: [0, 1],
                outputRange: [0.92, 1],
              }),
            },
            {
              translateY: lockupIn.interpolate({
                inputRange: [0, 1],
                outputRange: [12, 0],
              }),
            },
          ],
        }}
      />
      <View style={styles.dotsRow}>
        {dotAnims.map((anim, index) => (
          <Animated.View
            key={index}
            style={[
              styles.dot,
              {
                opacity: anim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.25, 1],
                }),
                transform: [
                  {
                    scale: anim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 1.35],
                    }),
                  },
                ],
              },
            ]}
          />
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#07162B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glow: {
    position: 'absolute',
    width: 420,
    height: 420,
    borderRadius: 210,
    backgroundColor: 'rgba(56, 132, 216, 0.05)',
  },
  glowTop: {
    top: -180,
    alignSelf: 'center',
  },
  glowBottom: {
    bottom: -220,
    alignSelf: 'center',
    backgroundColor: 'rgba(20, 184, 166, 0.03)',
  },
  dotsRow: {
    position: 'absolute',
    bottom: 72,
    flexDirection: 'row',
    gap: 10,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#7DD3FC',
  },
});
