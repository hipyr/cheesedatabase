# Parmesan Cheese Database website

A small Express site that runs every query in `Parmesan_Cheese_Database.sql` against a Supabase (hosted Postgres) database and shows the results plus the SQL behind them.
[https://](https://cheesedatabase.vercel.app/)
## Setup
1. Create a free project at https://supabase.com and save the database password you pick.
2. Click **Connect** in the project, choose **Session pooler**, and copy the URI.
   (The "Direct connection" string is IPv6-only and often fails on home networks.)
3. `cp .env.example .env`, paste the URI as `DATABASE_URL`, and replace `[YOUR-PASSWORD]` with your password.
4. Download the SSL certificate: **Project Settings → Database → SSL Configuration → Download certificate**, and save `prod-ca-2021.crt` in this folder.
5. `npm install`
6. `npm run seed` – builds the tables and sample data from the .sql file (re-run any time to reset).
7. `npm start` – open http://localhost:3000

After seeding you can also browse the tables in Supabase's **Table Editor** or run queries in its **SQL Editor**.

## ER diagram
In draw.io open `Parmesan Cheese Database Diagram (1)(1).drawio`, then File → Export as → SVG, and save it as `public/diagram.svg`. The home page shows it automatically.

## Pages
| Page | Queries | SQL features |
|---|---|---|
| Home | `SELECT *` on all 5 tables | basic SELECT |
| Wheels | Q5 | CASE, EXISTS |
| Wheel lookup | Q1–Q4 | JOINs, scalar subquery, ORDER BY, LIMIT |
| Alerts | Q6–Q7 | IS NULL, BETWEEN / NOT BETWEEN |
| Reports | Q8–Q9 | LEFT JOIN, GROUP BY, COUNT, correlated subquery |
| Trace batch | Q10 | LEFT JOIN with filter |
| Update | section 5 | UPDATE, INSERT, CHECK and FOREIGN KEY constraints |
