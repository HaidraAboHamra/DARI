import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { api, ApiError } from './api';

/** Enough to read a bill, small enough for a slow line. */
const QUALITY = 0.4;

/** A picture from the camera or from the phone, or null when the person changed their mind. */
export async function takePhoto(from: 'camera' | 'library'): Promise<string | null> {
  if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new ApiError(0, 'CAMERA', 'اسمح لداري بالكاميرا من إعدادات الهاتف');
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: QUALITY };
  const shot = await (from === 'camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  return shot.canceled ? null : (shot.assets[0]?.uri ?? null);
}

/** Sends a picture to Dari and gives back its address. */
export async function uploadPhoto(uri: string): Promise<string> {
  const form = new FormData();
  // On a phone the picture is a file; the web preview only has a blob.
  form.append('file', Platform.OS === 'web' ? await (await fetch(uri)).blob() : new File(uri), 'photo.jpg');
  return (await api.request<{ url: string }>('/media', { method: 'POST', body: form })).url;
}
