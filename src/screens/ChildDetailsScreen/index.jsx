import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet,
  ActivityIndicator,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import {
  BellIcon,
  BusIcon,
  CalendarXIcon,
  ChatIcon,
  ClockCounterClockwiseIcon,
  GearIcon,
  HouseIcon,
} from 'phosphor-react-native';
import AppText from '../../components/AppText';
import BackButton from '../../components/BackButton';
import Card from '../../components/Card';
import IconTile from '../../components/IconTile';
import StatusBadge from '../../components/StatusBadge';
import FeatureCard from './FeatureCard';
import ConfirmDialog from '../../components/ConfirmDialog';
import MarkAbsentSheet from '../../components/MarkAbsentSheet';
import { cancelAbsence, getAbsences } from '../../api/absencesApi';
import { getErrorMessage } from '../../utils/errors';
import { useLanguage } from '../../context/LanguageContext';
import { useSnackbar } from '../../context/SnackbarContext';
import AbsenceCard from './AbsenceCard';
import NoAbsencesCard from './NoAbsencesCard';
import { colors, fonts, radius, shadows } from '../../theme';

const SHORT_NAMES = {
  AM_PICKUP: 'AM Pickup',
  PM_DROP: 'PM Drop',
  BOTH: 'Full Day',
};

export default function ChildDetailsScreen({ navigation, route }) {
  const { child } = route.params;
  const { width } = useWindowDimensions();
  const stop = child.stopName || child.routeName;
  const initial = child.name ? child.name[0].toUpperCase() : 'S';
  const homeLocationSet =
    child.homeLatitude != null && child.homeLongitude != null;
  const { t } = useLanguage();
  const showSnackbar = useSnackbar();
  const [absences, setAbsences] = useState([]);
  const [absencesLoading, setAbsencesLoading] = useState(true);
  const [absentSheetOpen, setAbsentSheetOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [editAbsence, setEditAbsence] = useState(null);

  const loadAbsences = useCallback(async () => {
    try {
      setAbsences(await getAbsences(child.id));
    } catch (e) {
      showSnackbar(getErrorMessage(e, 'Failed to load absences.'), 'error');
    }
  }, [child.id, showSnackbar]);

  useEffect(() => {
    loadAbsences().finally(() => setAbsencesLoading(false));
  }, [loadAbsences]);

  function openAbsentSheet() {
    setEditAbsence(null);
    setAbsentSheetOpen(true);
  }

  function openEditSheet(absence) {
    setEditAbsence(absence);
    setAbsentSheetOpen(true);
  }

  function handleCancelFromSheet(absence) {
    setAbsentSheetOpen(false);
    setTimeout(() => setCancelTarget(absence), 300);
  }

  async function handleConfirmCancel() {
    setCancelling(true);
    try {
      await cancelAbsence(child.id, cancelTarget);
      await loadAbsences();
      setCancelTarget(null);
      showSnackbar('Absence cancelled successfully.', 'success');
    } catch (e) {
      setCancelTarget(null);
      showSnackbar(
        getErrorMessage(e, "Couldn't update the absence. Please try again."),
        'error'
      );
    } finally {
      setCancelling(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: width < 380 ? 16 : 20 },
        ]}
      >
        <View style={styles.headerRow}>
          <BackButton onPress={() => navigation.goBack()} />
          {stop !== '' && (
            <View style={styles.routePill}>
              <MaterialIcons
                name="school"
                size={15}
                color={colors.textSecondary}
              />
              <AppText variant="bodySmall" style={styles.routeText}>
                {child.routeName || stop}
              </AppText>
            </View>
          )}
        </View>

        <Card style={styles.summaryCard}>
          <View style={styles.avatar}>
            <AppText style={styles.initial}>{initial}</AppText>
          </View>
          <View style={styles.summaryInfo}>
            <AppText variant="heading1" style={styles.childName}>
              {child.name}
            </AppText>
            <View style={styles.badges}>
              <StatusBadge
                label={`${t('rollNo')} ${child.rollNo}`}
                tone="neutral"
              />
              {stop !== '' && (
                <StatusBadge label={`Stop ${stop}`} tone="success" />
              )}
            </View>
          </View>
        </Card>

        <Card
          onPress={() => navigation.navigate('TrackBus', { child })}
          style={styles.trackingCard}
        >
          <IconTile size={48} bg={colors.busYellowLight} style={styles.busTile}>
            <MaterialIcons
              name="directions-bus"
              size={24}
              color={colors.busYellowText}
            />
          </IconTile>
          <View style={styles.trackingInfo}>
            <View style={styles.trackingTitleRow}>
              <AppText variant="heading2" style={styles.trackingTitle}>
                {t('liveBusTracking')}
              </AppText>
              <View style={styles.liveDot} />
            </View>
            <AppText
              variant="bodySmall"
              numberOfLines={2}
              style={styles.trackingDesc}
            >
              {t('busTrackingDesc')}
            </AppText>
          </View>
          <MaterialIcons
            name="chevron-right"
            size={22}
            color={colors.textSecondary}
          />
        </Card>

        <AppText variant="heading2" style={styles.sectionTitle}>
          {t('quickAccess')}
        </AppText>

        <View style={styles.gridRow}>
          <FeatureCard
            fill
            title={t('trackBus')}
            subtitle={t('realTimeGps')}
            Icon={BusIcon}
            iconBg={colors.busYellowLight}
            iconColor={colors.busYellowText}
            onPress={() => navigation.navigate('TrackBus', { child })}
          />
          <FeatureCard
            fill
            title={t('announcements')}
            subtitle={t('latestUpdates')}
            Icon={BellIcon}
            iconBg={colors.infoBlueBg}
            iconColor={colors.infoBlue}
            onPress={() => {}}
          />
        </View>

        <View style={styles.gridRow}>
          <FeatureCard
            fill
            title={t('complaints')}
            subtitle={t('newComplaint')}
            Icon={ChatIcon}
            iconBg={colors.neutralBadgeBg}
            iconColor={colors.primaryNavy}
            onPress={() =>
              navigation.navigate('Complaints', { studentId: child.id })
            }
          />
          <FeatureCard
            fill
            title={t('alertSettings')}
            subtitle={t('alertSettingsDesc')}
            Icon={GearIcon}
            iconBg={colors.liveGreenBg}
            iconColor={colors.liveGreenText}
            onPress={() => navigation.navigate('AlertSettings', { child })}
          />
        </View>

        <View style={styles.stack}>
          <FeatureCard
            title={t('markAbsent')}
            subtitle={t('markAbsentDesc', { childName: child.name })}
            Icon={CalendarXIcon}
            iconBg={colors.warningOrangeBg}
            iconColor={colors.warningOrange}
            onPress={openAbsentSheet}
          />
          <FeatureCard
            title={t('tripHistory')}
            subtitle={t('tripHistoryDesc', { childName: child.name })}
            Icon={ClockCounterClockwiseIcon}
            iconBg={colors.infoBlueBg}
            iconColor={colors.infoBlue}
            onPress={() => navigation.navigate('TripHistory', { child })}
          />
          <FeatureCard
            title={t('homeLocation')}
            subtitle={
              homeLocationSet
                ? t('homeLocationSetLabel')
                : t('homeLocationNotSet')
            }
            Icon={HouseIcon}
            iconBg={colors.busYellowLight}
            iconColor={colors.busYellowText}
            onPress={() => navigation.navigate('HomeLocation', { child })}
          />
        </View>

        <View style={styles.absencesHeader}>
          <AppText variant="heading2" style={styles.absencesTitle}>
            {t('plannedAbsences')}
          </AppText>
          <Pressable
            onPress={openAbsentSheet}
            hitSlop={6}
            accessibilityRole="button"
            style={styles.markLink}
          >
            <MaterialIcons name="add" size={16} color={colors.primaryNavy} />
            <AppText variant="bodySmall" style={styles.markLinkText}>
              {t('markAbsent')}
            </AppText>
          </Pressable>
        </View>

        {absencesLoading ? (
          <ActivityIndicator
            color={colors.primaryNavy}
            style={styles.absencesLoader}
          />
        ) : absences.length === 0 ? (
          <NoAbsencesCard
            childName={child.name}
            onMarkPress={openAbsentSheet}
          />
        ) : (
          <View style={styles.stack}>
            {absences.map((absence) => (
              <AbsenceCard
                key={absence.id}
                absence={absence}
                onPress={() => openEditSheet(absence)}
                onCancel={() => setCancelTarget(absence)}
              />
            ))}
          </View>
        )}
      </ScrollView>

      <MarkAbsentSheet
        child={child}
        existing={editAbsence}
        absences={absences}
        visible={absentSheetOpen}
        onClose={() => setAbsentSheetOpen(false)}
        onSaved={loadAbsences}
        onCancelAbsence={handleCancelFromSheet}
      />
      <ConfirmDialog
        visible={cancelTarget !== null}
        title="Cancel Absence?"
        message={
          cancelTarget
            ? `Are you sure you want to cancel the marked absence for ${
                cancelTarget.date
              } (${SHORT_NAMES[cancelTarget.direction] || 'Full Day'})?`
            : ''
        }
        icon={
          <MaterialIcons
            name="delete-outline"
            size={20}
            color={colors.errorRed}
          />
        }
        cancelLabel="Keep Marked"
        confirmLabel="Yes, Cancel Absence"
        destructive
        loading={cancelling}
        onCancel={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancel}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingTop: 16,
    paddingBottom: 32,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  routePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.surfaceWhite,
    ...shadows.card,
  },
  routeText: {
    fontFamily: fonts.semiBold,
  },
  summaryCard: {
    marginTop: 20,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1.5,
    borderColor: colors.primaryNavyBorder,
    backgroundColor: colors.primaryNavySubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    fontFamily: fonts.bold,
    fontSize: 24,
    color: colors.primaryNavy,
  },
  summaryInfo: {
    flex: 1,
    marginLeft: 16,
  },
  childName: {
    fontSize: 18,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  trackingCard: {
    marginTop: 16,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
  },
  busTile: {
    borderWidth: 1,
    borderColor: colors.busYellowBorder,
  },
  trackingInfo: {
    flex: 1,
    marginLeft: 14,
    marginRight: 8,
  },
  trackingTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  trackingTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.liveGreen,
  },
  trackingDesc: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    marginTop: 24,
    marginBottom: 12,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  stack: {
    gap: 10,
  },
  absencesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 28,
    marginBottom: 10,
  },
  absencesTitle: {
    fontFamily: fonts.bold,
  },
  markLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  markLinkText: {
    fontFamily: fonts.semiBold,
    color: colors.primaryNavy,
  },
  absencesLoader: {
    marginVertical: 24,
  },
});
