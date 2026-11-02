-- Run in Supabase SQL Editor to inspect the existing installation.
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;

SELECT routine_name
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN (
    'submit_paper', 'assign_moderator', 'complete_moderation_review',
    'record_scrutiny_decision', 'release_approved_paper'
  )
ORDER BY routine_name;

SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'exam-papers';
