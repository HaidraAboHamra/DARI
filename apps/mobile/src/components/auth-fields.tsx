import { PASSWORD_MIN } from '@dari/contracts';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Input, T } from '@/components/ui';
import { colors, fonts, touch } from '@/theme';

interface Props {
  value: string;
  onChangeText: (v: string) => void;
  label?: string;
}

export function PhoneInput({ label = 'رقم الموبايل', ...props }: Props) {
  return <Input label={label} {...props} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" placeholder="09xx xxx xxx" />;
}

/** `fresh`: choosing a new one, so the keychain offers to save it and the rule is shown. */
export function PasswordInput({ label = 'كلمة السر', fresh, ...props }: Props & { fresh?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <Input
        label={label}
        {...props}
        secureTextEntry={!shown}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={128}
        textContentType={fresh ? 'newPassword' : 'password'}
        autoComplete={fresh ? 'new-password' : 'current-password'}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <T variant="small" style={{ flex: 1 }}>{fresh ? `${PASSWORD_MIN} أحرف أو أرقام على الأقل` : ''}</T>
        <Pressable onPress={() => setShown((s) => !s)} accessibilityRole="button" style={{ minHeight: touch, minWidth: touch, alignItems: 'flex-end', justifyContent: 'center' }}>
          <T style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.goldDeep }}>{shown ? 'إخفاء' : 'إظهار'}</T>
        </Pressable>
      </View>
    </View>
  );
}

export function CodeInput({ label = 'الرمز', onChangeText, ...props }: Props) {
  return (
    <Input
      label={label}
      {...props}
      onChangeText={(v) => onChangeText(v.replace(/\D/g, '').slice(0, 6))}
      keyboardType="number-pad"
      textContentType="oneTimeCode"
      autoComplete="sms-otp"
      maxLength={6}
      autoFocus
      style={{ textAlign: 'center', fontSize: 24, letterSpacing: 8 }}
    />
  );
}
