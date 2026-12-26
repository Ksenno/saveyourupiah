import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { InitialAvatar } from '@/components/ui/InitialAvatar';
import { AnimatedAccordion, FadeInEntrance } from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyStateCard, ErrorStateCard, LoadingSkeleton } from '@/components/ui/StateBlocks';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/hooks/useAuth';
import {
  listMyFriends,
  removeFriendship,
  requestFriendship,
  respondFriendship,
  searchUsers,
} from '@/lib/api/friends';
import { fetchMyProfile } from '@/lib/api/profile';
import { DARK_FOREST_COLORS } from '@/theme/tokens';
import { triggerNotificationHaptic, triggerSelectionHaptic } from '@/utils/haptics';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FR';
  if (parts.length === 1) return (parts[0] ?? 'FR').slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase();
}

function AuthenticatedFriends({ userId }: { userId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [showQrPreview, setShowQrPreview] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const profileQuery = useQuery({
    queryKey: ['profile', userId],
    queryFn: () => fetchMyProfile(userId),
  });

  const friendsQuery = useQuery({
    queryKey: ['friends', userId],
    queryFn: listMyFriends,
  });

  const searchQuery = useQuery({
    queryKey: ['search-users', activeQuery],
    queryFn: () => searchUsers(activeQuery),
    enabled: activeQuery.trim().length >= 2,
  });

  const invalidateFriends = () => {
    queryClient.invalidateQueries({ queryKey: ['friends', userId] });
  };

  const requestMutation = useMutation({
    mutationFn: requestFriendship,
    onSuccess: () => {
      setActionError(null);
      triggerNotificationHaptic('success');
      invalidateFriends();
    },
    onError: (err: Error) => {
      setActionError(err.message);
      triggerNotificationHaptic('error');
    },
  });

  const respondMutation = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => respondFriendship(id, accept),
    onSuccess: (_data, variables) => {
      setActionError(null);
      if (variables.accept) {
        triggerNotificationHaptic('success');
      }
      invalidateFriends();
    },
    onError: (err: Error) => {
      setActionError(err.message);
      triggerNotificationHaptic('error');
    },
  });

  const removeMutation = useMutation({
    mutationFn: removeFriendship,
    onSuccess: () => {
      setActionError(null);
      invalidateFriends();
    },
    onError: (err: Error) => {
      setActionError(err.message);
      triggerNotificationHaptic('error');
    },
  });

  const handleSearch = () => {
    triggerSelectionHaptic();
    setActionError(null);
    setActiveQuery(searchInput.trim().toLowerCase());
  };

  const lists = friendsQuery.data ?? { accepted: [], incoming: [], outgoing: [] };
  const handle = profileQuery.data ? `@${profileQuery.data.username}` : 'Loading username...';

  return (
    <View className="gap-6">
      <FadeInEntrance delay={0}>
        <View>
          <View className="flex-row gap-2.5">
            <View className="flex-1">
              <Button
                label={showQrPreview ? 'Hide QR' : 'Show My QR'}
                variant={showQrPreview ? 'forest' : 'lime'}
                fullWidth
                haptic={false}
                onPress={() => {
                  triggerSelectionHaptic();
                  setShowQrPreview((prev) => !prev);
                }}
              />
            </View>
            <View className="flex-1">
              <Button
                label="Scan Friend QR"
                variant="white"
                fullWidth
                onPress={() => router.push('/scan/friend-qr')}
              />
            </View>
          </View>

          <AnimatedAccordion expanded={showQrPreview}>
            <View className="pt-3">
              <Card variant="focalLime" className="gap-3">
                <Text className="font-display text-[18px] leading-[24px] text-ink-on-lime">
                  Scan to Add Friend
                </Text>
                <Text className="text-[15px] font-semibold leading-[22px] text-ink-on-lime">
                  {handle}
                </Text>
                <Text className="text-[13px] font-normal leading-[18px] text-ink-on-lime-muted">
                  Share your username for now. Visual QR rendering connects with
                  react-native-qrcode-svg in the Scan milestone.
                </Text>
                <View className="flex-row gap-2.5">
                  <Button
                    label="Hide QR"
                    variant="forest"
                    size="compact"
                    haptic={false}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setShowQrPreview(false);
                    }}
                  />
                </View>
              </Card>
            </View>
          </AnimatedAccordion>
        </View>
      </FadeInEntrance>

      <FadeInEntrance delay={40}>
        <Card variant="surface" className="gap-3">
          <Text className="font-display text-[15px] leading-[22px] text-ink-primary">
            Find by Username
          </Text>
          <View className="flex-row gap-2">
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              onSubmitEditing={handleSearch}
              autoCapitalize="none"
              placeholder="username prefix (min 2 chars)"
              placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
              accessibilityLabel="Search username"
              className="min-h-[48px] flex-1 rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
            />
            <Button
              label="Search"
              variant="sky"
              size="compact"
              haptic={false}
              onPress={handleSearch}
            />
          </View>

          {searchQuery.isFetching ? <LoadingSkeleton rows={1} /> : null}
          {searchQuery.isError ? (
            <Text className="text-[13px] font-normal leading-[18px] text-status-error">
              Could not search directory. Check your connection and try again.
            </Text>
          ) : null}
          {activeQuery.length >= 2 && !searchQuery.isFetching && searchQuery.data?.length === 0 ? (
            <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
              No accounts found starting with &quot;{activeQuery}&quot;.
            </Text>
          ) : null}
          {searchQuery.data?.map((person) => (
            <View
              key={person.id}
              className="flex-row items-center justify-between gap-3 rounded-card bg-surface-secondary p-3"
            >
              <View className="flex-1 flex-row items-center gap-3">
                <InitialAvatar initials={getInitials(person.display_name)} size={36} />
                <View className="flex-1">
                  <Text className="text-[15px] font-medium leading-[20px] text-ink-primary">
                    {person.display_name}
                  </Text>
                  <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                    @{person.username}
                  </Text>
                </View>
              </View>
              <Button
                label="Add"
                variant="white"
                size="compact"
                disabled={requestMutation.isPending}
                onPress={() => requestMutation.mutate(person.id)}
              />
            </View>
          ))}
        </Card>
      </FadeInEntrance>

      {actionError ? (
        <Text className="text-[13px] font-normal leading-[18px] text-status-error">
          {actionError}
        </Text>
      ) : null}

      {friendsQuery.isLoading ? (
        <LoadingSkeleton rows={2} />
      ) : friendsQuery.isError ? (
        <ErrorStateCard
          message="Could not reach directory. Pull to refresh or retry."
          onRetry={() => friendsQuery.refetch()}
        />
      ) : (
        <>
          {lists.incoming.length > 0 ? (
            <FadeInEntrance delay={80} className="gap-2.5">
              <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
                Incoming Requests ({lists.incoming.length})
              </Text>
              {lists.incoming.map((entry) => (
                <Card key={entry.friendship_id} variant="surface" className="gap-3">
                  <View className="flex-row items-center gap-3">
                    <InitialAvatar initials={getInitials(entry.display_name)} size={36} />
                    <View className="flex-1">
                      <Text className="text-[15px] font-medium leading-[20px] text-ink-primary">
                        {entry.display_name}
                      </Text>
                      <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                        @{entry.username}
                      </Text>
                    </View>
                    <StatusPill label="Pending" tone="sky" />
                  </View>
                  <View className="flex-row gap-2">
                    <Button
                      label="Accept"
                      variant="white"
                      size="compact"
                      disabled={respondMutation.isPending}
                      onPress={() =>
                        respondMutation.mutate({ id: entry.friendship_id, accept: true })
                      }
                    />
                    <Button
                      label="Decline"
                      variant="forest"
                      size="compact"
                      disabled={respondMutation.isPending}
                      onPress={() =>
                        respondMutation.mutate({ id: entry.friendship_id, accept: false })
                      }
                    />
                  </View>
                </Card>
              ))}
            </FadeInEntrance>
          ) : null}

          {lists.outgoing.length > 0 ? (
            <FadeInEntrance delay={100} className="gap-2.5">
              <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
                Sent Requests ({lists.outgoing.length})
              </Text>
              {lists.outgoing.map((entry) => (
                <Card
                  key={entry.friendship_id}
                  variant="secondary"
                  className="flex-row items-center justify-between gap-3"
                >
                  <View className="flex-1 flex-row items-center gap-3">
                    <InitialAvatar initials={getInitials(entry.display_name)} size={36} />
                    <View className="flex-1">
                      <Text className="text-[15px] font-medium leading-[20px] text-ink-primary">
                        {entry.display_name}
                      </Text>
                      <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                        @{entry.username}
                      </Text>
                    </View>
                  </View>
                  <Button
                    label="Cancel"
                    variant="forest"
                    size="compact"
                    disabled={removeMutation.isPending}
                    onPress={() => removeMutation.mutate(entry.friendship_id)}
                  />
                </Card>
              ))}
            </FadeInEntrance>
          ) : null}

          <FadeInEntrance delay={120} className="gap-2.5">
            <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
              Your Circle ({lists.accepted.length})
            </Text>
            {lists.accepted.length === 0 ? (
              <Card variant="secondary">
                <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                  Your circle is empty. Search by username above or share your profile handle.
                </Text>
              </Card>
            ) : (
              lists.accepted.map((entry) => (
                <Card
                  key={entry.friendship_id}
                  variant="surface"
                  className="flex-row items-center justify-between gap-3"
                >
                  <View className="flex-1 flex-row items-center gap-3">
                    <InitialAvatar initials={getInitials(entry.display_name)} size={36} />
                    <View className="flex-1">
                      <Text className="text-[15px] font-medium leading-[20px] text-ink-primary">
                        {entry.display_name}
                      </Text>
                      <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                        @{entry.username}
                      </Text>
                    </View>
                  </View>
                  <Button
                    label="Remove"
                    variant="forest"
                    size="compact"
                    disabled={removeMutation.isPending}
                    onPress={() => removeMutation.mutate(entry.friendship_id)}
                  />
                </Card>
              ))
            )}
          </FadeInEntrance>
        </>
      )}
    </View>
  );
}

