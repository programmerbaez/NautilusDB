USE billing;

CREATE TABLE invoices (
  id integer PRIMARY KEY,
  customer varchar(100) NOT NULL,
  total integer NOT NULL
);
CREATE VIEW pending_balance AS
  SELECT id, customer, total FROM invoices;
INSERT INTO invoices VALUES (1, 'Ana', 120);

CREATE USER IF NOT EXISTS 'nautilus'@'%' IDENTIFIED BY 'nautiluspass';
GRANT ALL PRIVILEGES ON billing.* TO 'nautilus'@'%';
CREATE DATABASE archive;
GRANT ALL PRIVILEGES ON archive.* TO 'nautilus'@'%';

USE archive;

CREATE TABLE old_invoices (
  id integer PRIMARY KEY,
  customer varchar(100) NOT NULL
);
INSERT INTO old_invoices VALUES (1, 'Marta');

FLUSH PRIVILEGES;
