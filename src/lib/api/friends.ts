import { supabase } from '@/lib/supabase';

export interface FriendEntry {
  friendship_id: string;
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  created_at: string;
}

export interface FriendLists {
  accepted: FriendEntry[];
  incoming: FriendEntry[];
  outgoing: FriendEntry[];
}

export interface UserSearchResult {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

export async function listMyFriends(): Promise<FriendLists> {
  const { data, error } = await supabase.rpc('list_my_friends');
  if (error) {
    throw new Error(error.message);
  }
  const result = data as unknown as Partial<FriendLists> | null;
  return {
    accepted: Array.isArray(result?.accepted) ? result.accepted : [],
    incoming: Array.isArray(result?.incoming) ? result.incoming : [],
    outgoing: Array.isArray(result?.outgoing) ? result.outgoing : [],
  };
}

export async function searchUsers(query: string, limit = 20): Promise<UserSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return [];
  }
  const { data, error } = await supabase.rpc('search_users', {
    p_query: trimmed,
    p_limit: limit,
  });
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as UserSearchResult[];
}

export async function requestFriendship(addresseeId: string): Promise<{
  friendship_id: string;
  status: string;
  auto_accepted: boolean;
}> {
  const { data, error } = await supabase.rpc('request_friendship', {
    p_addressee_id: addresseeId,
  });
  if (error) {
    throw new Error(error.message);
  }
  return data as unknown as {
    friendship_id: string;
    status: string;
    auto_accepted: boolean;
  };
}

export async function respondFriendship(friendshipId: string, accept: boolean): Promise<void> {
  const { error } = await supabase.rpc('respond_friendship', {
    p_friendship_id: friendshipId,
    p_accept: accept,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_friendship', {
    p_friendship_id: friendshipId,
  });
  if (error) {
    throw new Error(error.message);
  }
}
