import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef } from 'react';
import { Modal, Platform, View } from 'react-native';
import { Button, T } from '@/components/ui';
import { colors } from '@/theme';

const FORMATS = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'] as const;

/** Full-screen camera that reads one barcode, then closes. Hardware scanners type into the search box instead. */
export function BarcodeScanner({ visible, onScan, onClose }: { visible: boolean; onScan: (code: string) => void; onClose: () => void }) {
  const [permission, request] = useCameraPermissions();
  const done = useRef(false);
  useEffect(() => {
    if (visible) done.current = false;
  }, [visible]);
  if (!visible) return null;
  const camera = Platform.OS !== 'web' && permission?.granted;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.navy }}>
        {camera ? (
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: [...FORMATS] }}
            onBarcodeScanned={({ data }) => {
              if (done.current) return;
              done.current = true;
              onScan(data);
            }}
          />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 }}>
            <T style={{ color: colors.ivory, textAlign: 'center' }}>
              {Platform.OS === 'web' ? 'الكاميرا متاحة في تطبيق الهاتف. استخدم قارئ الباركود أو اكتب الرمز في البحث.' : 'نحتاج إذن الكاميرا لقراءة الباركود'}
            </T>
            {Platform.OS !== 'web' && <Button title="السماح بالكاميرا" onPress={() => void request()} />}
          </View>
        )}
        <View style={{ padding: 16 }}>
          <Button title="إغلاق" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
