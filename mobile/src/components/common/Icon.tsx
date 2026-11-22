import React from 'react';
import { Text, View, StyleSheet, TextStyle, ViewStyle } from 'react-native';

export type IconName =
  | 'home'
  | 'tasks'
  | 'calendar'
  | 'asta'
  | 'profile'
  | 'plus'
  | 'check'
  | 'check-circle'
  | 'circle'
  | 'search'
  | 'filter'
  | 'sort'
  | 'clock'
  | 'flame'
  | 'bell'
  | 'settings'
  | 'notes'
  | 'analytics'
  | 'refresh'
  | 'sparkles'
  | 'mic'
  | 'send'
  | 'close'
  | 'chevron-right'
  | 'chevron-left'
  | 'trash'
  | 'edit'
  | 'pin'
  | 'tag'
  | 'offline'
  | 'cloud'
  | 'sun'
  | 'moon'
  | 'eye'
  | 'eye-off';

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  style?: ViewStyle;
}

const GLYPH_MAP: Record<IconName, string> = {
  home: '⌂',
  tasks: '✓',
  calendar: '◷',
  asta: '✦',
  profile: '●',
  plus: '＋',
  check: '✓',
  'check-circle': '◉',
  circle: '○',
  search: '⌕',
  filter: '▼',
  sort: '⇅',
  clock: '⏱',
  flame: '⚡',
  bell: '♧',
  settings: '⚙',
  notes: '≡',
  analytics: '▦',
  refresh: '↻',
  sparkles: '✦',
  mic: '🎤',
  send: '➤',
  close: '✕',
  'chevron-right': '›',
  'chevron-left': '‹',
  trash: '🗑',
  edit: '✎',
  pin: '📌',
  tag: '🏷',
  offline: '⚡',
  cloud: '☁',
  sun: '☼',
  moon: '☾',
  eye: '◉',
  'eye-off': '⊙',
};

export const Icon: React.FC<IconProps> = ({ name, size = 18, color = '#FFFFFF', style }) => {
  if (name === 'calendar') {
    const line = Math.max(1, size * 0.075);
    return (
      <View style={[styles.container, { width: size, height: size }, style]}>
        <View style={{
          width: size * 0.76,
          height: size * 0.72,
          borderWidth: line,
          borderColor: color,
          borderRadius: size * 0.12,
          marginTop: size * 0.12,
        }}>
          <View style={{
            position: 'absolute',
            top: size * 0.2,
            left: 0,
            right: 0,
            borderTopWidth: line,
            borderColor: color,
          }} />
          <View style={{
            position: 'absolute',
            top: -size * 0.18,
            left: size * 0.16,
            width: size * 0.1,
            height: size * 0.27,
            borderRadius: size * 0.05,
            backgroundColor: color,
          }} />
          <View style={{
            position: 'absolute',
            top: -size * 0.18,
            right: size * 0.16,
            width: size * 0.1,
            height: size * 0.27,
            borderRadius: size * 0.05,
            backgroundColor: color,
          }} />
        </View>
      </View>
    );
  }

  if (name === 'profile') {
    const line = Math.max(1, size * 0.075);
    return (
      <View style={[styles.container, { width: size, height: size }, style]}>
        <View style={{
          position: 'absolute',
          top: size * 0.12,
          width: size * 0.28,
          height: size * 0.28,
          borderWidth: line,
          borderColor: color,
          borderRadius: size,
        }} />
        <View style={{
          position: 'absolute',
          bottom: size * 0.1,
          width: size * 0.64,
          height: size * 0.34,
          borderWidth: line,
          borderColor: color,
          borderTopLeftRadius: size * 0.42,
          borderTopRightRadius: size * 0.42,
          borderBottomWidth: 0,
        }} />
      </View>
    );
  }

  if (name === 'bell') {
    const line = Math.max(1, size * 0.075);
    return (
      <View style={[styles.container, { width: size, height: size }, style]}>
        <View style={{
          position: 'absolute',
          top: size * 0.14,
          width: size * 0.58,
          height: size * 0.58,
          borderWidth: line,
          borderColor: color,
          borderBottomWidth: 0,
          borderTopLeftRadius: size * 0.32,
          borderTopRightRadius: size * 0.32,
        }} />
        <View style={{
          position: 'absolute',
          top: size * 0.72,
          width: size * 0.82,
          borderTopWidth: line,
          borderColor: color,
        }} />
        <View style={{
          position: 'absolute',
          bottom: size * 0.08,
          width: size * 0.18,
          height: size * 0.12,
          borderRadius: size * 0.1,
          backgroundColor: color,
        }} />
      </View>
    );
  }

  if (name === 'eye' || name === 'eye-off') {
    const line = Math.max(1, size * 0.075);
    return (
      <View style={[styles.container, { width: size, height: size }, style]}>
        <View style={{
          width: size * 0.82,
          height: size * 0.52,
          borderWidth: line,
          borderColor: color,
          borderRadius: size,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          <View style={{
            width: size * 0.22,
            height: size * 0.22,
            borderWidth: line,
            borderColor: color,
            borderRadius: size,
            backgroundColor: name === 'eye' ? color : 'transparent',
          }} />
        </View>
        {name === 'eye-off' ? <View style={{
          position: 'absolute',
          width: size * 0.95,
          borderTopWidth: line * 1.2,
          borderColor: color,
          transform: [{ rotate: '-40deg' }],
        }} /> : null}
      </View>
    );
  }

  const glyph = GLYPH_MAP[name] || '•';

  return (
    <View style={[styles.container, { width: size, height: size }, style]}>
      <Text
        style={[
          styles.text,
          {
            fontSize: size * 0.88,
            color,
            lineHeight: size,
          },
        ]}
      >
        {glyph}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    textAlign: 'center',
    fontWeight: '700',
    includeFontPadding: false,
  },
});
