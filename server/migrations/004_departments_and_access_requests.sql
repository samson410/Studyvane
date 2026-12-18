CREATE TABLE faculties (
  id SERIAL PRIMARY KEY,
  institution_id INT NOT NULL REFERENCES institutions(id),
  name TEXT NOT NULL,
  UNIQUE (institution_id, name)
);

CREATE TABLE departments (
  id SERIAL PRIMARY KEY,
  institution_id INT NOT NULL REFERENCES institutions(id),
  faculty_id INT NOT NULL REFERENCES faculties(id),
  name TEXT NOT NULL,
  aliases TEXT[] NOT NULL DEFAULT '{}', -- other spellings, for AI matching later
  UNIQUE (institution_id, name)
);

-- Departments are now a fixed list; requests live in their own table (the old requested_role column goes).
ALTER TABLE users
  DROP COLUMN department,
  DROP COLUMN requested_role,
  ADD COLUMN department_id INT REFERENCES departments(id),
  ADD COLUMN phone TEXT,
  ADD COLUMN is_owner BOOLEAN NOT NULL DEFAULT false,
  -- class rep scope, set only by a super admin: department + intake year (the level is worked out from the year)
  ADD COLUMN staff_department_id INT REFERENCES departments(id),
  ADD COLUMN staff_intake_year INT,
  ADD COLUMN staff_position TEXT CHECK (staff_position IN ('rep', 'assistant'));

CREATE UNIQUE INDEX one_owner ON users (is_owner) WHERE is_owner;

-- one class rep and one assistant per department and class
CREATE UNIQUE INDEX one_class_rep_slot ON users (staff_department_id, staff_intake_year, staff_position) WHERE role = 'course_rep';
ALTER TABLE users ADD CONSTRAINT class_rep_has_scope CHECK (
  role <> 'course_rep' OR (staff_department_id IS NOT NULL AND staff_intake_year IS NOT NULL AND staff_position IS NOT NULL)
);

CREATE TABLE access_requests (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_role user_role NOT NULL CHECK (requested_role IN ('course_rep', 'lecturer')),
  phone TEXT NOT NULL,
  answers JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by INT REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ
);

-- at most one pending request per person
CREATE UNIQUE INDEX one_pending_request ON access_requests (user_id) WHERE status = 'pending';
