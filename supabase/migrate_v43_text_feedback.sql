-- v43: a client can send plain written feedback on an exercise, no video needed.
-- A row needs either a video or a written message. Existing video rows are untouched. Re-runnable.
alter table public.exercise_videos alter column video_path drop not null;
alter table public.exercise_videos drop constraint if exists exercise_videos_needs_content;
alter table public.exercise_videos add constraint exercise_videos_needs_content
  check (video_path is not null or length(btrim(question)) > 0);
