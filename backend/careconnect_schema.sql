-- CareConnect database schema
-- PostgreSQL (confirmed) + pgvector extension (must be installed on the database server)
-- Not run yet.

-- 1. Extension for storing vectors (embeddings)
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Everyone who can log in
CREATE TABLE users (
                       id             BIGSERIAL PRIMARY KEY,
                       role           TEXT NOT NULL
                           CHECK (role IN ('volunteer', 'relative', 'manager')),
                       full_name      TEXT NOT NULL,
                       email          TEXT NOT NULL UNIQUE,
                       phone          TEXT NOT NULL,
                       password_hash  TEXT NOT NULL,
                       ui_language    TEXT NOT NULL DEFAULT 'en',
                       theme          TEXT NOT NULL DEFAULT 'light'
                           CHECK (theme IN ('light', 'dark')),
                       consent_at     TIMESTAMPTZ NOT NULL,
                       account_status TEXT NOT NULL DEFAULT 'pending'   -- "Accounts to approve" (volunteers, managers)
                           CHECK (account_status IN ('pending', 'approved', 'declined')),
    -- relatives need no approval: the backend saves them as 'approved' right away
                       created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Data only managers have
--    The first manager is created by the IT team; after that managers approve new accounts.
CREATE TABLE managers (
                          user_id              BIGINT PRIMARY KEY
                              REFERENCES users(id) ON DELETE CASCADE,
                          can_approve_managers BOOLEAN NOT NULL DEFAULT FALSE   -- only some managers (e.g. Sabine) may accept new managers
);

-- 4. Cities (dropdown in the forms, so "Graz" and "graz" cannot both exist)
CREATE TABLE cities (
                        id   SERIAL PRIMARY KEY,
                        name TEXT NOT NULL UNIQUE
);

INSERT INTO cities (name) VALUES ('Linz'), ('Graz');   -- TODO: full list of cities

-- 5. Data only volunteers have
CREATE TABLE volunteers (
                            user_id                    BIGINT PRIMARY KEY
                                REFERENCES users(id) ON DELETE CASCADE,
                            manager_id                 BIGINT                -- the manager who leads this volunteer's group
                                                               REFERENCES managers(user_id) ON DELETE SET NULL,
                            city_id                    INT NOT NULL REFERENCES cities(id),   -- not on the sign-up form yet
                            motivation                 TEXT,                 -- "Why do you want to help?", optional
                            notify_sms_day_before      BOOLEAN NOT NULL DEFAULT TRUE,
                            notify_email_visit_changed BOOLEAN NOT NULL DEFAULT TRUE,
                            notify_email_open_requests BOOLEAN NOT NULL DEFAULT FALSE,
                            embedding                  vector(768)           -- filled after registration, so it can be empty
);

-- 6. List of skills
--    A skill is never deleted while volunteers still have it (the database refuses).
--    An outdated skill is switched off instead: it stays for old volunteers, but the form no longer offers it.
CREATE TABLE skills (
                        id        SERIAL PRIMARY KEY,
                        name      TEXT NOT NULL UNIQUE,
                        is_active BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO skills (name) VALUES ('Patience'), ('Music'), ('Reading aloud');

-- 7. Which volunteer has which skill
CREATE TABLE volunteer_skills (
                                  volunteer_id BIGINT NOT NULL REFERENCES volunteers(user_id) ON DELETE CASCADE,
                                  skill_id     INT    NOT NULL REFERENCES skills(id),
                                  PRIMARY KEY (volunteer_id, skill_id)
);

-- 8. Data only relatives have
CREATE TABLE relatives (
                           user_id BIGINT PRIMARY KEY
                               REFERENCES users(id) ON DELETE CASCADE
);

-- 9. People with dementia
--    They do not log in, so they are not in users.
CREATE TABLE care_recipients (
                                 id              BIGSERIAL PRIMARY KEY,
                                 full_name       TEXT NOT NULL,
                                 birth_year      INT NOT NULL CHECK (birth_year BETWEEN 1900 AND 2100),  -- age is calculated from it
                                 city_id         INT NOT NULL REFERENCES cities(id),
                                 about           TEXT,                 -- "About him"
                                 daily_routine   TEXT,
                                 what_helps      TEXT,
                                 triggers        TEXT,                 -- "Please avoid": must NOT go into the embedding text
                                 topics_enjoyed  TEXT,                 -- "Topics he enjoys"
                                 must_know       TEXT,                 -- "Anything a volunteer must know?"
                                 emergency_name  TEXT NOT NULL,
                                 emergency_phone TEXT NOT NULL,
                                 embedding       vector(768),          -- built from about, what_helps, topics_enjoyed, must_know
                                 created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Which relative is connected to which care recipient
--     Many-to-many: one relative can have several people with dementia, and the other way round.
CREATE TABLE care_recipient_relatives (
                                          care_recipient_id BIGINT NOT NULL
                                              REFERENCES care_recipients(id) ON DELETE CASCADE,
                                          relative_id       BIGINT NOT NULL
                                              REFERENCES relatives(user_id) ON DELETE CASCADE,
                                          relationship      TEXT NOT NULL       -- "You are his or her"
                                              CHECK (relationship IN ('son', 'daughter', 'spouse', 'grandchild', 'other')),  -- TODO: confirm the list
                                          PRIMARY KEY (care_recipient_id, relative_id)
);

-- 11. List of activities (step 1 of "Publish a visit request")
CREATE TABLE activities (
                            id   SERIAL PRIMARY KEY,
                            name TEXT NOT NULL UNIQUE
);

INSERT INTO activities (name) VALUES
                                  ('Walk outside'), ('Music'), ('Conversation and coffee'),
                                  ('Reading together'), ('Something else');

-- 12. Visit requests: one table for the whole life of a visit
--
--     pending_approval -> (manager) -> open -> (volunteer takes it) -> confirmed -> completed
--                                   \-> declined
--     Rescheduled: the volunteer loses the slot automatically and gets a notification.
--       status = 'rescheduled', previous_volunteer_id = old volunteer, volunteer_id = empty.
--       Any volunteer (also the old one) can take it again -> confirmed.
--     "Needs a volunteer" filter = status IN ('open', 'rescheduled')
CREATE TABLE visit_requests (
                                id                    BIGSERIAL PRIMARY KEY,
                                care_recipient_id     BIGINT NOT NULL
                                    REFERENCES care_recipients(id) ON DELETE CASCADE,
                                created_by            BIGINT
                                                             REFERENCES relatives(user_id) ON DELETE SET NULL,  -- "Your contact"
                                title                 TEXT NOT NULL,        -- written by the relative
                                activity_id           INT NOT NULL REFERENCES activities(id),
                                description           TEXT,                 -- "Describe the task", optional
                                starts_at             TIMESTAMPTZ NOT NULL, -- date + start time together
                                duration_minutes      INT NOT NULL CHECK (duration_minutes > 0),
                                meeting_address       TEXT NOT NULL,        -- full address; only volunteers and managers see requests
                                status                TEXT NOT NULL DEFAULT 'pending_approval'
                                    CHECK (status IN ('pending_approval', 'declined', 'open', 'confirmed',
                                                      'rescheduled', 'cancelled', 'completed')),
                                volunteer_id          BIGINT                -- empty while nobody has taken the visit
                                    REFERENCES volunteers(user_id) ON DELETE SET NULL,
                                previous_volunteer_id BIGINT                -- who had the slot before it was rescheduled
                                    REFERENCES volunteers(user_id) ON DELETE SET NULL,
                                created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. "Skills that would help" for a request
CREATE TABLE visit_request_skills (
                                      visit_request_id BIGINT NOT NULL
                                          REFERENCES visit_requests(id) ON DELETE CASCADE,
                                      skill_id         INT NOT NULL REFERENCES skills(id),
                                      PRIMARY KEY (visit_request_id, skill_id)
);

-- 14. Visit reports
--     One report per visit. The author is the visit's volunteer (visit_requests.volunteer_id),
--     so when a volunteer deletes the account the report stays, without the name.
--     TODO: real fields when the report screen exists
CREATE TABLE visit_reports (
                               id               BIGSERIAL PRIMARY KEY,
                               visit_request_id BIGINT NOT NULL UNIQUE
                                   REFERENCES visit_requests(id) ON DELETE CASCADE,
                               report_text      TEXT NOT NULL,
                               created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. Activities a manager suggests to one of their volunteers
CREATE TABLE activity_suggestions (
                                      id           BIGSERIAL PRIMARY KEY,
                                      manager_id   BIGINT
                                                               REFERENCES managers(user_id) ON DELETE SET NULL,    -- suggestion stays if the manager leaves
                                      volunteer_id BIGINT NOT NULL
                                          REFERENCES volunteers(user_id) ON DELETE CASCADE,
                                      activity_id  INT NOT NULL REFERENCES activities(id),
                                      note         TEXT,                  -- optional explanation from the manager
                                      created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 16. Volunteer statistics and badge data
--     A view, not a table: calculated from visit_requests every time it is read.
--     The frontend turns these numbers into badges:
--       "First visit"   -> first_visit_at is not empty
--       "10 visits"     -> completed_visits of 10
--       "1 year with"   -> joined_at
--     Team decision: badges are not stored. If a completed visit later changes status,
--     the numbers go down and a badge can disappear (e.g. back to "9 of 10 done").
CREATE VIEW volunteer_stats AS
SELECT
    v.user_id    AS volunteer_id,
    u.created_at AS joined_at,
    COUNT(*) FILTER (WHERE vr.status = 'confirmed'
                       AND vr.starts_at > now())                      AS upcoming_visits,
    COUNT(*) FILTER (WHERE vr.status = 'completed')                   AS completed_visits,
    COALESCE(SUM(vr.duration_minutes) FILTER (WHERE vr.status = 'completed'), 0)
        / 60.0                                                        AS hours_counted,
    MIN(vr.starts_at) FILTER (WHERE vr.status = 'completed')          AS first_visit_at
FROM volunteers v
         JOIN users u                ON u.id = v.user_id
         LEFT JOIN visit_requests vr ON vr.volunteer_id = v.user_id
GROUP BY v.user_id, u.created_at;

-- 17. Guidelines page (managers edit the texts in the app)
--     The red "In an emergency" box is not here: it stays in the frontend.
CREATE TABLE guidelines (
                            id         SERIAL PRIMARY KEY,
                            title      TEXT NOT NULL,
                            body       TEXT NOT NULL,
                            sort_order INT  NOT NULL UNIQUE,   -- order on the page: 1 = first
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO guidelines (title, body, sort_order) VALUES
    ('Before your first visit',
     'Open the visit in My Visits and read the profile: daily routine, what helps and what to avoid. '
         'Plan one simple activity, for example a short walk. Introduce yourself at every visit.',
     1);
-- TODO: add the texts of "Talking with a person with dementia" (2),
--       "If the person gets upset" (3), "Moving or cancelling a visit" (4)

-- 18. Organisation Info page (one row, managers edit it in the app)
CREATE TABLE organisation (
                              id                      SERIAL PRIMARY KEY,
                              name                    TEXT NOT NULL,
                              address                 TEXT NOT NULL,
                              office_hours            TEXT NOT NULL,   -- text, because it is only shown, never calculated with
                              phone                   TEXT NOT NULL,
                              email                   TEXT NOT NULL,
                              data_protection_officer TEXT NOT NULL
);

INSERT INTO organisation (name, address, office_hours, phone, email, data_protection_officer) VALUES
    ('CareConnect', 'Landstraße 36, 4020 Linz', 'Mon-Fri, 9:00-16:00',
     '+43 732 123 456', 'team@careconnect.at', 'Martin Leitgeb');