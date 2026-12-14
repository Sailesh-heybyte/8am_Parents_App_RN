import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  ActivityIndicator,
  Animated,
  AppState,
  Pressable,
  RefreshControl,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import AppText from '../../components/AppText';
import Card from '../../components/Card';
import StatusBadge from '../../components/StatusBadge';
import MarkAbsentSheet from '../../components/MarkAbsentSheet';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useSnackbar } from '../../context/SnackbarContext';
import { getMe } from '../../api/authApi';
import { getChildren } from '../../api/childrenApi';
import {
  hasNotificationPermission,
  prepareNotifications,
  requestNotificationPermission,
} from '../../native/notifications';
import { getParentName, saveParentName } from '../../native/storage';
import { getErrorMessage } from '../../utils/errors';
import { colors, fonts, radius } from '../../theme';
import ChildCard from './ChildCard';
import ChildPickerSheet from '../../components/ChildPickerSheet';
import HomeHeader from './HomeHeader';
import HomeTopBar from './HomeTopBar';
import ActionCard from './ActionCard';

function Separator() {
  return <View style={styles.separator} />;
}

export default function HomeScreen({ navigation }) {
  const { signOut } = useAuth();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [name, setName] = useState('');
  const [children, setChildren] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [absentChild, setAbsentChild] = useState(null);
  const [showNotificationBanner, setShowNotificationBanner] = useState(false);
  const [enablingNotifications, setEnablingNotifications] = useState(false);
  const scrollY = useRef(new Animated.Value(0)).current;
  const bannerDismissed = useRef(false);
  const showSnackbar = useSnackbar();

  function handleMarkAbsentPress() {
    if (children.length === 1) {
      setAbsentChild(children[0]);
    } else {
      setPickerOpen(true);
    }
  }

  function handlePickChild(child) {
    setPickerOpen(false);
    setTimeout(() => setAbsentChild(child), 300);
  }

  const padding = { paddingHorizontal: width < 380 ? 16 : 20 };

  const loadChildren = useCallback(async () => {
    try {
      setError('');
      setChildren(await getChildren());
    } catch (e) {
      setError(getErrorMessage(e, 'Failed to load children data.'));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      bannerDismissed.current = false;
      prepareNotifications()
        .then(() => hasNotificationPermission())
        .then((allowed) => {
          if (active && !bannerDismissed.current)
            setShowNotificationBanner(!allowed);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      hasNotificationPermission()
        .then((allowed) => {
          if (allowed) setShowNotificationBanner(false);
        })
        .catch(() => {});
    });
    return () => sub.remove();
  }, []);

  function dismissNotificationBanner() {
    bannerDismissed.current = true;
    setShowNotificationBanner(false);
  }

  async function handleEnableNotifications() {
    if (enablingNotifications) return;
    setEnablingNotifications(true);
    try {
      const result = await requestNotificationPermission();
      if (result === 'granted') {
        setShowNotificationBanner(false);
        showSnackbar(t('notificationsEnabled'), 'success');
      } else if (result === 'blocked') {
        showSnackbar(t('notificationsSettingsHint'), 'error');
      }
    } catch {
      showSnackbar(t('notificationsSettingsHint'), 'error');
    } finally {
      setEnablingNotifications(false);
    }
  }

  useEffect(() => {
    getParentName().then((saved) => {
      if (saved) {
        setName((current) => current || saved);
      }
    });
    getMe()
      .then((me) => {
        setName(me.fullName);
        saveParentName(me.fullName);
      })
      .catch(() => {});
    loadChildren().finally(() => setLoading(false));
  }, [loadChildren]);

  async function handleRefresh() {
    setRefreshing(true);
    await loadChildren();
    setRefreshing(false);
  }

  function renderEmpty() {
    if (loading) {
      return (
        <ActivityIndicator color={colors.primaryNavy} style={styles.loader} />
      );
    }
    return (
      <View style={padding}>
        <AppText
          variant={error ? 'body' : 'bodySecondary'}
          color={error ? colors.errorRed : undefined}
          style={styles.stateText}
        >
          {error || 'No children linked to this account.'}
        </AppText>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <Animated.FlatList
        data={error ? [] : children}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <View style={padding}>
            <ChildCard
              child={item}
              index={index}
              onPress={() =>
                navigation.navigate('ChildDetails', { child: item })
              }
            />
          </View>
        )}
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={renderEmpty}
        contentContainerStyle={{ paddingBottom: 36 + insets.bottom }}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          {
            useNativeDriver: true,
          }
        )}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.primaryNavy]}
            progressViewOffset={insets.top + 60}
          />
        }
        ListHeaderComponent={
          <View>
            <HomeHeader
              name={name}
              horizontalPadding={padding.paddingHorizontal}
            />
            {showNotificationBanner && (
              <View style={[styles.bannerWrap, padding]}>
                <NotificationBanner
                  title={t('enableBusNotifications')}
                  body={t('enableBusNotificationsDesc')}
                  enableLabel={t('enable')}
                  notNowLabel={t('notNow')}
                  enabling={enablingNotifications}
                  onEnable={handleEnableNotifications}
                  onDismiss={dismissNotificationBanner}
                />
              </View>
            )}
            {children.length > 0 && (
              <View style={[styles.actionsRow, padding]}>
                <ActionCard
                  title={t('announcements')}
                  subtitle={t('announcementsSubtitle')}
                  icon="notifications-none"
                  iconBg={colors.infoBlueBg}
                  iconColor={colors.infoBlue}
                  onPress={() => navigation.navigate('Announcements')}
                />
                <ActionCard
                  title={t('markAbsent')}
                  subtitle={t('markAbsentSubtitle')}
                  icon="event-busy"
                  iconBg={colors.busYellowLight}
                  iconColor={colors.busYellowText}
                  onPress={handleMarkAbsentPress}
                />
              </View>
            )}
            <View style={[styles.sectionRow, padding]}>
              <AppText variant="heading2" style={styles.sectionTitle}>
                {t('myChildrenTitle')}
              </AppText>
              <StatusBadge
                label={`${children.length}`}
                tone="neutral"
                style={styles.countBadge}
              />
            </View>
          </View>
        }
      />
      <HomeTopBar
        scrollY={scrollY}
        onBellPress={() => navigation.navigate('Announcements')}
        onLogout={signOut}
        horizontalPadding={padding.paddingHorizontal}
      />
      <ChildPickerSheet
        visible={pickerOpen}
        childList={children}
        onClose={() => setPickerOpen(false)}
        onSelect={handlePickChild}
      />
      <MarkAbsentSheet
        child={absentChild}
        visible={absentChild !== null}
        onClose={() => setAbsentChild(null)}
      />
    </View>
  );
}

