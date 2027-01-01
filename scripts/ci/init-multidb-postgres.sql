CREATE TABLE public.orders (
  id integer PRIMARY KEY,
  customer text NOT NULL,
  total integer NOT NULL
);
CREATE VIEW public.order_totals AS
  SELECT customer, total FROM public.orders;
INSERT INTO public.orders VALUES (1, 'Ana', 120), (2, 'Luis', 80);

CREATE SCHEMA analytics;
CREATE TABLE analytics.daily_revenue (
  day date PRIMARY KEY,
  amount numeric(10, 2) NOT NULL
);
INSERT INTO analytics.daily_revenue VALUES ('2026-11-30', 200.00);

CREATE DATABASE warehouse;

\connect warehouse

CREATE TABLE public.shipments (
  id integer PRIMARY KEY,
  destination text NOT NULL
);
INSERT INTO public.shipments VALUES (1, 'Madrid');

CREATE SCHEMA reporting;
CREATE TABLE reporting.monthly_sales (
  month text PRIMARY KEY,
  total integer NOT NULL
);
INSERT INTO reporting.monthly_sales VALUES ('2026-11', 120);
CREATE VIEW reporting.sales_summary AS
  SELECT month, total FROM reporting.monthly_sales;
