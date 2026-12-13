-- CareConnect database schema
-- PostgreSQL (confirmed) + pgvector extension (must be installed on the database server)
-- Part 1: tables. Part 2 (at the end): test data based on our personas.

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

INSERT INTO cities (name) VALUES ('Linz'), ('Graz'), ('Vienna');

-- 4b. Which cities a manager is responsible for
--     A manager approves accounts and requests only for their own cities.
CREATE TABLE manager_cities (
                                manager_id BIGINT NOT NULL REFERENCES managers(user_id) ON DELETE CASCADE,
                                city_id    INT    NOT NULL REFERENCES cities(id),
                                PRIMARY KEY (manager_id, city_id)
);

-- 5. Data only volunteers have
CREATE TABLE volunteers (
                            user_id                    BIGINT PRIMARY KEY
                                REFERENCES users(id) ON DELETE CASCADE,
                            manager_id                 BIGINT                -- the manager who leads this volunteer's group
                                                               REFERENCES managers(user_id) ON DELETE SET NULL,
                            city_id                    INT NOT NULL REFERENCES cities(id),   -- not on the sign-up form yet
                            gender                     TEXT NOT NULL
                                CHECK (gender IN ('female', 'male', 'other')),   -- F5: some people accept only a certain gender
                            birth_year                 INT NOT NULL CHECK (birth_year BETWEEN 1900 AND 2100),   -- F5: age group
                            interests                  TEXT,                 -- hobbies and topics to talk about; compared with topics_enjoyed (via interests_embedding)
                            motivation                 TEXT,                 -- "Why do you want to help?", optional
                            notify_sms_day_before      BOOLEAN NOT NULL DEFAULT TRUE,
                            notify_email_visit_changed BOOLEAN NOT NULL DEFAULT TRUE,
                            notify_email_open_requests BOOLEAN NOT NULL DEFAULT FALSE,
                            interests_embedding        vector(768),          -- from interests; compared with care_recipients.interests_embedding
                            help_embedding             vector(768)           -- from skill names + motivation; both empty until the model runs
);

-- 6. List of skills
--    A skill is never deleted while volunteers still have it (the database refuses).
CREATE TABLE skills (
                        id   SERIAL PRIMARY KEY,
                        name TEXT NOT NULL UNIQUE
);

INSERT INTO skills (name) VALUES
                              ('Patience'), ('Music'), ('Reading aloud'), ('Guitar'), ('Singing'),
                              ('Sports'), ('Cooking'), ('Cleaning');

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
                                 triggers        TEXT,                 -- "Please avoid": must NOT go into any embedding text
                                 topics_enjoyed  TEXT,                 -- "Topics he enjoys"
                                 must_know       TEXT,                 -- "Anything a volunteer must know?"
                                 preferred_volunteer_gender TEXT NOT NULL DEFAULT 'any'   -- F5
                                     CHECK (preferred_volunteer_gender IN ('female', 'male', 'any')),
                                 preferred_volunteer_age    TEXT NOT NULL DEFAULT 'any'   -- F5
                                     CHECK (preferred_volunteer_age IN ('under_30', '30_to_60', 'over_60', 'any')),
                                 emergency_name  TEXT NOT NULL,
                                 emergency_phone TEXT NOT NULL,
                                 interests_embedding vector(768),      -- from topics_enjoyed only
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
                                              CHECK (relationship IN ('son', 'daughter', 'spouse', 'grandchild', 'other')),
                                          PRIMARY KEY (care_recipient_id, relative_id)
);

-- 11. List of activities (step 1 of "Publish a visit request")
--     for_whom: 'relative' = help for the family (cleaning, cooking),
--               'person'   = time with the person with dementia
CREATE TABLE activities (
                            id       SERIAL PRIMARY KEY,
                            name     TEXT NOT NULL UNIQUE,
                            for_whom TEXT CHECK (for_whom IN ('relative', 'person'))   -- empty for "Something else"
);

INSERT INTO activities (name, for_whom) VALUES
                                            ('Walk outside', 'person'), ('Music', 'person'), ('Conversation and coffee', 'person'),
                                            ('Reading together', 'person'), ('Singing together', 'person'), ('Exercise', 'person'),
                                            ('Cleaning the flat', 'relative'), ('Cooking a meal', 'relative'),
                                            ('Something else', NULL);

-- 12. Visit requests: one table for the whole life of a visit
--
--     pending_approval -> (manager) -> open -> (volunteer takes it) -> confirmed -> completed
--                                   \-> declined (manager gives decline_reason)
--     Declined by a volunteer: the volunteer must give a reason (table visit_declines),
--       volunteer_id = empty, status = 'open' again for all volunteers.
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
                                decline_reason        TEXT,                 -- manager's reason, shown to the relative
                                volunteer_id          BIGINT                -- empty while nobody has taken the visit
                                    REFERENCES volunteers(user_id) ON DELETE SET NULL,
                                previous_volunteer_id BIGINT                -- who had the slot before it was rescheduled
                                    REFERENCES volunteers(user_id) ON DELETE SET NULL,
                                created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- a request declined by the manager must have a reason
                                CHECK (status <> 'declined' OR decline_reason IS NOT NULL)
);

-- 12b. F10: at most one visit per day
--      per person with dementia (any request that is not declined or cancelled)
CREATE UNIQUE INDEX one_visit_per_day_per_recipient
    ON visit_requests (care_recipient_id, ((starts_at AT TIME ZONE 'Europe/Vienna')::date))
    WHERE status IN ('pending_approval', 'open', 'confirmed', 'rescheduled');
--      per volunteer (only visits the volunteer has taken)
CREATE UNIQUE INDEX one_visit_per_day_per_volunteer
    ON visit_requests (volunteer_id, ((starts_at AT TIME ZONE 'Europe/Vienna')::date))
    WHERE status = 'confirmed';

