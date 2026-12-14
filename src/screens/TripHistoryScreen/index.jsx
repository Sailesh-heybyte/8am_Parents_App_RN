import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet,
  ActivityIndicator,
  FlatList,
  RefreshControl,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChildPill from '../../components/ChildPill';
import MessageCard from '../../components/MessageCard';
import ScreenHeader from '../../components/ScreenHeader';
import { getTripHistory } from '../../api/tripsApi';
import { useLanguage } from '../../context/LanguageContext';
import { getErrorMessage } from '../../utils/errors';
import { colors } from '../../theme';
import TripCard from './TripCard';

function Separator() {
  return <View style={styles.separator} />;
}

export default function TripHistoryScreen({ navigation, route }) {
  const { child } = route.params;
  const { t } = useLanguage();
  const { width } = useWindowDimensions();
  const padding = { paddingHorizontal: width < 380 ? 16 : 20 };
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadTrips = useCallback(async () => {
    try {
      setError('');
      setTrips(await getTripHistory(child.id));
    } catch (e) {
      setError(
        getErrorMessage(e, "Couldn't load trip history. Pull to retry.")
      );
    }
  }, [child.id]);

  useEffect(() => {
    loadTrips().finally(() => setLoading(false));
  }, [loadTrips]);

  async function handleRefresh() {
    setRefreshing(true);
    await loadTrips();
    setRefreshing(false);
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <View style={padding}>
        <ScreenHeader
          title={t('tripHistory')}
          subtitle="Past bus trips and how each one ended"
          onBack={() => navigation.goBack()}
          right={<ChildPill name={child.name} />}
        />
      </View>
      {loading ? (
        <ActivityIndicator color={colors.primaryNavy} style={styles.loader} />
      ) : (
        <FlatList
          data={error ? [] : trips}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <TripCard
              trip={item}
              onPress={() =>
                navigation.navigate('TripDetail', { child, tripId: item.id })
              }
            />
          )}
          ItemSeparatorComponent={Separator}
          ListEmptyComponent={
            <MessageCard
              icon={error ? 'error-outline' : 'directions-bus'}
              text={error || 'No finished trips yet.'}
            />
          }
          contentContainerStyle={[styles.list, padding]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[colors.primaryNavy]}
            />
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { paddingTop: 4, paddingBottom: 32 },
  separator: { height: 10 },
  loader: { flex: 1 },
});
