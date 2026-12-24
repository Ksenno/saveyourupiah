-- Security hardening: explicitly revoke anon/public EXECUTE on Phase 2 RPCs
-- Supabase default privileges on schema public grant EXECUTE directly to anon.
revoke execute on function public.update_my_profile(text, text, text, jsonb) from anon, public;
grant execute on function public.update_my_profile(text, text, text, jsonb) to authenticated;

revoke execute on function public.search_users(text, integer) from anon, public;
grant execute on function public.search_users(text, integer) to authenticated;

revoke execute on function public.list_my_friends() from anon, public;
grant execute on function public.list_my_friends() to authenticated;

revoke execute on function public.request_friendship(uuid) from anon, public;
grant execute on function public.request_friendship(uuid) to authenticated;

revoke execute on function public.respond_friendship(uuid, boolean) from anon, public;
grant execute on function public.respond_friendship(uuid, boolean) to authenticated;

revoke execute on function public.remove_friendship(uuid) from anon, public;
grant execute on function public.remove_friendship(uuid) to authenticated;

alter default privileges in schema public revoke execute on functions from anon, public;
