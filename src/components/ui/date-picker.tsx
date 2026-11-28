import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, View, type AccessibilityProps } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { FontSize, FontWeight, MinTouchTarget, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

interface DatePickerProps extends Pick<AccessibilityProps, 'accessibilityLabel' | 'accessibilityHint'> {
  value: string; // YYYY-MM-DD
  onChange: (dateStr: string) => void;
  label?: string;
  testID?: string;
}

export function DatePicker({
  value,
  onChange,
  label,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: DatePickerProps) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const [showPicker, setShowPicker] = useState(false);

  const dateObj = value ? new Date(`${value}T12:00:00`) : new Date();
  const a11yLabel = accessibilityLabel ?? label ?? 'Date';

  if (Platform.OS === 'web') {
    return (
      <View style={styles.container}>
        {label && <ThemedText style={[styles.label, { color: theme.text }]}>{label}</ThemedText>}
        <View style={[styles.inputWrapper, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
          <Ionicons name="calendar-outline" size={16} color={theme.accent} style={{ marginRight: 6 }} />
          {/* @ts-ignore Web-native date input */}
          <input
            type="date"
            value={value}
            aria-label={a11yLabel}
            data-testid={testID}
            onChange={(e: any) => onChange(e.target.value)}
            style={{
              backgroundColor: 'transparent',
              color: theme.text,
              border: 'none',
              outline: 'none',
              width: '100%',
              fontSize: FontSize.small,
              fontWeight: FontWeight.medium,
              fontFamily: 'system-ui, -apple-system, sans-serif',
              colorScheme: scheme === 'dark' ? 'dark' : 'light',
              cursor: 'pointer',
            }}
          />
        </View>
      </View>
    );
  }

  const handleNativeChange = (_: any, selectedDate?: Date) => {
    setShowPicker(Platform.OS === 'ios');
    if (selectedDate) {
      const yyyy = selectedDate.getFullYear();
      const mm = String(selectedDate.getMonth() + 1).padStart(2, '0');
      const dd = String(selectedDate.getDate()).padStart(2, '0');
      onChange(`${yyyy}-${mm}-${dd}`);
    }
  };

  return (
    <View style={styles.container}>
      {label && (
        <ThemedText
          style={[styles.label, { color: theme.text }]}
          importantForAccessibility="no"
          accessibilityElementsHidden
        >
          {label}
        </ThemedText>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${a11yLabel}: ${value || 'not set'}`}
        accessibilityHint={accessibilityHint ?? 'Opens the date picker'}
        testID={testID}
        style={[styles.button, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}
        onPress={() => setShowPicker(true)}
      >
        <Ionicons name="calendar-outline" size={16} color={theme.accent} />
        <ThemedText style={{ color: theme.text, fontSize: FontSize.small, fontWeight: FontWeight.medium }}>
          {value || 'Select Date'}
        </ThemedText>
      </Pressable>

      {showPicker && (
        <DateTimePicker
          value={dateObj}
          mode="date"
          display="default"
          onChange={handleNativeChange}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    fontSize: FontSize.footnote,
    fontWeight: FontWeight.semibold,
    marginBottom: Spacing.one,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.two + Spacing.half,
    height: MinTouchTarget,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.two + Spacing.half,
    height: MinTouchTarget,
  },
});
