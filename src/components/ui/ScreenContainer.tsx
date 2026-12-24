import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

interface ScreenContainerProps {
  children: React.ReactNode;
  scrollable?: boolean;
  edges?: Edge[];
  bottomPadding?: number;
}

export function ScreenContainer({
  children,
  scrollable = true,
  edges = ['top'],
  bottomPadding = 104,
}: ScreenContainerProps) {
  const inner = (
    <View className="w-full max-w-[480px] self-center px-5 pt-4">{children}</View>
  );

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={edges}>
      {scrollable ? (
        <ScrollView
          className="flex-1 bg-canvas"
          contentContainerStyle={{ paddingBottom: bottomPadding }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {inner}
        </ScrollView>
      ) : (
        <View className="flex-1 bg-canvas" style={{ paddingBottom: bottomPadding }}>
          {inner}
        </View>
      )}
    </SafeAreaView>
  );
}
