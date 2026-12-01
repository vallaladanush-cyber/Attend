import { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { Redirect, Stack, usePathname } from 'expo-router';
import { DashboardHeader } from '@/components/DashboardHeader';
import { api } from '@/lib/api';
import { ENDPOINTS } from '@attend/shared';
import { userSchema } from '@attend/shared';
import { useAuthStore } from '@/store/auth';
import { useThemeColors } from '@/theme';

export const unstable_settings = {
  anchor: '(main)',
};

export default function AppStackLayout() {
  const { token, hasHydrated, setAuth } = useAuthStore();
  const colors = useThemeColors();
  const pathname = usePathname();
  const hideChrome = /attendance-camera|enroll-camera|add-face-camera/.test(pathname ?? '');

  useEffect(() => {
    if (!token) return;
    api
      .get(ENDPOINTS.ME)
      .then(({ data }) => {
        const parsed = userSchema.safeParse(data);
        if (parsed.success) setAuth(token!, parsed.data);
      })
      .catch(() => {});
  }, [token]);

  if (hasHydrated && !token) {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {!hideChrome && <DashboardHeader />}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(main)" />
      </Stack>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
