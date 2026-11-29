-- Event-log harvester / materializer.
-- The event log is the source of truth; these functions expand pending events
-- into the projection tables. Only explicitly registered product collections
-- are projectable. Auth, billing, waitlist and public-share tables are never
-- accepted from client sync events.

CREATE OR REPLACE FUNCTION projection_skip_collection(p_collection_id text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT left(p_collection_id, 2) = '__'
      OR p_collection_id IN (
        'settings',
        'resumeAiChat',
        'resumeAiConversation',
        'resumeAiMessage'
      );
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION projection_table_for(p_collection_id text)
RETURNS regclass LANGUAGE sql STABLE AS $$
  SELECT CASE p_collection_id
    WHEN 'resume' THEN 'public.resume'::regclass
    WHEN 'resumeExperience' THEN 'public.resume_experience'::regclass
    WHEN 'resumeExperienceBullet' THEN 'public.resume_experience_bullet'::regclass
    WHEN 'resumeEducation' THEN 'public.resume_education'::regclass
    WHEN 'resumeEducationBullet' THEN 'public.resume_education_bullet'::regclass
    WHEN 'resumeSkillGroup' THEN 'public.resume_skill_group'::regclass
    WHEN 'resumeSkill' THEN 'public.resume_skill'::regclass
    WHEN 'resumeContact' THEN 'public.resume_contact'::regclass
    WHEN 'resumeProject' THEN 'public.resume_project'::regclass
    WHEN 'resumeSummary' THEN 'public.resume_summary'::regclass
    WHEN 'resumeNote' THEN 'public.resume_note'::regclass
    WHEN 'resumeLink' THEN 'public.resume_link'::regclass
    WHEN 'resumeLanguage' THEN 'public.resume_language'::regclass
    WHEN 'resumeCertification' THEN 'public.resume_certification'::regclass
    WHEN 'resumeVolunteer' THEN 'public.resume_volunteer'::regclass
    WHEN 'resumeTalk' THEN 'public.resume_talk'::regclass
    WHEN 'savedProject' THEN 'public.saved_project'::regclass
    WHEN 'job' THEN 'public.job'::regclass
    WHEN 'coverLetter' THEN 'public.cover_letter'::regclass
    WHEN 'applicationAnswer' THEN 'public.application_answer'::regclass
    WHEN 'assistantSkill' THEN 'public.assistant_skill'::regclass
    ELSE NULL
  END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION materialize_sync_event(p_event sync_event)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  v_table_name text;
  v_table regclass;
  v_payload jsonb;
  v_parent_table text;
  v_parent_column text;
  v_parent_id text;
  v_existing_parent_id text;
  v_owner_check integer;
  v_insert_columns text;
  v_update_columns text;
  v_row_count integer;
BEGIN
  IF projection_skip_collection(p_event.collection_id) THEN
    RETURN true;
  END IF;

  v_table := projection_table_for(p_event.collection_id);
  IF v_table IS NULL THEN
    RAISE EXCEPTION 'unmapped collection: %', p_event.collection_id
      USING ERRCODE = '23514';
  END IF;
  SELECT relname INTO v_table_name FROM pg_class WHERE oid = v_table;

  IF p_event.collection_id = 'resumeExperienceBullet' THEN
    v_parent_table := 'resume_experience';
    v_parent_column := 'experience_id';
  ELSIF p_event.collection_id = 'resumeEducationBullet' THEN
    v_parent_table := 'resume_education';
    v_parent_column := 'education_id';
  END IF;

  IF p_event.type = 'delete' THEN
    IF v_parent_table IS NOT NULL THEN
      EXECUTE format(
        'DELETE FROM %s child USING %s parent '
        'WHERE child.id = $1 AND child.%I = parent.id AND parent.user_id = $2',
        v_table, v_parent_table, v_parent_column
      ) USING p_event.key, p_event.user_id;
    ELSE
      EXECUTE format('DELETE FROM %s WHERE id = $1 AND user_id = $2', v_table)
        USING p_event.key, p_event.user_id;
    END IF;
    RETURN FOUND;
  END IF;

  -- Payload keys are camelCase and timestamps are epoch milliseconds, matching
  -- the shape SyncPushService receives. Translate both before populating the row.
  SELECT jsonb_object_agg(
           lower(regexp_replace(e.key, '([A-Z])', '_\1', 'g')),
           CASE
             WHEN c.data_type = 'timestamp with time zone'
                  AND jsonb_typeof(e.value) = 'number'
               THEN to_jsonb(to_char(
                      to_timestamp(e.value::text::numeric / 1000.0) AT TIME ZONE 'UTC',
                      'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
                    ))
             ELSE e.value
           END
         )
    INTO v_payload
    FROM jsonb_each(p_event.payload) AS e(key, value)
    LEFT JOIN information_schema.columns AS c
      ON c.table_schema = 'public'
     AND c.table_name = v_table_name
     AND c.column_name = lower(regexp_replace(e.key, '([A-Z])', '_\1', 'g'));

  v_payload := coalesce(v_payload, '{}'::jsonb) || jsonb_build_object('id', p_event.key);
  IF v_parent_table IS NULL THEN
    v_payload := v_payload || jsonb_build_object('user_id', p_event.user_id);
  END IF;

  IF v_parent_table IS NOT NULL THEN
    v_parent_id := nullif(v_payload ->> v_parent_column, '');
    IF p_event.type = 'update' AND v_parent_id IS NULL THEN
      EXECUTE format(
        'SELECT child.%I FROM %s child JOIN %s parent ON parent.id = child.%I '
        'WHERE child.id = $1 AND parent.user_id = $2 FOR UPDATE OF parent',
        v_parent_column, v_table, v_parent_table, v_parent_column
      ) INTO v_existing_parent_id USING p_event.key, p_event.user_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'projection row was not applied (owner mismatch)';
      END IF;
      v_parent_id := v_existing_parent_id;
    END IF;
    IF v_parent_id IS NULL THEN
      RAISE EXCEPTION 'missing parent id for %', p_event.collection_id;
    END IF;

    EXECUTE format(
      'SELECT 1 FROM %s WHERE id = $1 AND user_id = $2 FOR UPDATE',
      v_parent_table
    ) INTO v_owner_check USING v_parent_id, p_event.user_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'projection parent was not applied (owner mismatch)';
    END IF;
    v_payload := v_payload || jsonb_build_object(v_parent_column, v_parent_id);

    IF p_event.type = 'update' THEN
      EXECUTE format(
        'SELECT 1 FROM %s child JOIN %s parent ON parent.id = child.%I '
        'WHERE child.id = $1 AND parent.user_id = $2 FOR UPDATE OF parent',
        v_table, v_parent_table, v_parent_column
      ) INTO v_owner_check USING p_event.key, p_event.user_id;
      IF NOT FOUND THEN
        EXECUTE format('SELECT 1 FROM %s WHERE id = $1', v_table)
          INTO v_owner_check USING p_event.key;
        IF FOUND THEN
          RAISE EXCEPTION 'projection row was not applied (owner mismatch)';
        END IF;
      END IF;
    END IF;
  END IF;

  -- Only columns present in the payload are written; missing columns keep their
  -- database defaults on insert and stay untouched on update.
  SELECT string_agg(format('%I', column_name), ', ' ORDER BY ordinal_position)
    INTO v_insert_columns
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = v_table_name
     AND column_name <> 'embedding'
     AND (
       column_name = 'id'
       OR (v_parent_table IS NULL AND column_name = 'user_id')
       OR (v_parent_table IS NOT NULL AND column_name = v_parent_column)
       OR column_name = ANY (SELECT jsonb_object_keys(v_payload))
     );

  SELECT string_agg(
           format('%I = EXCLUDED.%I', column_name, column_name),
           ', ' ORDER BY ordinal_position
         )
    INTO v_update_columns
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = v_table_name
     AND column_name = ANY (SELECT jsonb_object_keys(v_payload))
     AND column_name NOT IN ('id', 'user_id', 'embedding');

  IF v_parent_table IS NOT NULL THEN
    EXECUTE format(
      'INSERT INTO %s (%s) SELECT %s FROM jsonb_populate_record(NULL::%s, $1) '
      'WHERE EXISTS (SELECT 1 FROM %s parent WHERE parent.id = ($1::jsonb ->> %L) AND parent.user_id = $2) '
      'ON CONFLICT (id) DO UPDATE SET %s '
      'WHERE EXISTS (SELECT 1 FROM %s parent WHERE parent.id = EXCLUDED.%I AND parent.user_id = $2) '
      'AND EXISTS (SELECT 1 FROM %s child JOIN %s existing_parent ON existing_parent.id = child.%I '
      'WHERE child.id = EXCLUDED.id AND existing_parent.user_id = $2) RETURNING 1',
      v_table,
      v_insert_columns,
      v_insert_columns,
      v_table,
      v_parent_table,
      v_parent_column,
      coalesce(v_update_columns, 'id = EXCLUDED.id'),
      v_parent_table,
      v_parent_column,
      v_table,
      v_parent_table,
      v_parent_column
    ) USING v_payload, p_event.user_id;
  ELSE
    EXECUTE format(
      'INSERT INTO %s (%s) SELECT %s FROM jsonb_populate_record(NULL::%s, $1) '
      'ON CONFLICT (id) DO UPDATE SET %s WHERE %s.user_id = EXCLUDED.user_id RETURNING 1',
      v_table,
      v_insert_columns,
      v_insert_columns,
      v_table,
      coalesce(v_update_columns, 'id = EXCLUDED.id'),
      v_table
    ) USING v_payload;
  END IF;

  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  RETURN v_row_count > 0;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION harvest_pending(p_limit integer DEFAULT 500)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_event sync_event;
  v_applied boolean := false;
  v_attempts integer;
  v_error text;
  v_max_seq bigint;
  v_pending integer := 0;
  v_processed integer := 0;
BEGIN
  -- Serialize all harvesters so global_seq is applied in order. SKIP LOCKED then
  -- only protects against non-cooperating legacy projectors during a rollout.
  PERFORM pg_advisory_xact_lock(hashtext('ajr:projection'));

  FOR v_event IN
    SELECT * FROM sync_event
     WHERE projected_at IS NULL
       AND projection_failed_at IS NULL
     ORDER BY global_seq
     LIMIT p_limit
     FOR UPDATE SKIP LOCKED
  LOOP
    IF projection_skip_collection(v_event.collection_id) THEN
      UPDATE sync_event
         SET projected_at = now(), projection_attempts = 0, projection_error = NULL
       WHERE global_seq = v_event.global_seq;
      v_processed := v_processed + 1;
      CONTINUE;
    END IF;

    IF projection_table_for(v_event.collection_id) IS NULL THEN
      UPDATE sync_event
         SET projected_at = now(), projection_attempts = 3,
             projection_failed_at = now(),
             projection_error = 'unmapped collection: ' || v_event.collection_id
       WHERE global_seq = v_event.global_seq;
      v_processed := v_processed + 1;
      RAISE WARNING 'sync.projection_gave_up %', jsonb_build_object(
        'globalSeq', v_event.global_seq, 'eventId', v_event.event_id,
        'error', 'unmapped collection: ' || v_event.collection_id
      );
      CONTINUE;
    END IF;

    v_applied := false;
    v_error := NULL;
    v_attempts := v_event.projection_attempts + 1;
    BEGIN
      v_applied := materialize_sync_event(v_event);
      IF NOT v_applied THEN
        RAISE EXCEPTION 'projection row was not applied (owner mismatch)';
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_applied := false;
      v_error := left(SQLERRM, 500);
    END;

    IF v_applied THEN
      UPDATE sync_event
         SET projected_at = now(), projection_attempts = 0,
             projection_failed_at = NULL, projection_error = NULL
       WHERE global_seq = v_event.global_seq;
      v_processed := v_processed + 1;
      IF v_event.collection_id = 'resume' AND v_event.type = 'insert' THEN
        INSERT INTO sync_projection_charge (
          id, event_id, user_id, resume_id, created_at
        ) VALUES (
          gen_random_uuid()::text, v_event.event_id, v_event.user_id, v_event.key,
          v_event.server_timestamp
        ) ON CONFLICT (event_id) DO NOTHING;
      END IF;
    ELSIF v_attempts >= 3 THEN
      UPDATE sync_event
         SET projected_at = now(), projection_attempts = v_attempts,
             projection_failed_at = now(), projection_error = v_error
       WHERE global_seq = v_event.global_seq;
      v_processed := v_processed + 1;
      RAISE WARNING 'sync.projection_gave_up %', jsonb_build_object(
        'globalSeq', v_event.global_seq, 'eventId', v_event.event_id, 'error', v_error
      );
    ELSE
      UPDATE sync_event
         SET projection_attempts = v_attempts, projection_error = v_error
       WHERE global_seq = v_event.global_seq;
      RAISE WARNING 'sync.projection_failed %', jsonb_build_object(
        'globalSeq', v_event.global_seq, 'eventId', v_event.event_id, 'error', v_error
      );
    END IF;
  END LOOP;

  SELECT count(*)::int INTO v_pending
    FROM sync_event
   WHERE projected_at IS NULL AND projection_failed_at IS NULL;

  SELECT coalesce(min(global_seq) - 1, (SELECT max(global_seq) FROM sync_event))
    INTO v_max_seq
    FROM sync_event
   WHERE projected_at IS NULL;

  INSERT INTO sync_backend (id, backend_id, last_projected_seq)
  VALUES (1, gen_random_uuid()::text, 0)
  ON CONFLICT (id) DO NOTHING;
  UPDATE sync_backend
     SET last_projected_seq = GREATEST(last_projected_seq, coalesce(v_max_seq, 0))
   WHERE id = 1;

  RETURN jsonb_build_object(
    'processed', v_processed,
    'pending', v_pending,
    'drained', v_pending = 0
  );
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION requeue_failed_events(p_user_id text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_count integer;
BEGIN
  -- Replay from the first failed event for each affected user. Replaying later
  -- events restores total order when a repaired event is older than projected
  -- events for the same row.
  WITH failed AS (
    SELECT user_id, min(global_seq) AS first_seq
      FROM sync_event
     WHERE projection_failed_at IS NOT NULL
       AND (p_user_id IS NULL OR user_id = p_user_id)
     GROUP BY user_id
  )
  UPDATE sync_event event
     SET projected_at = NULL, projection_attempts = 0,
         projection_failed_at = NULL, projection_error = NULL
    FROM failed
   WHERE event.user_id = failed.user_id
     AND event.global_seq >= failed.first_seq;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;