-- 12c. A volunteer declines a visit (suggested or already taken) and must say why
--      Kept as history: the same request can be declined by several volunteers.
--      The recommendation should not suggest this request again to a volunteer who declined it.
CREATE TABLE visit_declines (
                                id               BIGSERIAL PRIMARY KEY,
                                visit_request_id BIGINT NOT NULL
                                    REFERENCES visit_requests(id) ON DELETE CASCADE,
                                volunteer_id     BIGINT
                                                        REFERENCES volunteers(user_id) ON DELETE SET NULL,
                                reason           TEXT NOT NULL CHECK (length(trim(reason)) > 0),   -- an empty reason is not accepted
                                declined_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. "Skills that would help" for a request
CREATE TABLE visit_request_skills (
                                      visit_request_id BIGINT NOT NULL
                                          REFERENCES visit_requests(id) ON DELETE CASCADE,
                                      skill_id         INT NOT NULL REFERENCES skills(id),
                                      PRIMARY KEY (visit_request_id, skill_id)
);

-- 14. Visit reports (fields as on the frontend page volunteer/visits/[id]/report)
--     One report per visit. The author is the visit's volunteer (visit_requests.volunteer_id),
--     so when a volunteer deletes the account the report stays, without the name.
CREATE TABLE visit_reports (
                               id               BIGSERIAL PRIMARY KEY,
                               visit_request_id BIGINT NOT NULL UNIQUE
                                   REFERENCES visit_requests(id) ON DELETE CASCADE,
                               impression       TEXT NOT NULL      -- "What were your impressions after the visit?"
                                   CHECK (impression IN ('positive', 'mixed', 'challenging')),
                               duration_result  TEXT NOT NULL      -- "How long was the visit?"
                                   CHECK (duration_result IN ('as_planned', 'shorter', 'longer')),
                               notes            TEXT,              -- "Notes for the family", optional
                               created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. Requests a manager suggests to one of their volunteers ("Suggested for you" on the dashboard)
--     Accept -> the request becomes confirmed with this volunteer.
--     Decline -> a row in visit_declines (reason required), the request stays open for others.
--     The dashboard shows suggestions whose request is still open or rescheduled
--     and that this volunteer has not declined.
CREATE TABLE visit_suggestions (
                                   id               BIGSERIAL PRIMARY KEY,
                                   manager_id       BIGINT
                                                                REFERENCES managers(user_id) ON DELETE SET NULL,    -- suggestion stays if the manager leaves
                                   volunteer_id     BIGINT NOT NULL
                                       REFERENCES volunteers(user_id) ON DELETE CASCADE,
                                   visit_request_id BIGINT NOT NULL
                                       REFERENCES visit_requests(id) ON DELETE CASCADE,
                                   note             TEXT,                  -- optional message from the manager
                                   created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
                                   UNIQUE (volunteer_id, visit_request_id) -- the same request is suggested to a volunteer only once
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
    COALESCE(SUM(vr.duration_minutes) FILTER (WHERE vr.status = 'completed'
                                                AND rep.id IS NOT NULL), 0)
        / 60.0                                                        AS hours_counted,
    MIN(vr.starts_at) FILTER (WHERE vr.status = 'completed')          AS first_visit_at
FROM volunteers v
         JOIN users u                ON u.id = v.user_id
         LEFT JOIN visit_requests vr ON vr.volunteer_id = v.user_id
         LEFT JOIN visit_reports rep ON rep.visit_request_id = vr.id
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
                                                      1),
                                                     ('Talking with a person with dementia',
                                                      'Use short sentences and ask one question at a time. Do not correct wrong memories, go along with the story. '
                                                          'Give the person time to answer.',
                                                      2),
                                                     ('If the person gets upset',
                                                      'Stay calm and speak softly. Change the topic or go back to a familiar place. '
                                                          'If you worry about safety, call the family or 144.',
                                                      3),
                                                     ('Moving or cancelling a visit',
                                                      'Do it in My Visits at least 24 hours before. The family and your manager get a message. '
                                                          'Leave short handover notes for the next volunteer.',
                                                      4),
                                                     ('Privacy and personal data',
                                                      'Do not share photos or details about the person outside CareConnect. '
                                                          'Profile information is only for preparing your visits.',
                                                      5),
                                                     ('Writing a visit report',
                                                      'Write what you did, how the person felt and anything the family should know. '
                                                          'Your hours count after you send the report.',
                                                      6);


-- 18. Login sessions (the app's "care_session" cookie)
--     Only a SHA-256 hash of the cookie value is stored, never the value itself.
--     A session lasts 7 days; deleting a user deletes their sessions.
CREATE TABLE sessions (
                          token_hash TEXT        PRIMARY KEY,
                          user_id    BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                          expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_user_id ON sessions (user_id);



-- =====================================================================
-- PART 2. TEST DATA (personas + made-up people, all fake)
-- =====================================================================
-- Pattern used below: a list of rows in VALUES, joined to other tables by e-mail or name,
-- so no id numbers have to be typed by hand.
-- Every test user has the same password: careconnect123 (test data only, never in production).
--   password_hash stores salt and hash in one string: pbkdf2$<iterations>$<salt>$<hash>
--   (PBKDF2-SHA-256, the same function the React app uses). E-mails use example.com.

-- Managers: Sabine (main manager, Vienna) and Katrin (Graz and Linz)
INSERT INTO users (role, full_name, email, phone, password_hash, consent_at, account_status) VALUES
                                                                                                 ('manager', 'Sabine Mayrhofer', 'sabine.mayrhofer@example.com', '+43 660 100 0001', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('manager', 'Katrin Lehner',    'katrin.lehner@example.com',    '+43 660 100 0002', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved');

INSERT INTO managers (user_id, can_approve_managers)
SELECT id, email = 'sabine.mayrhofer@example.com'      -- only Sabine may approve new managers
FROM users WHERE role = 'manager';

INSERT INTO manager_cities (manager_id, city_id)
SELECT u.id, c.id
FROM (VALUES ('sabine.mayrhofer@example.com', 'Vienna'),
             ('katrin.lehner@example.com',    'Graz'),
             ('katrin.lehner@example.com',    'Linz')) AS v(email, city)
         JOIN users  u ON u.email = v.email
         JOIN cities c ON c.name  = v.city;

-- Volunteers (7). Same interests: Lukas and Tomas (Graz), Anna and Elisabeth (Vienna).
INSERT INTO users (role, full_name, email, phone, password_hash, consent_at, account_status) VALUES
                                                                                                 ('volunteer', 'Hanna Leitner',     'hanna.leitner@example.com',     '+43 676 200 0001', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('volunteer', 'Jonas Bauer',       'jonas.bauer@example.com',       '+43 676 200 0002', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('volunteer', 'Lukas Steiner',     'lukas.steiner@example.com',     '+43 676 200 0003', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('volunteer', 'Tomas Kral',        'tomas.kral@example.com',        '+43 676 200 0004', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('volunteer', 'Lena Gruber',       'lena.gruber@example.com',       '+43 676 200 0005', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('volunteer', 'Anna Wolf',         'anna.wolf@example.com',         '+43 676 200 0006', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('volunteer', 'Elisabeth Brunner', 'elisabeth.brunner@example.com', '+43 676 200 0007', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved');

INSERT INTO volunteers (user_id, manager_id, city_id, gender, birth_year, interests, motivation)
SELECT u.id, m.id, c.id, v.gender, v.birth_year, v.interests, v.motivation
FROM (VALUES
          ('hanna.leitner@example.com',     'katrin.lehner@example.com',    'Linz',   'female', 2002,
           'dancing, cafes, reading the newspaper',
           'My grandmother had dementia. I want to give time to people who are alone.'),
          ('jonas.bauer@example.com',       'katrin.lehner@example.com',    'Linz',   'male',   1990,
           'cycling, cooking, local history', NULL),
          ('lukas.steiner@example.com',     'katrin.lehner@example.com',    'Graz',   'male',   1999,
           'football, old cars',
           'I play the guitar and like to share music.'),
          ('tomas.kral@example.com',        'katrin.lehner@example.com',    'Graz',   'male',   2001,
           'football, old cars', NULL),
          ('lena.gruber@example.com',       'katrin.lehner@example.com',    'Graz',   'female', 1995,
           'gardening, hiking, baking',
           'I want to help families who care for someone at home.'),
          ('anna.wolf@example.com',         'sabine.mayrhofer@example.com', 'Vienna', 'female', 1960,
           'choir singing, gardening, knitting',
           'I am retired and have time during the week.'),
          ('elisabeth.brunner@example.com', 'sabine.mayrhofer@example.com', 'Vienna', 'female', 1972,
           'choir singing, gardening, knitting', NULL)
     ) AS v(email, manager_email, city, gender, birth_year, interests, motivation)
         JOIN users  u ON u.email = v.email
         JOIN users  m ON m.email = v.manager_email
         JOIN cities c ON c.name  = v.city;

INSERT INTO volunteer_skills (volunteer_id, skill_id)
SELECT u.id, s.id
FROM (VALUES
          ('hanna.leitner@example.com', 'Patience'), ('hanna.leitner@example.com', 'Reading aloud'),
          ('jonas.bauer@example.com', 'Cooking'), ('jonas.bauer@example.com', 'Cleaning'), ('jonas.bauer@example.com', 'Sports'),
          ('lukas.steiner@example.com', 'Guitar'), ('lukas.steiner@example.com', 'Music'), ('lukas.steiner@example.com', 'Singing'),
          ('tomas.kral@example.com', 'Sports'), ('tomas.kral@example.com', 'Patience'),
          ('lena.gruber@example.com', 'Cooking'), ('lena.gruber@example.com', 'Patience'),
          ('anna.wolf@example.com', 'Cooking'), ('anna.wolf@example.com', 'Cleaning'), ('anna.wolf@example.com', 'Patience'),
          ('elisabeth.brunner@example.com', 'Singing'), ('elisabeth.brunner@example.com', 'Reading aloud')
     ) AS v(email, skill)
         JOIN users  u ON u.email = v.email
         JOIN skills s ON s.name  = v.skill;

-- Relatives (10). Where they live is not stored; it is noted in the comments.
INSERT INTO users (role, full_name, email, phone, password_hash, consent_at, account_status) VALUES
                                                                                                 ('relative', 'Alexander Gruber', 'alexander.gruber@example.com', '+43 664 300 0001', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),  -- near Vienna, father in Graz
                                                                                                 ('relative', 'Claudia Schwarz',  'claudia.schwarz@example.com',  '+43 664 300 0002', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),  -- Salzburg, mother in Linz
                                                                                                 ('relative', 'Stefan Brandl',    'stefan.brandl@example.com',    '+43 664 300 0003', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),  -- Graz, own flat
                                                                                                 ('relative', 'Peter Weber',      'peter.weber@example.com',      '+43 664 300 0004', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),  -- lives with his wife, Vienna
                                                                                                 ('relative', 'Eva Novak',        'eva.novak@example.com',        '+43 664 300 0005', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),  -- lives with her father, Vienna
                                                                                                 ('relative', 'Thomas Hofer',     'thomas.hofer@example.com',     '+43 664 300 0006', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),  -- Innsbruck, mother in Linz
                                                                                                 ('relative', 'Sophie Mayer',     'sophie.mayer@example.com',     '+43 664 300 0007', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),  -- lives with her grandfather, Vienna
                                                                                                 ('relative', 'Monika Pichler',   'monika.pichler@example.com',   '+43 664 300 0008', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),  -- lives with her mother, Graz
                                                                                                 ('relative', 'Renate Huber',     'renate.huber@example.com',     '+43 664 300 0009', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),  -- lives with her husband, Linz
                                                                                                 ('relative', 'Michael Fuchs',    'michael.fuchs@example.com',    '+43 664 300 0010', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved');  -- Klagenfurt, mother in Vienna

INSERT INTO relatives (user_id)
SELECT id FROM users WHERE role = 'relative';

-- People with dementia (10), one per relative
INSERT INTO care_recipients (full_name, birth_year, city_id, about, daily_routine, what_helps, triggers,
                             topics_enjoyed, must_know, emergency_name, emergency_phone,
                             preferred_volunteer_gender, preferred_volunteer_age)
SELECT v.full_name, v.birth_year, c.id, v.about, v.daily_routine, v.what_helps, v.triggers,
       v.topics_enjoyed, v.must_know, v.emergency_name, v.emergency_phone, v.pref_gender, v.pref_age
FROM (VALUES
          ('Herbert Gruber', 1958, 'Graz',
           'Retired train driver. Lives alone and refuses to move.', 'Gets up early, lunch at 12:00.',
           'Talk about trains and travel. Short walks.', 'Being told what to do.',
           'Trains, travelling, card games', NULL,
           'Alexander Gruber (son)', '+43 664 300 0001', 'male', 'any'),
          ('Maria Schwarz', 1956, 'Linz',
           'Lives alone in the flat she shared with her late husband Franz. Early-stage Alzheimer''s.',
           'Coffee at 9:00, likes to go out in the morning.',
           'Go out together, read the paper in a cafe.', 'Being rushed. Talking about moving out.',
           'Dancing, cafes, newspapers, her grandchildren', 'Afraid of getting lost.',
           'Claudia Schwarz (daughter)', '+43 664 300 0002', 'female', 'any'),
          ('Josef Brandl', 1947, 'Graz',
           'Retired carpenter. Lives alone since his wife died. Loves his garden and the Mur river.',
           'Breakfast at 8:00, rests after lunch until 14:00. Best mood in the morning.',
           'Talk about wood and gardens. Walk at his pace. Remind him of the time gently.',
           'Crowds, loud music, being rushed. Do not mention his wife''s death.',
           'Gardening, old cars, SK Sturm Graz', 'He hears badly on the left side.',
           'Stefan Brandl (son)', '+43 664 300 0003', 'any', 'any'),
          ('Gertrude Weber', 1944, 'Vienna',
           'Former primary school teacher. Lives with her husband Peter.', 'Rests after lunch.',
           'Sing old songs together. Speak slowly.', 'Noise from the TV.',
           'Choir music, knitting, her garden', NULL,
           'Peter Weber (husband)', '+43 664 300 0004', 'female', 'over_60'),
          ('Franz Novak', 1950, 'Vienna',
           'Former bus driver. Lives with his daughter Eva.', 'Lunch at 12:30, walk in the afternoon.',
           'Talk about Vienna in the 1970s.', 'Arguing about the past.',
           'Football, Rapid Wien, old buses', NULL,
           'Eva Novak (daughter)', '+43 664 300 0005', 'any', 'any'),
          ('Helga Hofer', 1949, 'Linz',
           'Former seamstress. Lives alone; her son lives in Innsbruck.', 'Watches the news at 19:30.',
           'Cook together and let her help.', 'Being treated like a child.',
           'Cooking, sewing, the Danube', NULL,
           'Thomas Hofer (son)', '+43 664 300 0006', 'female', 'any'),
          ('Rudolf Mayer', 1952, 'Vienna',
           'Retired musician. Lives with his granddaughter Sophie.', 'Plays the piano in the evening.',
           'Music, singing along.', 'Silence for a long time.',
           'Music, opera, Vienna coffee houses', NULL,
           'Sophie Mayer (granddaughter)', '+43 664 300 0007', 'any', 'any'),
          ('Ingrid Pichler', 1946, 'Graz',
           'Former baker. Lives with her daughter Monika.', 'Bakes on Sundays.',
           'Talk about baking and recipes.', 'Strong smells of smoke.',
           'Baking, gardening, the radio', NULL,
           'Monika Pichler (daughter)', '+43 664 300 0008', 'female', 'any'),
          ('Walter Huber', 1953, 'Linz',
           'Former PE teacher. Lives with his wife Renate.', 'Morning exercises at 8:00.',
           'Light exercise, talking about sport.', 'Sitting still for too long.',
           'Sport, skiing, hiking', 'Walks with a stick.',
           'Renate Huber (wife)', '+43 664 300 0009', 'male', '30_to_60'),
          ('Erika Fuchs', 1948, 'Vienna',
           'Former shop owner. Lives alone; her son lives in Klagenfurt.', 'Naps from 13:00 to 14:30.',
           'Walk in the park, feed the ducks.', 'Being left alone outside.',
           'Parks, animals, old films', NULL,
           'Michael Fuchs (son)', '+43 664 300 0010', 'any', 'over_60')
     ) AS v(full_name, birth_year, city, about, daily_routine, what_helps, triggers, topics_enjoyed, must_know,
            emergency_name, emergency_phone, pref_gender, pref_age)
         JOIN cities c ON c.name = v.city;

INSERT INTO care_recipient_relatives (care_recipient_id, relative_id, relationship)
SELECT cr.id, u.id, v.relationship
FROM (VALUES
          ('Herbert Gruber', 'alexander.gruber@example.com', 'son'),
          ('Maria Schwarz',  'claudia.schwarz@example.com',  'daughter'),
          ('Josef Brandl',   'stefan.brandl@example.com',    'son'),
          ('Gertrude Weber', 'peter.weber@example.com',      'spouse'),
          ('Franz Novak',    'eva.novak@example.com',        'daughter'),
          ('Helga Hofer',    'thomas.hofer@example.com',     'son'),
          ('Rudolf Mayer',   'sophie.mayer@example.com',     'grandchild'),
          ('Ingrid Pichler', 'monika.pichler@example.com',   'daughter'),
          ('Walter Huber',   'renate.huber@example.com',     'spouse'),
          ('Erika Fuchs',    'michael.fuchs@example.com',    'son')
     ) AS v(recipient, email, relationship)
         JOIN care_recipients cr ON cr.full_name = v.recipient
         JOIN users           u  ON u.email      = v.email;

-- Visit requests (18): 11 help for the relative, 7 time with the person.
--   Alexander: confirmed, pending_approval, rescheduled
--   Claudia:   declined by a volunteer (now open again, reason in visit_declines)
--   Stefan:    cancelled by the relative
--   Others (13): 4 pending_approval, 9 approved (5 confirmed with a volunteer, 4 open)
INSERT INTO visit_requests (care_recipient_id, created_by, title, activity_id, description, starts_at,
                            duration_minutes, meeting_address, status, volunteer_id, previous_volunteer_id)
SELECT cr.id, rel.id, v.title, a.id, v.description, v.starts_at::timestamptz, v.minutes,
       v.address, v.status, vol.id, prev.id
FROM (VALUES
          ('Herbert Gruber', 'alexander.gruber@example.com', 'Cook lunch with Herbert', 'Cooking a meal',
           'Something simple, he likes soup.', '2026-12-15 11:00 Europe/Vienna', 90,
           'Annenstrasse 12, 8020 Graz', 'confirmed', 'lena.gruber@example.com', NULL),
          ('Herbert Gruber', 'alexander.gruber@example.com', 'Walk to the train station', 'Walk outside',
           'He likes to watch the trains.', '2026-12-17 10:00 Europe/Vienna', 60,
           'Annenstrasse 12, 8020 Graz', 'pending_approval', NULL, NULL),
          ('Herbert Gruber', 'alexander.gruber@example.com', 'Clean the kitchen', 'Cleaning the flat',
           NULL, '2026-12-19 09:00 Europe/Vienna', 120,
           'Annenstrasse 12, 8020 Graz', 'rescheduled', NULL, 'tomas.kral@example.com'),
          ('Maria Schwarz', 'claudia.schwarz@example.com', 'Read the paper in a cafe', 'Reading together',
           'Maria likes Cafe Traxlmayr.', '2026-12-16 09:30 Europe/Vienna', 60,
           'Hauptstrasse 5, 4040 Linz', 'open', NULL, NULL),
          ('Josef Brandl', 'stefan.brandl@example.com', 'Walk by the Mur', 'Walk outside',
           'A slow walk, he likes to sit by the river.', '2026-12-14 10:00 Europe/Vienna', 60,
           'Leonhardstrasse 20, 8010 Graz', 'cancelled', NULL, NULL),
          ('Gertrude Weber', 'peter.weber@example.com', 'Clean the living room', 'Cleaning the flat',
           NULL, '2026-12-15 10:00 Europe/Vienna', 120,
           'Wiedner Hauptstrasse 30, 1040 Wien', 'confirmed', 'anna.wolf@example.com', NULL),
          ('Gertrude Weber', 'peter.weber@example.com', 'Sing old songs', 'Singing together',
           NULL, '2026-12-18 15:00 Europe/Vienna', 60,
           'Wiedner Hauptstrasse 30, 1040 Wien', 'open', NULL, NULL),
          ('Franz Novak', 'eva.novak@example.com', 'Cook dinner for Franz', 'Cooking a meal',
           NULL, '2026-12-16 17:00 Europe/Vienna', 90,
           'Favoritenstrasse 80, 1100 Wien', 'confirmed', 'anna.wolf@example.com', NULL),
          ('Franz Novak', 'eva.novak@example.com', 'Tidy the flat', 'Cleaning the flat',
           NULL, '2026-12-20 10:00 Europe/Vienna', 120,
           'Favoritenstrasse 80, 1100 Wien', 'pending_approval', NULL, NULL),
          ('Helga Hofer', 'thomas.hofer@example.com', 'Clean the bathroom', 'Cleaning the flat',
           NULL, '2026-12-15 09:00 Europe/Vienna', 90,
           'Landstrasse 50, 4020 Linz', 'confirmed', 'jonas.bauer@example.com', NULL),
          ('Helga Hofer', 'thomas.hofer@example.com', 'Cook lunch together', 'Cooking a meal',
           'Let her help with the vegetables.', '2026-12-18 11:00 Europe/Vienna', 90,
           'Landstrasse 50, 4020 Linz', 'open', NULL, NULL),
          ('Rudolf Mayer', 'sophie.mayer@example.com', 'Music afternoon', 'Music',
           'He plays the piano, sing along with him.', '2026-12-17 16:00 Europe/Vienna', 60,
           'Josefstaedter Strasse 15, 1080 Wien', 'confirmed', 'elisabeth.brunner@example.com', NULL),
          ('Rudolf Mayer', 'sophie.mayer@example.com', 'Cook lunch', 'Cooking a meal',
           NULL, '2026-12-19 11:30 Europe/Vienna', 90,
           'Josefstaedter Strasse 15, 1080 Wien', 'pending_approval', NULL, NULL),
          ('Ingrid Pichler', 'monika.pichler@example.com', 'Cook Sunday lunch', 'Cooking a meal',
           NULL, '2026-12-18 11:00 Europe/Vienna', 90,
           'Grieskai 40, 8020 Graz', 'confirmed', 'lena.gruber@example.com', NULL),
          ('Ingrid Pichler', 'monika.pichler@example.com', 'Clean the windows', 'Cleaning the flat',
           NULL, '2026-12-21 10:00 Europe/Vienna', 120,
           'Grieskai 40, 8020 Graz', 'open', NULL, NULL),
          ('Walter Huber', 'renate.huber@example.com', 'Morning exercises', 'Exercise',
           'Light exercises, he walks with a stick.', '2026-12-17 08:30 Europe/Vienna', 45,
           'Dametzstrasse 10, 4020 Linz', 'pending_approval', NULL, NULL),
          ('Walter Huber', 'renate.huber@example.com', 'Clean the flat', 'Cleaning the flat',
           NULL, '2026-12-22 09:00 Europe/Vienna', 120,
           'Dametzstrasse 10, 4020 Linz', 'open', NULL, NULL),
          ('Erika Fuchs', 'michael.fuchs@example.com', 'Walk in the Stadtpark', 'Walk outside',
           'She likes to feed the ducks.', '2026-12-16 15:00 Europe/Vienna', 60,
           'Landstrasser Hauptstrasse 3, 1030 Wien', 'pending_approval', NULL, NULL)
     ) AS v(recipient, relative_email, title, activity, description, starts_at, minutes, address,
            status, volunteer_email, previous_volunteer_email)
         JOIN care_recipients cr  ON cr.full_name = v.recipient
         JOIN users           rel ON rel.email    = v.relative_email
         JOIN activities      a   ON a.name       = v.activity
         LEFT JOIN users      vol  ON vol.email   = v.volunteer_email            -- LEFT: many requests have no volunteer
         LEFT JOIN users      prev ON prev.email  = v.previous_volunteer_email;

INSERT INTO visit_request_skills (visit_request_id, skill_id)
SELECT r.id, s.id
FROM (VALUES
          ('Cook lunch with Herbert', 'Cooking'), ('Clean the kitchen', 'Cleaning'),
          ('Read the paper in a cafe', 'Reading aloud'), ('Read the paper in a cafe', 'Patience'),
          ('Clean the living room', 'Cleaning'), ('Sing old songs', 'Singing'),
          ('Cook dinner for Franz', 'Cooking'), ('Cook lunch together', 'Cooking'),
          ('Music afternoon', 'Music'), ('Music afternoon', 'Singing'),
          ('Cook Sunday lunch', 'Cooking'), ('Clean the windows', 'Cleaning'),
          ('Morning exercises', 'Sports'), ('Walk in the Stadtpark', 'Patience')
     ) AS v(title, skill)
         JOIN visit_requests r ON r.title = v.title
         JOIN skills         s ON s.name  = v.skill;

-- Claudia's request was declined by Jonas, so it is open again for everyone
INSERT INTO visit_declines (visit_request_id, volunteer_id, reason)
SELECT r.id, u.id, 'I have an exam that morning and cannot come.'
FROM visit_requests r, users u
WHERE r.title = 'Read the paper in a cafe' AND u.email = 'jonas.bauer@example.com';

-- ---------------------------------------------------------------------
-- Visit history (completed visits in autumn 2026), so badges and hours are not empty
--   most active: Anna (12 visits), Lena (10)   -> both have the "10 visits" badge
--   half way:    Hanna, Lukas, Jonas (5 each)  -> "5 of 10 done"
--   none yet:    Tomas, Elisabeth
-- Each row of VALUES is a series: `visits` visits, every `every_days` days, from `first_start`.
-- generate_series(0, visits - 1) makes one row per visit (i = 0, 1, 2, ...).
-- ---------------------------------------------------------------------

-- When volunteers joined (for the "1 year with CareConnect" badge: only Anna has it)
UPDATE users u
SET created_at = v.joined::timestamptz, consent_at = v.joined::timestamptz
FROM (VALUES
    ('anna.wolf@example.com',         '2025-11-03 Europe/Vienna'),
    ('lena.gruber@example.com',       '2026-03-10 Europe/Vienna'),
    ('hanna.leitner@example.com',     '2026-09-15 Europe/Vienna'),
    ('lukas.steiner@example.com',     '2026-09-01 Europe/Vienna'),
    ('jonas.bauer@example.com',       '2026-09-20 Europe/Vienna'),
    ('tomas.kral@example.com',        '2026-11-25 Europe/Vienna'),
    ('elisabeth.brunner@example.com', '2026-12-01 Europe/Vienna')
    ) AS v(email, joined)
WHERE u.email = v.email;

INSERT INTO visit_requests (care_recipient_id, created_by, title, activity_id, starts_at, duration_minutes,
                            meeting_address, status, volunteer_id)
SELECT cr.id, rel.id, v.title, a.id,
       v.first_start::timestamptz + g.i * v.every_days * INTERVAL '1 day',
       v.minutes, v.address, 'completed', vol.id
FROM (VALUES
    -- Anna Wolf, Vienna: 12 visits, one a week (three people in turn)
    ('anna.wolf@example.com', 'Gertrude Weber', 'peter.weber@example.com', 'Cleaning the flat',
    'Weekly cleaning', '2026-09-01 10:00 Europe/Vienna', 4, 21, 120, 'Wiedner Hauptstrasse 30, 1040 Wien'),
    ('anna.wolf@example.com', 'Franz Novak', 'eva.novak@example.com', 'Cooking a meal',
    'Cook dinner', '2026-09-08 17:00 Europe/Vienna', 4, 21, 90, 'Favoritenstrasse 80, 1100 Wien'),
    ('anna.wolf@example.com', 'Erika Fuchs', 'michael.fuchs@example.com', 'Walk outside',
    'Walk in the park', '2026-09-15 15:00 Europe/Vienna', 4, 21, 60, 'Landstrasser Hauptstrasse 3, 1030 Wien'),
    -- Lena Gruber, Graz: 10 visits
    ('lena.gruber@example.com', 'Herbert Gruber', 'alexander.gruber@example.com', 'Cooking a meal',
    'Cook lunch', '2026-09-03 11:00 Europe/Vienna', 5, 14, 90, 'Annenstrasse 12, 8020 Graz'),
    ('lena.gruber@example.com', 'Ingrid Pichler', 'monika.pichler@example.com', 'Cooking a meal',
    'Bake together', '2026-09-10 14:00 Europe/Vienna', 5, 14, 120, 'Grieskai 40, 8020 Graz'),
    -- Lukas Steiner, Graz: 5 visits (Josef also likes old cars and SK Sturm Graz)
    ('lukas.steiner@example.com', 'Josef Brandl', 'stefan.brandl@example.com', 'Walk outside',
    'Walk by the river', '2026-10-02 10:00 Europe/Vienna', 5, 14, 60, 'Leonhardstrasse 20, 8010 Graz'),
    -- Hanna Leitner, Linz: 5 visits with Maria (as in the persona)
    ('hanna.leitner@example.com', 'Maria Schwarz', 'claudia.schwarz@example.com', 'Conversation and coffee',
    'Coffee with Maria', '2026-10-20 09:30 Europe/Vienna', 5, 7, 60, 'Hauptstrasse 5, 4040 Linz'),
    -- Jonas Bauer, Linz: 5 visits
    ('jonas.bauer@example.com', 'Helga Hofer', 'thomas.hofer@example.com', 'Cleaning the flat',
    'Clean the flat', '2026-10-07 09:00 Europe/Vienna', 3, 14, 90, 'Landstrasse 50, 4020 Linz'),
    ('jonas.bauer@example.com', 'Walter Huber', 'renate.huber@example.com', 'Exercise',
    'Exercises with Walter', '2026-10-14 08:30 Europe/Vienna', 2, 14, 45, 'Dametzstrasse 10, 4020 Linz')
    ) AS v(volunteer_email, recipient, relative_email, activity, title, first_start, visits, every_days, minutes, address)
    CROSS JOIN LATERAL generate_series(0, v.visits - 1) AS g(i)
    JOIN care_recipients cr  ON cr.full_name = v.recipient
    JOIN users           rel ON rel.email    = v.relative_email
    JOIN users           vol ON vol.email    = v.volunteer_email
    JOIN activities      a   ON a.name       = v.activity;

-- A report for every completed visit. The id decides the values, so the data is the same on every run.
INSERT INTO visit_reports (visit_request_id, impression, duration_result, notes, created_at)
SELECT id,
       CASE WHEN id % 7 = 0 THEN 'challenging' WHEN id % 4 = 0 THEN 'mixed' ELSE 'positive' END,
       CASE WHEN id % 5 = 0 THEN 'shorter' WHEN id % 6 = 0 THEN 'longer' ELSE 'as_planned' END,
       CASE WHEN id % 3 = 0 THEN 'We had a good time. Everything went as planned.' END,
       starts_at + duration_minutes * INTERVAL '1 minute'
FROM visit_requests
WHERE status = 'completed';

-- ---------------------------------------------------------------------
-- Accounts waiting for approval ("Accounts to approve")
--   Julia Berger (manager): only Sabine can approve her. Cities are given after approval.
--   Sarah Eder (Linz) -> Katrin sees her; David Horvath (Vienna) -> Sabine sees him.
-- ---------------------------------------------------------------------
INSERT INTO users (role, full_name, email, phone, password_hash, consent_at, account_status) VALUES
                                                                                                 ('manager',   'Julia Berger',  'julia.berger@example.com',  '+43 660 100 0003', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'pending'),
                                                                                                 ('volunteer', 'Sarah Eder',    'sarah.eder@example.com',    '+43 676 200 0008', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'pending'),
                                                                                                 ('volunteer', 'David Horvath', 'david.horvath@example.com', '+43 676 200 0009', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'pending');

INSERT INTO managers (user_id)
SELECT id FROM users WHERE email = 'julia.berger@example.com';

INSERT INTO volunteers (user_id, manager_id, city_id, gender, birth_year, interests, motivation)
SELECT u.id, m.id, c.id, v.gender, v.birth_year, v.interests, v.motivation
FROM (VALUES
          ('sarah.eder@example.com',    'katrin.lehner@example.com',    'Linz',   'female', 2004,
           'painting, board games', 'I study nursing and want practice with older people.'),
          ('david.horvath@example.com', 'sabine.mayrhofer@example.com', 'Vienna', 'male',   1985,
           'chess, history, cycling', NULL)
     ) AS v(email, manager_email, city, gender, birth_year, interests, motivation)
         JOIN users  u ON u.email = v.email
         JOIN users  m ON m.email = v.manager_email
         JOIN cities c ON c.name  = v.city;

-- ---------------------------------------------------------------------
-- Requests declined by a manager: tasks a volunteer must not do
-- ---------------------------------------------------------------------
INSERT INTO visit_requests (care_recipient_id, created_by, title, activity_id, description, starts_at,
                            duration_minutes, meeting_address, status, decline_reason)
SELECT cr.id, rel.id, v.title, a.id, v.description, v.starts_at::timestamptz, v.minutes,
       v.address, 'declined', v.reason
FROM (VALUES
          ('Gertrude Weber', 'peter.weber@example.com', 'Give Gertrude her evening insulin',
           'I am away on Friday evening.', '2026-12-19 19:00 Europe/Vienna', 30,
           'Wiedner Hauptstrasse 30, 1040 Wien',
           'Volunteers may not give medication or injections. Please ask a mobile care service (for example Hauskrankenpflege).'),
          ('Erika Fuchs', 'michael.fuchs@example.com', 'Go to the bank and pay her bills',
           'She needs to pay rent and electricity.', '2026-12-17 10:00 Europe/Vienna', 90,
           'Landstrasser Hauptstrasse 3, 1030 Wien',
           'Volunteers may not handle money or bank matters for the person. Please arrange this within the family.')
     ) AS v(recipient, relative_email, title, description, starts_at, minutes, address, reason)
         JOIN care_recipients cr  ON cr.full_name = v.recipient
         JOIN users           rel ON rel.email    = v.relative_email
         JOIN activities      a   ON a.name       = 'Something else';

-- ---------------------------------------------------------------------
-- Manager suggestions ("Suggested for you")
-- ---------------------------------------------------------------------
INSERT INTO visit_suggestions (manager_id, volunteer_id, visit_request_id, note)
SELECT m.id, vol.id, r.id, v.note
FROM (VALUES
          ('katrin.lehner@example.com',    'hanna.leitner@example.com',     'Read the paper in a cafe',
           'You already know Maria, she would be happy to see you.'),
          ('katrin.lehner@example.com',    'jonas.bauer@example.com',       'Cook lunch together', NULL),
          ('sabine.mayrhofer@example.com', 'elisabeth.brunner@example.com', 'Sing old songs',
           'Gertrude loves choir music, like you.'),
          ('katrin.lehner@example.com',    'tomas.kral@example.com',        'Clean the windows', NULL)
     ) AS v(manager_email, volunteer_email, title, note)
         JOIN users          m   ON m.email   = v.manager_email
         JOIN users          vol ON vol.email = v.volunteer_email
         JOIN visit_requests r   ON r.title   = v.title;
-- ---------------------------------------------------------------------
-- More volunteers: 2 per city, so recommendations show more than one or two names
--   Linz:   Petra (woman, 30-60), Markus (man, 30-60, sport: fits Walter)
--   Graz:   Bernhard (man, over 60, trains: fits Herbert), Katharina (woman, baking: fits Ingrid)
--   Vienna: Gerhard (man, over 60, music and Rapid Wien: fits Rudolf and Franz),
--           Ilse (woman, over 60, choir and animals: fits Gertrude and Erika)
-- ---------------------------------------------------------------------
INSERT INTO users (role, full_name, email, phone, password_hash, consent_at, account_status) VALUES
                                                                                                 ('volunteer', 'Petra Lang',       'petra.lang@example.com',       '+43 676 200 0010', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('volunteer', 'Markus Wimmer',    'markus.wimmer@example.com',    '+43 676 200 0011', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('volunteer', 'Bernhard Koller',  'bernhard.koller@example.com',  '+43 676 200 0012', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('volunteer', 'Katharina Ortner', 'katharina.ortner@example.com', '+43 676 200 0013', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('volunteer', 'Gerhard Pfeiffer', 'gerhard.pfeiffer@example.com', '+43 676 200 0014', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved'),
                                                                                                 ('volunteer', 'Ilse Schmid',      'ilse.schmid@example.com',      '+43 676 200 0015', 'pbkdf2$100000$careconnect-test-seed$269947b535653892290f5f327e6b2e6556aa007a5c2ebe1546e279d833bf023f', now(), 'approved');

INSERT INTO volunteers (user_id, manager_id, city_id, gender, birth_year, interests, motivation)
SELECT u.id, m.id, c.id, v.gender, v.birth_year, v.interests, v.motivation
FROM (VALUES
          ('petra.lang@example.com',       'katrin.lehner@example.com',    'Linz',   'female', 1978,
           'dancing, coffee houses, crosswords',
           'I work part-time and want to spend my free mornings with older people.'),
          ('markus.wimmer@example.com',    'katrin.lehner@example.com',    'Linz',   'male',   1984,
           'skiing, hiking, football', NULL),
          ('bernhard.koller@example.com',  'katrin.lehner@example.com',    'Graz',   'male',   1955,
           'trains, card games, woodwork',
           'I am a retired railway worker and like to keep busy.'),
          ('katharina.ortner@example.com', 'katrin.lehner@example.com',    'Graz',   'female', 1999,
           'baking, gardening, radio plays', NULL),
          ('gerhard.pfeiffer@example.com', 'sabine.mayrhofer@example.com', 'Vienna', 'male',   1958,
           'opera, football, Rapid Wien',
           'I sang in a choir for thirty years and love sharing music.'),
          ('ilse.schmid@example.com',      'sabine.mayrhofer@example.com', 'Vienna', 'female', 1957,
           'old films, animals, choir singing', NULL)
     ) AS v(email, manager_email, city, gender, birth_year, interests, motivation)
         JOIN users  u ON u.email = v.email
         JOIN users  m ON m.email = v.manager_email
         JOIN cities c ON c.name  = v.city;

INSERT INTO volunteer_skills (volunteer_id, skill_id)
SELECT u.id, s.id
FROM (VALUES
          ('petra.lang@example.com', 'Reading aloud'), ('petra.lang@example.com', 'Cooking'),
          ('markus.wimmer@example.com', 'Sports'), ('markus.wimmer@example.com', 'Cleaning'),
          ('bernhard.koller@example.com', 'Cleaning'), ('bernhard.koller@example.com', 'Patience'),
          ('katharina.ortner@example.com', 'Cooking'), ('katharina.ortner@example.com', 'Cleaning'),
          ('gerhard.pfeiffer@example.com', 'Music'), ('gerhard.pfeiffer@example.com', 'Guitar'), ('gerhard.pfeiffer@example.com', 'Patience'),
          ('ilse.schmid@example.com', 'Singing'), ('ilse.schmid@example.com', 'Patience'), ('ilse.schmid@example.com', 'Cleaning')
     ) AS v(email, skill)
         JOIN users  u ON u.email = v.email
         JOIN skills s ON s.name  = v.skill;