-- =====================================================================
-- Parmesan Cheese Production Database
-- Cristian Quezada, Cameron Oberlin, Timothy Cherevko
--
-- Standard SQL. Runs as-is in MySQL 8+, PostgreSQL, and SQLite.
-- Tables are created parent-first so every foreign key has a target.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. DROP (lets you re-run this script from scratch; child tables first)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS quality_check;
DROP TABLE IF EXISTS aging_record;
DROP TABLE IF EXISTS cheese_wheel;
DROP TABLE IF EXISTS milk_batch;
DROP TABLE IF EXISTS farm;


-- ---------------------------------------------------------------------
-- 2. CREATE TABLES
-- ---------------------------------------------------------------------

-- One row per farm that milk is bought from.
CREATE TABLE farm (
    farm_id        INT          PRIMARY KEY,
    farm_name      VARCHAR(100) NOT NULL,
    farm_location  VARCHAR(150) NOT NULL
);

-- One row per collection of milk.
-- FARM ||--o{ MILK_BATCH : each batch comes from exactly one farm.
CREATE TABLE milk_batch (
    milk_batch_id     INT          PRIMARY KEY,
    farm_id           INT          NOT NULL,
    collection_date   DATE         NOT NULL,
    milk_quality      VARCHAR(50),
    storage_location  VARCHAR(100),
    transported_date  DATE,
    FOREIGN KEY (farm_id) REFERENCES farm(farm_id),
    CHECK (transported_date IS NULL OR transported_date >= collection_date)
);

-- One row per wheel of cheese.
-- MILK_BATCH ||--o{ CHEESE_WHEEL : each wheel is made from exactly one batch.
CREATE TABLE cheese_wheel (
    wheel_id               INT          PRIMARY KEY,
    milk_batch_id          INT          NOT NULL,
    milk_amount_used       DECIMAL(8,2) NOT NULL,   -- liters
    milk_temp              DECIMAL(5,2),            -- degrees C
    rennet_amount          DECIMAL(8,2),            -- grams
    whey_starter_amount    DECIMAL(8,2),            -- liters
    production_month_year  CHAR(7)      NOT NULL,   -- 'YYYY-MM' (month and year only)
    salting_time           INT,                     -- days in brine
    FOREIGN KEY (milk_batch_id) REFERENCES milk_batch(milk_batch_id),
    CHECK (milk_amount_used > 0)
);

-- Aging history: zero or many records per wheel.
-- CHEESE_WHEEL ||--o{ AGING_RECORD
CREATE TABLE aging_record (
    aging_id               INT          PRIMARY KEY,
    wheel_id               INT          NOT NULL,
    aging_start_date       DATE         NOT NULL,
    aging_end_date         DATE,                    -- NULL = still aging
    storage_location       VARCHAR(100),
    humidity_level         DECIMAL(5,2),            -- percent
    temperature            DECIMAL(5,2),            -- degrees C
    time_since_flip_brush  INT,                     -- days
    FOREIGN KEY (wheel_id) REFERENCES cheese_wheel(wheel_id),
    CHECK (aging_end_date IS NULL OR aging_end_date >= aging_start_date),
    CHECK (humidity_level BETWEEN 0 AND 100)
);

-- Inspection history: zero or many checks per wheel.
-- CHEESE_WHEEL ||--o{ QUALITY_CHECK
CREATE TABLE quality_check (
    inspection_id       INT         PRIMARY KEY,
    wheel_id            INT         NOT NULL,
    hammer_test_result  VARCHAR(50),
    final_grade         VARCHAR(30),
    FOREIGN KEY (wheel_id) REFERENCES cheese_wheel(wheel_id)
);


-- ---------------------------------------------------------------------
-- 3. SAMPLE DATA (made-up values for testing)
-- ---------------------------------------------------------------------
INSERT INTO farm VALUES
    (1, 'Fattoria Rossi',     'Reggio Emilia, Italy'),
    (2, 'Azienda Agricola Bianchi', 'Parma, Italy'),
    (3, 'Cascina Verdi',      'Modena, Italy');

INSERT INTO milk_batch VALUES
    (101, 1, '2025-03-02', 'Excellent', 'Tank A', '2025-03-02'),
    (102, 2, '2025-03-02', 'Good',      'Tank B', '2025-03-03'),
    (103, 3, '2025-04-10', 'Excellent', 'Tank A', '2025-04-10'),
    (104, 1, '2025-05-15', 'Fair',      'Tank C', '2025-05-16');

INSERT INTO cheese_wheel VALUES
    (5001, 101, 550.00, 33.50, 30.00, 25.00, '2025-03', 20),
    (5002, 101, 545.00, 33.00, 30.00, 25.00, '2025-03', 21),
    (5003, 102, 560.00, 34.00, 31.00, 26.00, '2025-03', 20),
    (5004, 103, 552.00, 33.50, 30.00, 25.00, '2025-04', 22),
    (5005, 104, 548.00, 32.50, 29.50, 24.50, '2025-05', 20);

INSERT INTO aging_record VALUES
    (9001, 5001, '2025-03-25', '2026-03-25', 'Warehouse 1, Shelf 3', 85.00, 18.00, 7),
    (9002, 5002, '2025-03-26', NULL,         'Warehouse 1, Shelf 4', 84.00, 18.00, 3),
    (9003, 5003, '2025-03-25', '2026-03-25', 'Warehouse 2, Shelf 1', 86.00, 17.50, 5),
    (9004, 5004, '2025-05-05', NULL,         'Warehouse 2, Shelf 2', 85.50, 18.00, 2),
    (9005, 5005, '2025-06-10', NULL,         'Warehouse 1, Shelf 5', 78.00, 18.50, 9);

INSERT INTO quality_check VALUES
    (7001, 5001, 'Uniform, solid sound',   'Parmigiano Reggiano'),
    (7002, 5003, 'Minor hollow spot',      'Mezzano'),
    (7003, 5001, 'Re-check: solid sound',  'Parmigiano Reggiano Extra');


-- ---------------------------------------------------------------------
-- 4. QUERIES FOR THE WEBSITE
-- ---------------------------------------------------------------------

-- Q1. Basic view: look up one wheel by its ID (replace 5001 with any ID).
--     Shows the grade from the wheel's most recent inspection.
SELECT w.wheel_id,
       w.production_month_year,
       f.farm_name,
       (SELECT qc.final_grade
        FROM quality_check qc
        WHERE qc.wheel_id = w.wheel_id
        ORDER BY qc.inspection_id DESC
        LIMIT 1) AS final_grade
FROM cheese_wheel w
JOIN milk_batch m ON m.milk_batch_id = w.milk_batch_id
JOIN farm f       ON f.farm_id       = m.farm_id
WHERE w.wheel_id = 5001;

-- Q2. Detailed view, production history: where the milk came from and how
--     the wheel was made.
SELECT w.wheel_id,
       f.farm_name, f.farm_location,
       m.collection_date, m.milk_quality, m.storage_location AS milk_storage,
       m.transported_date,
       w.milk_amount_used, w.milk_temp, w.rennet_amount,
       w.whey_starter_amount, w.production_month_year, w.salting_time
FROM cheese_wheel w
JOIN milk_batch m ON m.milk_batch_id = w.milk_batch_id
JOIN farm f       ON f.farm_id       = m.farm_id
WHERE w.wheel_id = 5001;

-- Q3. Detailed view, aging history for one wheel (newest first).
SELECT aging_id, aging_start_date, aging_end_date, storage_location,
       humidity_level, temperature, time_since_flip_brush
FROM aging_record
WHERE wheel_id = 5001
ORDER BY aging_start_date DESC;

-- Q4. Detailed view, inspection history for one wheel.
SELECT inspection_id, hammer_test_result, final_grade
FROM quality_check
WHERE wheel_id = 5001
ORDER BY inspection_id;

-- Q5. Every wheel and the stage it is currently in.
SELECT w.wheel_id,
       w.production_month_year,
       CASE
           WHEN EXISTS (SELECT 1 FROM quality_check q WHERE q.wheel_id = w.wheel_id)
                THEN 'Graded'
           WHEN EXISTS (SELECT 1 FROM aging_record a
                        WHERE a.wheel_id = w.wheel_id AND a.aging_end_date IS NULL)
                THEN 'Aging'
           WHEN EXISTS (SELECT 1 FROM aging_record a WHERE a.wheel_id = w.wheel_id)
                THEN 'Aged, awaiting inspection'
           ELSE 'Produced, not yet aging'
       END AS current_stage
FROM cheese_wheel w
ORDER BY w.wheel_id;

-- Q6. Wheels still aging that have not been flipped/brushed in over 7 days.
SELECT a.wheel_id, a.storage_location, a.time_since_flip_brush
FROM aging_record a
WHERE a.aging_end_date IS NULL
  AND a.time_since_flip_brush > 7;

-- Q7. Aging rooms outside the target range (humidity 80-90%, 16-20 C).
SELECT wheel_id, storage_location, humidity_level, temperature
FROM aging_record
WHERE aging_end_date IS NULL
  AND (humidity_level NOT BETWEEN 80 AND 90
       OR temperature NOT BETWEEN 16 AND 20);

-- Q8. How many wheels each farm's milk produced.
SELECT f.farm_name, COUNT(w.wheel_id) AS wheels_produced
FROM farm f
LEFT JOIN milk_batch m   ON m.farm_id       = f.farm_id
LEFT JOIN cheese_wheel w ON w.milk_batch_id = m.milk_batch_id
GROUP BY f.farm_id, f.farm_name
ORDER BY wheels_produced DESC;

-- Q9. Count of wheels per final grade (uses each wheel's latest inspection).
SELECT qc.final_grade, COUNT(*) AS wheel_count
FROM quality_check qc
WHERE qc.inspection_id = (SELECT MAX(q2.inspection_id)
                          FROM quality_check q2
                          WHERE q2.wheel_id = qc.wheel_id)
GROUP BY qc.final_grade;

-- Q10. Trace a bad milk batch: every wheel made from batch 101 and its grade.
SELECT w.wheel_id, w.production_month_year, qc.final_grade
FROM cheese_wheel w
LEFT JOIN quality_check qc ON qc.wheel_id = w.wheel_id
WHERE w.milk_batch_id = 101;


-- ---------------------------------------------------------------------
-- 5. EXAMPLE UPDATES
-- ---------------------------------------------------------------------

-- Record that wheel 5002 was just flipped and brushed.
UPDATE aging_record
SET time_since_flip_brush = 0
WHERE wheel_id = 5002 AND aging_end_date IS NULL;

-- Finish aging for wheel 5002.
UPDATE aging_record
SET aging_end_date = '2026-03-26'
WHERE wheel_id = 5002 AND aging_end_date IS NULL;

-- Add the inspection result for wheel 5002.
INSERT INTO quality_check VALUES (7004, 5002, 'Uniform, solid sound', 'Parmigiano Reggiano');
