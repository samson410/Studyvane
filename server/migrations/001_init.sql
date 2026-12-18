CREATE TYPE user_role AS ENUM ('student','course_rep','lecturer','department_admin','super_admin');

CREATE TABLE institutions (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  institution_id INT NOT NULL REFERENCES institutions(id),
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  department TEXT,
  level INT CHECK (level IN (100,200,300,400,500,600)),
  role user_role NOT NULL DEFAULT 'student',
  requested_role user_role CHECK (requested_role IN ('course_rep','lecturer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE courses (
  id SERIAL PRIMARY KEY,
  institution_id INT NOT NULL REFERENCES institutions(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  level INT NOT NULL CHECK (level IN (100,200,300,400,500,600)),
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (institution_id, code)
);

CREATE TABLE enrolments (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, course_id)
);

CREATE TABLE notes (
  id SERIAL PRIMARY KEY,
  course_id INT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  uploaded_by INT REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  file_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
