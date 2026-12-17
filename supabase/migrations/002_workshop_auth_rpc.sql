-- ============================================================================
-- Shiva Radium & Digital — Atomic Workshop + Auth Account RPCs
-- ============================================================================
-- Allows an authenticated Admin to create, update, and delete workshop login
-- accounts directly in Supabase Auth + `shiva_radium.workshops` + `shiva_radium.users`
-- without signing out the Admin session.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION shiva_radium.create_workshop_account(
  p_name text,
  p_contact text,
  p_mobile text,
  p_email text,
  p_address text,
  p_active boolean,
  p_password text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = shiva_radium, auth, extensions, public
AS $$
DECLARE
  v_caller shiva_radium.users;
  v_workshop_id uuid;
  v_auth_id uuid := gen_random_uuid();
  v_instance_id uuid := coalesce(
    (SELECT instance_id FROM auth.users LIMIT 1),
    '00000000-0000-0000-0000-000000000000'::uuid
  );
  v_email text := lower(trim(p_email));
BEGIN
  v_caller := shiva_radium.current_app_user();
  IF v_caller.id IS NULL OR v_caller.role <> 'admin' THEN
    RAISE EXCEPTION 'Only an administrator can create workshops.';
  END IF;

  IF length(trim(coalesce(p_password, ''))) < 8 THEN
    RAISE EXCEPTION 'Password must be at least 8 characters.';
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE email = v_email) THEN
    RAISE EXCEPTION 'This email is already registered.';
  END IF;

  INSERT INTO shiva_radium.workshops (name, contact, mobile, email, address, active)
  VALUES (trim(p_name), trim(p_contact), p_mobile, v_email, coalesce(trim(p_address), ''), p_active)
  RETURNING id INTO v_workshop_id;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, confirmation_token, recovery_token, email_change_token_new, email_change,
    raw_app_meta_data, raw_user_meta_data, is_sso_user, created_at, updated_at
  ) VALUES (
    v_instance_id,
    v_auth_id,
    'authenticated',
    'authenticated',
    v_email,
    extensions.crypt(trim(p_password), extensions.gen_salt('bf', 10)),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'sub', v_auth_id::text,
      'email', v_email,
      'email_verified', true,
      'phone_verified', false,
      'name', trim(p_contact),
      'role', 'workshop'
    ),
    false,
    now(),
    now()
  );

  INSERT INTO auth.identities (
    id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) VALUES (
    gen_random_uuid(),
    v_auth_id,
    v_auth_id::text,
    jsonb_build_object(
      'sub', v_auth_id::text,
      'email', v_email,
      'email_verified', true,
      'phone_verified', false
    ),
    'email',
    now(),
    now(),
    now()
  );

  INSERT INTO shiva_radium.users (auth_user_id, name, email, password_hash, role, workshop_id, active)
  VALUES (v_auth_id, trim(p_contact), v_email, 'managed-by-supabase-auth', 'workshop', v_workshop_id, p_active);

  RETURN v_workshop_id;
END;
$$;

