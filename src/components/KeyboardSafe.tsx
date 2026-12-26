import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Keyboard, Platform, View, type KeyboardEvent, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Keeps its content above the on-screen keyboard.
 *
 * Android draws apps edge to edge (SDK 58), so the window no longer shrinks when the keyboard
 * opens and React Native's KeyboardAvoidingView needs an offset that depends on the header.
 * Here the view measures where it really ends on screen and leaves exactly the part the keyboard
 * covers as padding, so the composer or the last field sits right above the keyboard.
 */
export function KeyboardSafe({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [cover, setCover] = useState(0);

  useEffect(() => {
    const show = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hide = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = (e: KeyboardEvent) => {
      const top = e.endCoordinates.screenY;
      ref.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => setCover(Math.max(0, y + h - top)));
    };
    const a = Keyboard.addListener(show, onShow);
    const b = Keyboard.addListener(hide, () => setCover(0));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);

  return (
    <View ref={ref} style={[{ flex: 1 }, style]}>
      <View style={{ flex: 1, marginBottom: cover }}>{children}</View>
    </View>
  );
}
