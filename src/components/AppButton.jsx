import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import AppText from './AppText';
import { colors, radius } from '../theme';

export default function AppButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  icon,
  style,
}) {
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        pressed && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size={20} color={colors.surfaceWhite} />
      ) : icon ? (
        <View style={styles.iconRow}>
          {icon}
          <AppText variant="button">{title}</AppText>
        </View>
      ) : (
        <AppText variant="button">{title}</AppText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 50,
    width: '100%',
    borderRadius: radius.lg,
    backgroundColor: colors.primaryNavy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: colors.primaryNavyDark },
  disabled: { opacity: 0.6 },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