CREATE OR REPLACE FUNCTION shiva_radium.update_workshop_account(
  p_workshop_id uuid,
  p_name text,
  p_contact text,
  p_mobile text,
  p_email text,
  p_address text,
  p_active boolean,
  p_password text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = shiva_radium, auth, extensions, public
AS $$
DECLARE
  v_caller shiva_radium.users;
  v_email text := lower(trim(p_email));
  v_auth_id uuid;
  v_instance_id uuid := coalesce(
    (SELECT instance_id FROM auth.users LIMIT 1),
    '00000000-0000-0000-0000-000000000000'::uuid
  );
BEGIN
  v_caller := shiva_radium.current_app_user();
  IF v_caller.id IS NULL OR v_caller.role <> 'admin' THEN
    RAISE EXCEPTION 'Only an administrator can update workshops.';
  END IF;

  UPDATE shiva_radium.workshops
  SET name = trim(p_name),
      contact = trim(p_contact),
      mobile = p_mobile,
      email = v_email,
      address = coalesce(trim(p_address), ''),
      active = p_active
  WHERE id = p_workshop_id;

  SELECT auth_user_id INTO v_auth_id
  FROM shiva_radium.users
  WHERE workshop_id = p_workshop_id
  LIMIT 1;

  UPDATE shiva_radium.users
  SET name = trim(p_contact),
      email = v_email,
      active = p_active
  WHERE workshop_id = p_workshop_id;

  IF v_auth_id IS NOT NULL THEN
    UPDATE auth.users
    SET email = v_email,
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        encrypted_password = CASE
          WHEN p_password IS NOT NULL AND length(trim(p_password)) >= 8
          THEN extensions.crypt(trim(p_password), extensions.gen_salt('bf', 10))
          ELSE encrypted_password
        END,
        updated_at = now()
    WHERE id = v_auth_id;
  ELSE
    SELECT id INTO v_auth_id FROM auth.users WHERE email = v_email LIMIT 1;

    IF v_auth_id IS NULL AND p_password IS NOT NULL AND length(trim(p_password)) >= 8 THEN
      v_auth_id := gen_random_uuid();
      INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, confirmation_token, recovery_token, email_change_token_new, email_change,
        raw_app_meta_data, raw_user_meta_data, is_sso_user, created_at, updated_at
      ) VALUES (
        v_instance_id,
        v_auth_id,
        'authenticated',
        'authenticated',
        v_email,
        extensions.crypt(trim(p_password), extensions.gen_salt('bf', 10)),
        now(),
        '',
        '',
        '',
        '',
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object(
          'sub', v_auth_id::text,
          'email', v_email,
          'email_verified', true,
          'phone_verified', false,
          'name', trim(p_contact),
          'role', 'workshop'
        ),
        false,
        now(),
        now()
      );

      INSERT INTO auth.identities (
        id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
      ) VALUES (
        gen_random_uuid(),
        v_auth_id,
        v_auth_id::text,
        jsonb_build_object(
          'sub', v_auth_id::text,
          'email', v_email,
          'email_verified', true,
          'phone_verified', false
        ),
        'email',
        now(),
        now(),
        now()
      );
    ELSIF v_auth_id IS NOT NULL AND p_password IS NOT NULL AND length(trim(p_password)) >= 8 THEN
      UPDATE auth.users
      SET email_confirmed_at = coalesce(email_confirmed_at, now()),
          encrypted_password = extensions.crypt(trim(p_password), extensions.gen_salt('bf', 10)),
          updated_at = now()
      WHERE id = v_auth_id;
    END IF;

    IF v_auth_id IS NOT NULL THEN
      INSERT INTO shiva_radium.users (auth_user_id, name, email, password_hash, role, workshop_id, active)
      VALUES (v_auth_id, trim(p_contact), v_email, 'managed-by-supabase-auth', 'workshop', p_workshop_id, p_active)
      ON CONFLICT (email) DO UPDATE
      SET auth_user_id = EXCLUDED.auth_user_id,
          name = EXCLUDED.name,
          workshop_id = EXCLUDED.workshop_id,
          active = EXCLUDED.active;
    END IF;
  END IF;

  RETURN p_workshop_id;
END;
$$;

CREATE OR REPLACE FUNCTION shiva_radium.delete_workshop_account(p_workshop_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = shiva_radium, auth, public
AS $$
DECLARE
  v_caller shiva_radium.users;
  v_auth_id uuid;
BEGIN
  v_caller := shiva_radium.current_app_user();
  IF v_caller.id IS NULL OR v_caller.role <> 'admin' THEN
    RAISE EXCEPTION 'Only an administrator can delete workshops.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM shiva_radium.jobs
    WHERE workshop_id = p_workshop_id AND status IN ('ASSIGNED', 'WORKING', 'READY')
  ) THEN
    RAISE EXCEPTION 'Reassign or complete active jobs before deleting this workshop.';
  END IF;

  SELECT auth_user_id INTO v_auth_id
  FROM shiva_radium.users
  WHERE workshop_id = p_workshop_id
  LIMIT 1;

  DELETE FROM shiva_radium.users WHERE workshop_id = p_workshop_id;
  DELETE FROM shiva_radium.workshops WHERE id = p_workshop_id;
  IF v_auth_id IS NOT NULL THEN
    DELETE FROM auth.users WHERE id = v_auth_id;
  END IF;

  RETURN p_workshop_id;
END;
$$;

GRANT EXECUTE ON FUNCTION shiva_radium.create_workshop_account(text, text, text, text, text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION shiva_radium.update_workshop_account(uuid, text, text, text, text, text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION shiva_radium.delete_workshop_account(uuid) TO authenticated;
