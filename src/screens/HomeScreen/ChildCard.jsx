import React from 'react';
import { StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import AppText from '../../components/AppText';
import Card from '../../components/Card';
import StatusBadge from '../../components/StatusBadge';
import { useLanguage } from '../../context/LanguageContext';
import { avatarColors, colors, fonts } from '../../theme';

export default function ChildCard({ child, index, onPress }) {
  const { t } = useLanguage();
  const avatar = avatarColors[index % avatarColors.length];
  const initial = child.name ? child.name[0].toUpperCase() : 'C';

  return (
    <Card onPress={onPress} style={styles.card}>
      <View style={[styles.avatar, { backgroundColor: avatar.background }]}>
        <AppText color={avatar.color} style={styles.initial}>
          {initial}
        </AppText>
      </View>
      <View style={styles.info}>
        <AppText variant="heading2" numberOfLines={1}>
          {child.name}
        </AppText>
        <AppText variant="bodySmall" style={styles.roll}>
          {t('rollNo')} {child.rollNo}
        </AppText>
        <StatusBadge
          label="Bus Service Active"
          tone="success"
          style={styles.badge}
        />
      </View>
      <MaterialIcons name="chevron-right" size={22} color={colors.textMuted} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    fontFamily: fonts.bold,
    fontSize: 20,
  },
  info: {
    flex: 1,
    marginLeft: 14,
    marginRight: 8,
  },
  roll: {
    fontSize: 12,
    marginTop: 4,
  },
  badge: {
    marginTop: 6,
    borderRadius: 10,
  },
});