export default function FriendsScreen() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const [showQrPreview, setShowQrPreview] = useState(false);

  return (
    <ScreenContainer>
      <View className="gap-6">
        <View className="gap-1">
          <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
            Friends
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Build your circle for faster splits and shared goals
          </Text>
        </View>

        {isLoading ? (
          <LoadingSkeleton rows={2} />
        ) : user ? (
          <AuthenticatedFriends userId={user.id} />
        ) : (
          <View>
            <AnimatedAccordion expanded={showQrPreview}>
              <View className="gap-4">
                <Card variant="focalLime" className="gap-4">
                  <View className="gap-1">
                    <Text className="font-display text-[18px] leading-[24px] text-ink-on-lime">
                      Scan to Add Friend
                    </Text>
                    <Text className="text-[13px] font-normal leading-[18px] text-ink-on-lime-muted">
                      Sign in on the Profile tab to activate your personal username and circle
                      requests.
                    </Text>
                  </View>
                  <View className="flex-row gap-2.5">
                    <Button
                      label="Go to Profile"
                      variant="forest"
                      size="compact"
                      onPress={() => router.push('/(tabs)/profile')}
                    />
                    <Button
                      label="Hide QR"
                      variant="forest"
                      size="compact"
                      haptic={false}
                      onPress={() => {
                        triggerSelectionHaptic();
                        setShowQrPreview(false);
                      }}
                    />
                  </View>
                </Card>
                <Button
                  label="Scan Friend QR"
                  variant="white"
                  fullWidth
                  onPress={() => router.push('/scan/friend-qr')}
                />
              </View>
            </AnimatedAccordion>

            <AnimatedAccordion expanded={!showQrPreview}>
              <FadeInEntrance delay={0}>
                <EmptyStateCard
                  title="Your circle is empty"
                  description="Your circle is empty. Sign in to search friends by username, or share your QR code."
                  primaryActionLabel="Show My QR"
                  primaryVariant="lime"
                  onPrimaryAction={() => {
                    triggerSelectionHaptic();
                    setShowQrPreview(true);
                  }}
                  secondaryActionLabel="Sign In on Profile"
                  onSecondaryAction={() => router.push('/(tabs)/profile')}
                />
              </FadeInEntrance>
            </AnimatedAccordion>
          </View>
        )}
      </View>
    </ScreenContainer>
  );
}