function NotificationBanner({
  title,
  body,
  enableLabel,
  notNowLabel,
  enabling,
  onEnable,
  onDismiss,
}) {
  return (
    <Card>
      <View style={styles.bannerTop}>
        <View style={styles.bannerIcon}>
          <MaterialIcons
            name="notifications-active"
            size={20}
            color={colors.primaryNavy}
          />
        </View>
        <View style={styles.bannerCopy}>
          <AppText variant="heading3" style={styles.bannerTitle}>
            {title}
          </AppText>
          <AppText variant="bodySmall" style={styles.bannerBody}>
            {body}
          </AppText>
        </View>
        <Pressable onPress={onDismiss} hitSlop={8} accessibilityRole="button">
          <MaterialIcons name="close" size={18} color={colors.textMuted} />
        </Pressable>
      </View>
      <View style={styles.bannerActions}>
        <Pressable onPress={onDismiss} hitSlop={8} accessibilityRole="button">
          <AppText variant="label" color={colors.textSecondary}>
            {notNowLabel}
          </AppText>
        </Pressable>
        <Pressable
          onPress={onEnable}
          disabled={enabling}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.enableButton,
            pressed && styles.enablePressed,
          ]}
        >
          {enabling ? (
            <ActivityIndicator
              size="small"
              color={colors.surfaceWhite}
              style={styles.enableSpinner}
            />
          ) : (
            <AppText variant="buttonSmall">{enableLabel}</AppText>
          )}
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  bannerWrap: {
    marginBottom: 16,
  },
  bannerTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  bannerIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.neutralBadgeBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerCopy: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  bannerTitle: {
    fontFamily: fonts.bold,
  },
  bannerBody: {
    marginTop: 3,
  },
  bannerActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  enableButton: {
    backgroundColor: colors.primaryNavy,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minWidth: 72,
    alignItems: 'center',
  },
  enablePressed: {
    backgroundColor: colors.primaryNavyDark,
  },
  enableSpinner: {
    height: 16,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
    paddingTop: 10,
    paddingBottom: 16,
  },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
  },
  countBadge: {
    borderRadius: 10,
  },
  separator: {
    height: 12,
  },
  loader: {
    marginVertical: 40,
  },
  stateText: {
    textAlign: 'center',
    marginVertical: 20,
  },
});
