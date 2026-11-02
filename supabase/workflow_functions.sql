-- ==============================================================
-- SCRUTINY BOARD SYSTEM - WORKFLOW FUNCTIONS / EXISTING DB PATCH
-- Apply this after the 19 tables and security scripts are installed.
-- Safe to run repeatedly. Does not drop tables or existing records.
-- ==============================================================

BEGIN;

-- Make sure authenticated clients can execute public workflow RPCs.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Keep document metadata tied to a submission the caller may view.
DROP POLICY IF EXISTS documents_read ON public.documents;
CREATE POLICY documents_read
ON public.documents
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.paper_versions pv
    WHERE pv.version_id = documents.version_id
      AND private.can_view_submission(pv.submission_id)
  )
);

-- 1. Examiner submits a complete draft (must include a question-paper PDF).
CREATE OR REPLACE FUNCTION public.submit_paper(p_submission_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_examiner UUID;
  v_status TEXT;
  v_version UUID;
BEGIN
  SELECT examiner_id, status
    INTO v_examiner, v_status
  FROM public.paper_submissions
  WHERE submission_id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Paper submission not found';
  END IF;
  IF v_examiner <> (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'Only the assigned examiner can submit this paper';
  END IF;
  IF v_status NOT IN ('draft', 'correction_required') THEN
    RAISE EXCEPTION 'This paper is not in a submittable state';
  END IF;

  SELECT version_id INTO v_version
  FROM public.paper_versions
  WHERE submission_id = p_submission_id
  ORDER BY version_number DESC
  LIMIT 1;

  IF v_version IS NULL THEN
    RAISE EXCEPTION 'Upload a paper version before submitting';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.documents
    WHERE version_id = v_version
      AND document_type = 'question_paper'
  ) THEN
    RAISE EXCEPTION 'A question paper PDF is required before submission';
  END IF;

  UPDATE public.paper_submissions
  SET status = 'submitted', submitted_at = NOW(), updated_at = NOW()
  WHERE submission_id = p_submission_id;

  INSERT INTO public.audit_logs(user_id, action, entity_table, entity_id, details)
  VALUES ((SELECT auth.uid()), 'paper_submitted', 'paper_submissions', p_submission_id,
          jsonb_build_object('version_id', v_version));
END;
$$;

-- 2. Administrator or examination officer assigns a moderator.
CREATE OR REPLACE FUNCTION public.assign_moderator(
  p_submission_id UUID,
  p_moderator_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status TEXT;
BEGIN
  IF NOT (private.has_role('system_admin') OR private.has_role('examination_officer')) THEN
    RAISE EXCEPTION 'You are not authorised to assign moderators';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.user_id
    JOIN public.roles r ON r.role_id = ur.role_id
    WHERE p.user_id = p_moderator_id
      AND p.is_active = TRUE
      AND r.role_code = 'moderator'
  ) THEN
    RAISE EXCEPTION 'Selected user is not an active moderator';
  END IF;

  SELECT status INTO v_status
  FROM public.paper_submissions
  WHERE submission_id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Paper submission not found'; END IF;
  IF v_status <> 'submitted' THEN
    RAISE EXCEPTION 'Only submitted papers can be assigned for moderation';
  END IF;

  UPDATE public.paper_submissions
  SET assigned_moderator_id = p_moderator_id,
      status = 'under_moderation',
      updated_at = NOW()
  WHERE submission_id = p_submission_id;

  INSERT INTO public.audit_logs(user_id, action, entity_table, entity_id, details)
  VALUES ((SELECT auth.uid()), 'moderator_assigned', 'paper_submissions', p_submission_id,
          jsonb_build_object('moderator_id', p_moderator_id));
END;
$$;

-- 3. Moderator finalises a review already inserted against a version.
CREATE OR REPLACE FUNCTION public.complete_moderation_review(p_review_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_submission UUID;
  v_moderator UUID;
  v_recommendation TEXT;
  v_assigned_moderator UUID;
  v_status TEXT;
BEGIN
  SELECT pv.submission_id, mr.moderator_id, mr.recommendation,
         ps.assigned_moderator_id, ps.status
    INTO v_submission, v_moderator, v_recommendation,
         v_assigned_moderator, v_status
  FROM public.moderation_reviews mr
  JOIN public.paper_versions pv ON pv.version_id = mr.version_id
  JOIN public.paper_submissions ps ON ps.submission_id = pv.submission_id
  WHERE mr.review_id = p_review_id
  FOR UPDATE OF ps;

  IF NOT FOUND THEN RAISE EXCEPTION 'Moderation review not found'; END IF;
  IF v_moderator <> (SELECT auth.uid()) OR v_assigned_moderator <> (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'Only the assigned moderator can complete this review';
  END IF;
  IF v_status <> 'under_moderation' THEN
    RAISE EXCEPTION 'This submission is no longer under moderation';
  END IF;

  UPDATE public.paper_submissions
  SET status = CASE v_recommendation
      WHEN 'recommended_for_scrutiny' THEN 'moderation_recommended'
      WHEN 'correction_required' THEN 'correction_required'
      WHEN 'rejected' THEN 'rejected'
      ELSE status
    END,
    updated_at = NOW()
  WHERE submission_id = v_submission;

  INSERT INTO public.audit_logs(user_id, action, entity_table, entity_id, details)
  VALUES ((SELECT auth.uid()), 'moderation_completed', 'paper_submissions', v_submission,
          jsonb_build_object('review_id', p_review_id, 'recommendation', v_recommendation));
END;
$$;

-- Prevent a paper being decided twice at the same meeting.
CREATE UNIQUE INDEX IF NOT EXISTS uq_scrutiny_decision_meeting_submission
ON public.scrutiny_decisions(meeting_id, submission_id);

-- 4. Board secretary/chairperson records the decision on an agenda version.
CREATE OR REPLACE FUNCTION public.record_scrutiny_decision(
  p_submission_id UUID,
  p_version_id UUID,
  p_meeting_id UUID,
  p_decision_status TEXT,
  p_comments TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_decision_id UUID;
  v_status TEXT;
BEGIN
  IF NOT private.is_board_officer_for_meeting(p_meeting_id) THEN
    RAISE EXCEPTION 'Only the board chairperson, secretary or system administrator can record a decision';
  END IF;
  IF p_decision_status NOT IN ('approved', 'correction_required', 'rejected', 'deferred') THEN
    RAISE EXCEPTION 'Invalid scrutiny decision';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.meeting_agenda_items mai
    WHERE mai.meeting_id = p_meeting_id
      AND mai.submission_id = p_submission_id
      AND mai.version_id = p_version_id
  ) THEN
    RAISE EXCEPTION 'This paper version is not on the selected meeting agenda';
  END IF;

  SELECT status INTO v_status
  FROM public.paper_submissions
  WHERE submission_id = p_submission_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Paper submission not found'; END IF;
  IF v_status NOT IN ('moderation_recommended', 'under_scrutiny') THEN
    RAISE EXCEPTION 'Only papers recommended by moderation can receive a board decision';
  END IF;

  INSERT INTO public.scrutiny_decisions(
    submission_id, version_id, meeting_id, decided_by, decision_status, comments
  ) VALUES (
    p_submission_id, p_version_id, p_meeting_id, (SELECT auth.uid()), p_decision_status, p_comments
  ) RETURNING decision_id INTO v_decision_id;

  UPDATE public.paper_submissions
  SET status = CASE p_decision_status
      WHEN 'approved' THEN 'approved'
      WHEN 'correction_required' THEN 'correction_required'
      WHEN 'rejected' THEN 'rejected'
      WHEN 'deferred' THEN 'under_scrutiny'
    END,
    updated_at = NOW()
  WHERE submission_id = p_submission_id;

  INSERT INTO public.audit_logs(user_id, action, entity_table, entity_id, details)
  VALUES ((SELECT auth.uid()), 'scrutiny_decision_recorded', 'paper_submissions', p_submission_id,
          jsonb_build_object('decision_id', v_decision_id, 'meeting_id', p_meeting_id,
                             'decision_status', p_decision_status));
  RETURN v_decision_id;
END;
$$;

-- 5. Examination officer releases an approved paper.
CREATE OR REPLACE FUNCTION public.release_approved_paper(p_submission_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status TEXT;
BEGIN
  IF NOT (private.has_role('system_admin') OR private.has_role('examination_officer')) THEN
    RAISE EXCEPTION 'You are not authorised to release examination papers';
  END IF;

  SELECT status INTO v_status
  FROM public.paper_submissions
  WHERE submission_id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Paper submission not found'; END IF;
  IF v_status <> 'approved' THEN
    RAISE EXCEPTION 'Only approved papers can be released';
  END IF;

  UPDATE public.paper_submissions
  SET status = 'released', updated_at = NOW()
  WHERE submission_id = p_submission_id;

  INSERT INTO public.audit_logs(user_id, action, entity_table, entity_id, details)
  VALUES ((SELECT auth.uid()), 'paper_released', 'paper_submissions', p_submission_id, '{}'::jsonb);
END;
$$;

-- Do not expose workflow functions to anonymous users.
REVOKE ALL ON FUNCTION public.submit_paper(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.assign_moderator(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_moderation_review(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_scrutiny_decision(UUID, UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.release_approved_paper(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.submit_paper(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_moderator(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_moderation_review(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_scrutiny_decision(UUID, UUID, UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.release_approved_paper(UUID) TO authenticated;

-- Ensure the private PDF bucket and its object policies exist.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('exam-papers', 'exam-papers', FALSE, 20971520, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE
SET public = FALSE,
    file_size_limit = 20971520,
    allowed_mime_types = ARRAY['application/pdf'];

DROP POLICY IF EXISTS exam_papers_read_authorized ON storage.objects;
CREATE POLICY exam_papers_read_authorized
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'exam-papers'
  AND EXISTS (
    SELECT 1 FROM public.paper_versions pv
    WHERE pv.version_id::text = split_part(name, '/', 1)
      AND private.can_view_submission(pv.submission_id)
  )
);

DROP POLICY IF EXISTS exam_papers_upload_own ON storage.objects;
CREATE POLICY exam_papers_upload_own
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'exam-papers'
  AND position('/' IN name) > 0
  AND split_part(name, '/', 2) <> ''
  AND name !~ '(^|/)\.\.?(/|$)'
  AND EXISTS (
    SELECT 1
    FROM public.paper_versions pv
    JOIN public.paper_submissions ps ON ps.submission_id = pv.submission_id
    WHERE pv.version_id::text = split_part(name, '/', 1)
      AND pv.uploaded_by = (SELECT auth.uid())
      AND ps.examiner_id = (SELECT auth.uid())
      AND ps.status IN ('draft', 'correction_required')
  )
);

COMMIT;
