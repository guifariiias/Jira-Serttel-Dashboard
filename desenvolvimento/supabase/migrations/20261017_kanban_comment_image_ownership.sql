-- Limit comment-image uploads and deletion to the owner of the task comment.
-- Image paths use: <task UUID>/<comment UUID>/<image UUID>.<extension>.
DROP POLICY IF EXISTS kanban_comment_images_authenticated_insert ON storage.objects;

CREATE POLICY kanban_comment_images_authenticated_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'kanban-comment-images'
    AND EXISTS (
      SELECT 1 FROM public.kanban_comments c
       WHERE c.id::TEXT = (storage.foldername(name))[2]
         AND c.task_id::TEXT = (storage.foldername(name))[1]
         AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS kanban_comment_images_authenticated_delete ON storage.objects;

CREATE POLICY kanban_comment_images_authenticated_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'kanban-comment-images'
    AND EXISTS (
      SELECT 1 FROM public.kanban_comments c
       WHERE c.id::TEXT = (storage.foldername(name))[2]
         AND c.task_id::TEXT = (storage.foldername(name))[1]
         AND c.user_id = auth.uid()
    )
  );
