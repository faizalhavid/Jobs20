export type DatasetId = "employees_db" | "shop_db" | "saas_db";

export type ColumnMeta = {
  name: string;
  type: string;
  pk?: boolean;
  fk?: string;
};

export type TableMeta = {
  name: string;
  description: string;
  columns: ColumnMeta[];
};

export type SqlDataset = {
  id: DatasetId;
  name: string;
  description: string;
  tables: TableMeta[];
  initSql: string;
};

export const SQL_DATASETS: Record<DatasetId, SqlDataset> = {
  employees_db: {
    id: "employees_db",
    name: "employees_db",
    description: "Company directory with departments, reporting lines, and salary history.",
    tables: [
      {
        name: "departments",
        description: "Company departments and office cities",
        columns: [
          { name: "id", type: "INTEGER", pk: true },
          { name: "name", type: "TEXT" },
          { name: "city", type: "TEXT" },
        ],
      },
      {
        name: "employees",
        description: "Employees and optional manager reference",
        columns: [
          { name: "id", type: "INTEGER", pk: true },
          { name: "name", type: "TEXT" },
          { name: "role", type: "TEXT" },
          { name: "department_id", type: "INTEGER", fk: "departments.id" },
          { name: "manager_id", type: "INTEGER", fk: "employees.id" },
          { name: "salary", type: "INTEGER" },
          { name: "hire_date", type: "TEXT" },
        ],
      },
      {
        name: "projects",
        description: "Active and completed internal initiatives",
        columns: [
          { name: "id", type: "INTEGER", pk: true },
          { name: "name", type: "TEXT" },
          { name: "lead_id", type: "INTEGER", fk: "employees.id" },
          { name: "budget", type: "INTEGER" },
          { name: "status", type: "TEXT" },
        ],
      },
    ],
    initSql: `
CREATE TABLE departments (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL
);

CREATE TABLE employees (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  department_id INTEGER REFERENCES departments(id),
  manager_id INTEGER REFERENCES employees(id),
  salary INTEGER NOT NULL,
  hire_date TEXT NOT NULL
);

CREATE TABLE projects (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  lead_id INTEGER REFERENCES employees(id),
  budget INTEGER NOT NULL,
  status TEXT NOT NULL
);

INSERT INTO departments (id, name, city) VALUES
  (1, 'Engineering', 'Jakarta'),
  (2, 'Product', 'Jakarta'),
  (3, 'Data', 'Singapore'),
  (4, 'Design', 'Bandung'),
  (5, 'Legal', 'Jakarta');

INSERT INTO employees (id, name, role, department_id, manager_id, salary, hire_date) VALUES
  (1, 'Alya Pratama', 'VP Engineering', 1, NULL, 185000, '2020-02-10'),
  (2, 'Budi Santoso', 'Staff Backend Engineer', 1, 1, 138000, '2021-04-01'),
  (3, 'Citra Wijaya', 'Senior Frontend Engineer', 1, 1, 122000, '2021-09-15'),
  (4, 'Dimas Kurniawan', 'Backend Engineer', 1, 2, 95000, '2023-01-20'),
  (5, 'Eka Putri', 'Frontend Engineer', 1, 3, 88000, '2023-07-11'),
  (6, 'Fajar Nugroho', 'Head of Product', 2, NULL, 165000, '2020-06-05'),
  (7, 'Gita Permata', 'Product Manager', 2, 6, 118000, '2022-03-14'),
  (8, 'Hendra Kusuma', 'Data Lead', 3, NULL, 152000, '2021-01-08'),
  (9, 'Indira Sari', 'Analytics Engineer', 3, 8, 110000, '2022-08-22'),
  (10, 'Joko Widodo', 'Data Analyst', 3, 8, 79000, '2024-02-01'),
  (11, 'Kirana Dewi', 'Senior Product Designer', 4, 6, 108000, '2022-05-19'),
  (12, 'Lukman Hakim', 'QA Engineer', 1, 2, 82000, '2024-03-12');

INSERT INTO projects (id, name, lead_id, budget, status) VALUES
  (1, 'Payment Gateway v2', 2, 120000, 'active'),
  (2, 'Design System 3.0', 11, 65000, 'active'),
  (3, 'Warehouse Migration', 8, 190000, 'completed'),
  (4, 'Mobile Checkout', 3, 95000, 'active'),
  (5, 'Self-Serve BI', 9, 55000, 'planned');
`,
  },

  shop_db: {
    id: "shop_db",
    name: "shop_db",
    description: "E-commerce storefront with customers, products, orders, and line items.",
    tables: [
      {
        name: "customers",
        description: "Registered customers and tier",
        columns: [
          { name: "id", type: "INTEGER", pk: true },
          { name: "name", type: "TEXT" },
          { name: "city", type: "TEXT" },
          { name: "tier", type: "TEXT" },
          { name: "created_at", type: "TEXT" },
        ],
      },
      {
        name: "products",
        description: "Store catalog",
        columns: [
          { name: "id", type: "INTEGER", pk: true },
          { name: "name", type: "TEXT" },
          { name: "category", type: "TEXT" },
          { name: "price", type: "INTEGER" },
          { name: "stock", type: "INTEGER" },
        ],
      },
      {
        name: "orders",
        description: "Customer purchase headers",
        columns: [
          { name: "id", type: "INTEGER", pk: true },
          { name: "customer_id", type: "INTEGER", fk: "customers.id" },
          { name: "order_date", type: "TEXT" },
          { name: "status", type: "TEXT" },
          { name: "total", type: "INTEGER" },
        ],
      },
      {
        name: "order_items",
        description: "Line items per order",
        columns: [
          { name: "id", type: "INTEGER", pk: true },
          { name: "order_id", type: "INTEGER", fk: "orders.id" },
          { name: "product_id", type: "INTEGER", fk: "products.id" },
          { name: "qty", type: "INTEGER" },
        ],
      },
    ],
    initSql: `
CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  tier TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL,
  stock INTEGER NOT NULL
);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  order_date TEXT NOT NULL,
  status TEXT NOT NULL,
  total INTEGER NOT NULL
);

CREATE TABLE order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL
);

INSERT INTO customers (id, name, city, tier, created_at) VALUES
  (1, 'Maya Lin', 'Singapore', 'gold', '2024-01-10'),
  (2, 'Raka Putra', 'Jakarta', 'silver', '2024-02-14'),
  (3, 'Nadia Chen', 'Singapore', 'gold', '2024-03-02'),
  (4, 'Taufik Hidayat', 'Bandung', 'free', '2024-04-21'),
  (5, 'Sari Melati', 'Jakarta', 'silver', '2024-05-18'),
  (6, 'Kevin Tan', 'Surabaya', 'free', '2024-06-09');

INSERT INTO products (id, name, category, price, stock) VALUES
  (1, 'Mechanical Keyboard', 'Hardware', 120, 42),
  (2, 'USB-C Hub', 'Hardware', 45, 85),
  (3, 'SQL Deep Dive', 'Books', 35, 120),
  (4, 'Ergonomic Mouse', 'Hardware', 80, 30),
  (5, 'System Design Notes', 'Books', 40, 60),
  (6, 'Laptop Stand', 'Accessories', 55, 18);

INSERT INTO orders (id, customer_id, order_date, status, total) VALUES
  (101, 1, '2025-01-05', 'paid', 165),
  (102, 2, '2025-01-12', 'paid', 120),
  (103, 1, '2025-01-24', 'paid', 80),
  (104, 3, '2025-02-02', 'paid', 200),
  (105, 4, '2025-02-11', 'cancelled', 35),
  (106, 2, '2025-02-19', 'paid', 95),
  (107, 5, '2025-03-03', 'paid', 110),
  (108, 1, '2025-03-14', 'refunded', 45),
  (109, 3, '2025-03-22', 'paid', 155),
  (110, 5, '2025-04-01', 'pending', 80);

INSERT INTO order_items (id, order_id, product_id, qty) VALUES
  (1, 101, 1, 1),
  (2, 101, 2, 1),
  (3, 102, 1, 1),
  (4, 103, 4, 1),
  (5, 104, 1, 1),
  (6, 104, 4, 1),
  (7, 105, 3, 1),
  (8, 106, 6, 1),
  (9, 106, 5, 1),
  (10, 107, 6, 2),
  (11, 108, 2, 1),
  (12, 109, 1, 1),
  (13, 109, 3, 1),
  (14, 110, 4, 1);
`,
  },

  saas_db: {
    id: "saas_db",
    name: "saas_db",
    description: "B2B SaaS monthly revenue, plans, and product events for analytics & query plans.",
    tables: [
      {
        name: "accounts",
        description: "Customer organizations",
        columns: [
          { name: "id", type: "INTEGER", pk: true },
          { name: "name", type: "TEXT" },
          { name: "plan", type: "TEXT" },
          { name: "country", type: "TEXT" },
        ],
      },
      {
        name: "monthly_revenue",
        description: "MRR snapshots by month",
        columns: [
          { name: "id", type: "INTEGER", pk: true },
          { name: "account_id", type: "INTEGER", fk: "accounts.id" },
          { name: "month", type: "TEXT" },
          { name: "mrr", type: "INTEGER" },
        ],
      },
      {
        name: "events",
        description: "Application usage telemetry",
        columns: [
          { name: "id", type: "INTEGER", pk: true },
          { name: "account_id", type: "INTEGER", fk: "accounts.id" },
          { name: "event_type", type: "TEXT" },
          { name: "created_at", type: "TEXT" },
        ],
      },
    ],
    initSql: `
CREATE TABLE accounts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  plan TEXT NOT NULL,
  country TEXT NOT NULL
);

CREATE TABLE monthly_revenue (
  id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  month TEXT NOT NULL,
  mrr INTEGER NOT NULL
);

CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  event_type TEXT NOT NULL,
  created_at TEXT NOT NULL
);

INSERT INTO accounts (id, name, plan, country) VALUES
  (1, 'Acme Labs', 'pro', 'ID'),
  (2, 'Nusantara Cloud', 'enterprise', 'ID'),
  (3, 'Meridian AI', 'pro', 'SG'),
  (4, 'PixelForge', 'starter', 'MY'),
  (5, 'VergeOps', 'enterprise', 'SG');

INSERT INTO monthly_revenue (id, account_id, month, mrr) VALUES
  (1, 1, '2025-01', 200),
  (2, 1, '2025-02', 250),
  (3, 1, '2025-03', 300),
  (4, 2, '2025-01', 1200),
  (5, 2, '2025-02', 1200),
  (6, 2, '2025-03', 1500),
  (7, 3, '2025-01', 350),
  (8, 3, '2025-02', 350),
  (9, 3, '2025-03', 420),
  (10, 4, '2025-01', 50),
  (11, 4, '2025-02', 50),
  (12, 4, '2025-03', 75),
  (13, 5, '2025-01', 900),
  (14, 5, '2025-02', 1100),
  (15, 5, '2025-03', 1100);

INSERT INTO events (id, account_id, event_type, created_at) VALUES
  (1, 1, 'login', '2025-03-01'),
  (2, 1, 'export', '2025-03-02'),
  (3, 2, 'login', '2025-03-02'),
  (4, 2, 'invite', '2025-03-03'),
  (5, 3, 'login', '2025-03-03'),
  (6, 3, 'export', '2025-03-04'),
  (7, 4, 'login', '2025-03-05'),
  (8, 5, 'login', '2025-03-05'),
  (9, 5, 'export', '2025-03-06'),
  (10, 2, 'export', '2025-03-07');
`,
  },
};
