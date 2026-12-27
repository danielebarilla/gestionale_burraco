-- Aggiunge il montepremi ai tornei. Da eseguire una volta in Supabase > SQL Editor.
-- Non tocca i dati né i permessi esistenti. Chi parte da schema.sql ce l'ha già.
alter table public.tournaments add column if not exists prize jsonb;
notify pgrst, 'reload schema';
