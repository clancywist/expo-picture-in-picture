import { PictureInPicture, usePictureInPicture } from 'expo-picture-in-picture';
import { StatusBar } from 'expo-status-bar';
import { type ComponentType, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';

import { Prices, Recipe, Teleprompter, Workout } from './demos';

const DEMOS: { name: string; detail: string; Content: ComponentType }[] = [
  { name: 'Workout', detail: 'Rest timer between two sets', Content: Workout },
  { name: 'Recipe', detail: 'The current step, while you do something else', Content: Recipe },
  { name: 'Prices', detail: 'A chart that moves every second', Content: Prices },
  { name: 'Teleprompter', detail: 'Your script, above the Camera app', Content: Teleprompter },
];

export function Showcase({ onOpenTestBench }: { onOpenTestBench: () => void }) {
  const { isSupported } = usePictureInPicture();
  const [selected, setSelected] = useState(0);
  const { Content } = DEMOS[selected];

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.content}>
        <Text style={styles.title}>Picture in Picture</Text>

        <PictureInPicture
          autoEnter
          style={styles.slot}
          placeholder={
            <View style={styles.placeholder}>
              <Text style={styles.detail}>Playing in the floating window</Text>
            </View>
          }
        >
          <Content />
        </PictureInPicture>

        <Text style={styles.hint}>
          {isSupported
            ? 'Go to the home screen. The view follows you.'
            : 'This device has no Picture in Picture. Use a real iPhone.'}
        </Text>

        <View style={styles.list}>
          {DEMOS.map(({ name, detail }, index) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityState={{ selected: index === selected }}
              onPress={() => setSelected(index)}
              style={[styles.row, index === selected && styles.rowSelected]}
            >
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.detail}>{detail}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable accessibilityRole="button" onPress={onOpenTestBench} style={styles.link}>
          <Text style={styles.linkLabel}>Open the test bench</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#0b0b0f', flex: 1 },
  content: { flex: 1, gap: 20, padding: 20 },
  title: { color: '#f5f5f7', fontSize: 32, fontWeight: '700' },
  slot: { borderRadius: 20, height: 176, overflow: 'hidden' },
  placeholder: {
    alignItems: 'center',
    backgroundColor: '#17171d',
    flex: 1,
    justifyContent: 'center',
  },
  hint: { color: '#a1a1ad', fontSize: 15 },
  list: { gap: 10 },
  row: {
    backgroundColor: '#17171d',
    borderColor: '#17171d',
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 3,
    padding: 16,
  },
  rowSelected: { borderColor: '#f5f5f7' },
  name: { color: '#f5f5f7', fontSize: 17, fontWeight: '600' },
  detail: { color: '#a1a1ad', fontSize: 14 },
  link: { alignItems: 'center', marginTop: 'auto', padding: 12 },
  linkLabel: { color: '#a1a1ad', fontSize: 15 },
});
