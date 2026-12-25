import type { DatasetId } from "./datasets";

export type SqlTrack =
  | "Core Querying"
  | "Joins & Relations"
  | "Aggregation"
  | "Subqueries & CTEs"
  | "Window Functions"
  | "Mutations & Indexing";

export type SqlChallenge = {
  id: string;
  order: number;
  track: SqlTrack;
  difficulty: "easy" | "medium" | "hard";
  datasetId: DatasetId;
  title: string;
  prompt: string;
  starterSql: string;
  solutionSql: string;
  hints: string[];
  requireOrder: boolean;
  mode: "query" | "dml";
  /** For mode === "dml", this SELECT runs after the user's mutation to verify final DB state. */
  verifySql?: string;
};

export const SQL_TRACKS: SqlTrack[] = [
  "Core Querying",
  "Joins & Relations",
  "Aggregation",
  "Subqueries & CTEs",
  "Window Functions",
  "Mutations & Indexing",
];

export const SQL_CHALLENGES: SqlChallenge[] = [
  // ── 1. Core Querying ──
  {
    id: "core-filter-sort",
    order: 1,
    track: "Core Querying",
    difficulty: "easy",
    datasetId: "employees_db",
    title: "High-Earner Roster",
    prompt:
      "Return the name, role, and salary of all employees earning at least 120000, ordered by salary from highest to lowest.",
    starterSql: "SELECT name, role, salary\nFROM employees\n-- add filter and ordering\n;",
    solutionSql:
      "SELECT name, role, salary\nFROM employees\nWHERE salary >= 120000\nORDER BY salary DESC;",
    hints: [
      "Use WHERE salary >= 120000 to keep employees earning at least 120k.",
      "Sort descending with ORDER BY salary DESC.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "core-distinct-cities",
    order: 2,
    track: "Core Querying",
    difficulty: "easy",
    datasetId: "employees_db",
    title: "Unique Office Cities",
    prompt:
      "List each unique city where the company has a department, sorted alphabetically.",
    starterSql: "SELECT city\nFROM departments;",
    solutionSql: "SELECT DISTINCT city\nFROM departments\nORDER BY city ASC;",
    hints: [
      "Use SELECT DISTINCT to remove duplicate city names.",
      "Add ORDER BY city ASC to sort alphabetically.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "core-top-pagination",
    order: 3,
    track: "Core Querying",
    difficulty: "easy",
    datasetId: "employees_db",
    title: "Recent Hires (Top 3)",
    prompt:
      "Fetch the name and hire_date of the 3 most recently hired employees (newest hire_date first).",
    starterSql: "SELECT name, hire_date\nFROM employees\n;",
    solutionSql:
      "SELECT name, hire_date\nFROM employees\nORDER BY hire_date DESC\nLIMIT 3;",
    hints: [
      "ISO dates (YYYY-MM-DD) sort chronologically with ORDER BY hire_date DESC.",
      "Restrict the output to 3 rows using LIMIT 3.",
    ],
    requireOrder: true,
    mode: "query",
  },

  // ── 2. Joins & Relations ──
  {
    id: "join-employee-department",
    order: 4,
    track: "Joins & Relations",
    difficulty: "easy",
    datasetId: "employees_db",
    title: "Employees with Department",
    prompt:
      "Return each employee's name, department name (aliased as department), and city. Sort by employee name ascending.",
    starterSql:
      "SELECT e.name, d.name AS department, d.city\nFROM employees e\n-- join departments\nORDER BY e.name ASC;",
    solutionSql:
      "SELECT e.name, d.name AS department, d.city\nFROM employees e\nINNER JOIN departments d ON d.id = e.department_id\nORDER BY e.name ASC;",
    hints: [
      "Join employees.department_id to departments.id with INNER JOIN.",
      "Keep ORDER BY e.name ASC for deterministic ordering.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "join-empty-departments",
    order: 5,
    track: "Joins & Relations",
    difficulty: "medium",
    datasetId: "employees_db",
    title: "Departments Without Staff",
    prompt:
      "Find the name of every department that currently has zero employees assigned to it (anti-join).",
    starterSql:
      "SELECT d.name\nFROM departments d\n-- find departments with no matching employees\n;",
    solutionSql:
      "SELECT d.name\nFROM departments d\nLEFT JOIN employees e ON e.department_id = d.id\nWHERE e.id IS NULL;",
    hints: [
      "Use a LEFT JOIN so unmatched departments remain in the result with NULL employee columns.",
      "Filter for WHERE e.id IS NULL to keep only empty departments.",
    ],
    requireOrder: false,
    mode: "query",
  },
  {
    id: "join-self-manager",
    order: 6,
    track: "Joins & Relations",
    difficulty: "medium",
    datasetId: "employees_db",
    title: "Reporting Line (Self-Join)",
    prompt:
      "List every employee's name alongside their manager's name (aliased as manager). Include top-level executives with NULL as manager. Sort by employee name ascending.",
    starterSql:
      "SELECT e.name, m.name AS manager\nFROM employees e\n-- self join employees as m\nORDER BY e.name ASC;",
    solutionSql:
      "SELECT e.name, m.name AS manager\nFROM employees e\nLEFT JOIN employees m ON m.id = e.manager_id\nORDER BY e.name ASC;",
    hints: [
      "Join employees to itself using two aliases: e (employee) and m (manager).",
      "Use LEFT JOIN so executives with manager_id IS NULL still appear.",
    ],
    requireOrder: true,
    mode: "query",
  },

  // ── 3. Aggregation ──
  {
    id: "agg-dept-salary",
    order: 7,
    track: "Aggregation",
    difficulty: "easy",
    datasetId: "employees_db",
    title: "Department Headcount & Avg Salary",
    prompt:
      "For each department with employees, show the department name, headcount (COUNT), and rounded average salary (ROUND(AVG(salary), 0) AS avg_salary). Order by avg_salary descending.",
    starterSql:
      "SELECT d.name, COUNT(e.id) AS headcount, ROUND(AVG(e.salary), 0) AS avg_salary\nFROM departments d\nINNER JOIN employees e ON e.department_id = d.id\nGROUP BY d.id, d.name\n;",
    solutionSql:
      "SELECT d.name, COUNT(e.id) AS headcount, ROUND(AVG(e.salary), 0) AS avg_salary\nFROM departments d\nINNER JOIN employees e ON e.department_id = d.id\nGROUP BY d.id, d.name\nORDER BY avg_salary DESC;",
    hints: [
      "Every non-aggregated column in SELECT should appear in GROUP BY.",
      "Sort from highest average pay with ORDER BY avg_salary DESC.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "agg-having-repeat-buyers",
    order: 8,
    track: "Aggregation",
    difficulty: "medium",
    datasetId: "shop_db",
    title: "Repeat Paid Customers",
    prompt:
      "Find customers who have at least 2 'paid' orders. Return customer name, paid_orders count, and total_spent. Order by total_spent descending.",
    starterSql:
      "SELECT c.name, COUNT(o.id) AS paid_orders, SUM(o.total) AS total_spent\nFROM customers c\nINNER JOIN orders o ON o.customer_id = c.id\nWHERE o.status = 'paid'\nGROUP BY c.id, c.name\n-- filter groups with HAVING\n;",
    solutionSql:
      "SELECT c.name, COUNT(o.id) AS paid_orders, SUM(o.total) AS total_spent\nFROM customers c\nINNER JOIN orders o ON o.customer_id = c.id\nWHERE o.status = 'paid'\nGROUP BY c.id, c.name\nHAVING COUNT(o.id) >= 2\nORDER BY total_spent DESC;",
    hints: [
      "WHERE filters rows before grouping; HAVING filters groups after aggregation.",
      "Add HAVING COUNT(o.id) >= 2 and ORDER BY total_spent DESC.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "agg-conditional-case",
    order: 9,
    track: "Aggregation",
    difficulty: "medium",
    datasetId: "shop_db",
    title: "Revenue Breakdown by Status",
    prompt:
      "Return a single row summarizing paid_revenue (sum of total where status = 'paid'), pending_revenue (where status = 'pending'), and lost_revenue (where status IN ('cancelled', 'refunded')).",
    starterSql:
      "SELECT\n  SUM(CASE WHEN status = 'paid' THEN total ELSE 0 END) AS paid_revenue\nFROM orders;",
    solutionSql:
      "SELECT\n  SUM(CASE WHEN status = 'paid' THEN total ELSE 0 END) AS paid_revenue,\n  SUM(CASE WHEN status = 'pending' THEN total ELSE 0 END) AS pending_revenue,\n  SUM(CASE WHEN status IN ('cancelled', 'refunded') THEN total ELSE 0 END) AS lost_revenue\nFROM orders;",
    hints: [
      "Use SUM(CASE WHEN ... THEN total ELSE 0 END) for conditional aggregation.",
      "Group cancelled and refunded together using status IN ('cancelled', 'refunded').",
    ],
    requireOrder: false,
    mode: "query",
  },

  // ── 4. Subqueries & CTEs ──
  {
    id: "cte-above-dept-avg",
    order: 10,
    track: "Subqueries & CTEs",
    difficulty: "medium",
    datasetId: "employees_db",
    title: "Above Department Average",
    prompt:
      "Using a CTE or subquery, return name, department_id, and salary for employees who earn strictly more than the average salary of their own department. Sort by salary descending.",
    starterSql:
      "WITH dept_avg AS (\n  SELECT department_id, AVG(salary) AS avg_sal\n  FROM employees\n  GROUP BY department_id\n)\nSELECT e.name, e.department_id, e.salary\nFROM employees e\n-- join dept_avg and filter\n;",
    solutionSql:
      "WITH dept_avg AS (\n  SELECT department_id, AVG(salary) AS avg_sal\n  FROM employees\n  GROUP BY department_id\n)\nSELECT e.name, e.department_id, e.salary\nFROM employees e\nINNER JOIN dept_avg d ON d.department_id = e.department_id\nWHERE e.salary > d.avg_sal\nORDER BY e.salary DESC;",
    hints: [
      "Join employees to dept_avg on department_id.",
      "Filter with WHERE e.salary > d.avg_sal and sort by e.salary DESC.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "subquery-never-ordered",
    order: 11,
    track: "Subqueries & CTEs",
    difficulty: "medium",
    datasetId: "shop_db",
    title: "Customers Without Paid Orders",
    prompt:
      "Return the name and city of customers who do NOT have any order with status = 'paid' (use NOT EXISTS). Sort by name ascending.",
    starterSql:
      "SELECT c.name, c.city\nFROM customers c\nWHERE NOT EXISTS (\n  -- check for paid orders\n)\nORDER BY c.name ASC;",
    solutionSql:
      "SELECT c.name, c.city\nFROM customers c\nWHERE NOT EXISTS (\n  SELECT 1 FROM orders o\n  WHERE o.customer_id = c.id AND o.status = 'paid'\n)\nORDER BY c.name ASC;",
    hints: [
      "Correlate the subquery on o.customer_id = c.id AND o.status = 'paid'.",
      "NOT EXISTS avoids subtle NULL traps that can happen with NOT IN.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "cte-top-product-revenue",
    order: 12,
    track: "Subqueries & CTEs",
    difficulty: "hard",
    datasetId: "shop_db",
    title: "Top-Selling Products (Paid Orders)",
    prompt:
      "Compute units_sold and revenue (qty * price) per product across 'paid' orders only. Return product name, units_sold, and revenue ordered by revenue descending.",
    starterSql:
      "WITH paid_items AS (\n  SELECT oi.product_id, oi.qty\n  FROM order_items oi\n  INNER JOIN orders o ON o.id = oi.order_id\n  -- filter to paid orders\n)\nSELECT p.name, SUM(pi.qty) AS units_sold, SUM(pi.qty * p.price) AS revenue\nFROM paid_items pi\nINNER JOIN products p ON p.id = pi.product_id\nGROUP BY p.id, p.name\n;",
    solutionSql:
      "WITH paid_items AS (\n  SELECT oi.product_id, oi.qty\n  FROM order_items oi\n  INNER JOIN orders o ON o.id = oi.order_id\n  WHERE o.status = 'paid'\n)\nSELECT p.name, SUM(pi.qty) AS units_sold, SUM(pi.qty * p.price) AS revenue\nFROM paid_items pi\nINNER JOIN products p ON p.id = pi.product_id\nGROUP BY p.id, p.name\nORDER BY revenue DESC;",
    hints: [
      "Filter to o.status = 'paid' inside the CTE before multiplying by price.",
      "Aggregate with SUM(pi.qty) and SUM(pi.qty * p.price).",
    ],
    requireOrder: true,
    mode: "query",
  },

  // ── 5. Window Functions ──
  {
    id: "win-top-earner-per-dept",
    order: 13,
    track: "Window Functions",
    difficulty: "medium",
    datasetId: "employees_db",
    title: "Highest Paid per Department",
    prompt:
      "Using ROW_NUMBER() OVER (PARTITION BY ...), return department name, employee name, and salary for the single highest-paid employee in each department. Sort by salary descending.",
    starterSql:
      "WITH ranked AS (\n  SELECT\n    d.name AS department,\n    e.name,\n    e.salary,\n    ROW_NUMBER() OVER (PARTITION BY e.department_id ORDER BY e.salary DESC) AS rn\n  FROM employees e\n  INNER JOIN departments d ON d.id = e.department_id\n)\nSELECT department, name, salary\nFROM ranked\n-- keep only top row per department\n;",
    solutionSql:
      "WITH ranked AS (\n  SELECT\n    d.name AS department,\n    e.name,\n    e.salary,\n    ROW_NUMBER() OVER (PARTITION BY e.department_id ORDER BY e.salary DESC) AS rn\n  FROM employees e\n  INNER JOIN departments d ON d.id = e.department_id\n)\nSELECT department, name, salary\nFROM ranked\nWHERE rn = 1\nORDER BY salary DESC;",
    hints: [
      "Filter the CTE output with WHERE rn = 1.",
      "Sort the final result with ORDER BY salary DESC.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "win-running-total-mrr",
    order: 14,
    track: "Window Functions",
    difficulty: "hard",
    datasetId: "saas_db",
    title: "Running Total MRR",
    prompt:
      "Aggregate total MRR per month, then compute the cumulative running_mrr across months using a window function. Return month, total_mrr, and running_mrr ordered by month ascending.",
    starterSql:
      "WITH monthly AS (\n  SELECT month, SUM(mrr) AS total_mrr\n  FROM monthly_revenue\n  GROUP BY month\n)\nSELECT\n  month,\n  total_mrr\n  -- add SUM(total_mrr) OVER (ORDER BY month) AS running_mrr\nFROM monthly\nORDER BY month ASC;",
    solutionSql:
      "WITH monthly AS (\n  SELECT month, SUM(mrr) AS total_mrr\n  FROM monthly_revenue\n  GROUP BY month\n)\nSELECT\n  month,\n  total_mrr,\n  SUM(total_mrr) OVER (ORDER BY month) AS running_mrr\nFROM monthly\nORDER BY month ASC;",
    hints: [
      "First GROUP BY month inside a CTE so there is one row per month.",
      "Apply SUM(total_mrr) OVER (ORDER BY month) for the cumulative total.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "win-lag-mom-delta",
    order: 15,
    track: "Window Functions",
    difficulty: "hard",
    datasetId: "saas_db",
    title: "Month-over-Month MRR Delta",
    prompt:
      "For account_id = 1 (Acme Labs), return month, mrr, prev_mrr (previous month's MRR via LAG), and delta (mrr - prev_mrr). Order by month ascending.",
    starterSql:
      "SELECT\n  month,\n  mrr\n  -- add prev_mrr and delta using LAG()\nFROM monthly_revenue\nWHERE account_id = 1\nORDER BY month ASC;",
    solutionSql:
      "SELECT\n  month,\n  mrr,\n  LAG(mrr) OVER (ORDER BY month) AS prev_mrr,\n  mrr - LAG(mrr) OVER (ORDER BY month) AS delta\nFROM monthly_revenue\nWHERE account_id = 1\nORDER BY month ASC;",
    hints: [
      "LAG(mrr) returns NULL for the very first month, so delta will also be NULL.",
      "Keep WHERE account_id = 1 and ORDER BY month ASC.",
    ],
    requireOrder: true,
    mode: "query",
  },

  // ── 6. Mutations & Indexing ──
  {
    id: "dml-insert-dept",
    order: 16,
    track: "Mutations & Indexing",
    difficulty: "easy",
    datasetId: "employees_db",
    title: "Insert New Department",
    prompt:
      "Insert a new department with id = 6, name = 'Security', and city = 'Remote' into the departments table.",
    starterSql: "INSERT INTO departments (id, name, city)\nVALUES (/* fill in values */);",
    solutionSql: "INSERT INTO departments (id, name, city)\nVALUES (6, 'Security', 'Remote');",
    hints: [
      "Specify the target columns (id, name, city) explicitly in INSERT INTO.",
      "Run & Check executes your mutation in a fresh copy of the database and inspects the resulting table.",
    ],
    requireOrder: true,
    mode: "dml",
    verifySql: "SELECT id, name, city FROM departments WHERE id = 6;",
  },
  {
    id: "dml-update-salary",
    order: 17,
    track: "Mutations & Indexing",
    difficulty: "medium",
    datasetId: "employees_db",
    title: "Give Backend Engineer a Raise",
    prompt:
      "Update the salary of every employee in the Engineering department (department_id = 1) earning less than 100000 by increasing it by 10% (multiply by 1.1).",
    starterSql:
      "UPDATE employees\nSET salary = /* increase by 10% */\nWHERE /* Engineering & salary < 100000 */;",
    solutionSql:
      "UPDATE employees\nSET salary = ROUND(salary * 1.1)\nWHERE department_id = 1 AND salary < 100000;",
    hints: [
      "Always test or double-check your WHERE clause before running UPDATE.",
      "Only Engineering employees under 100000 should change.",
    ],
    requireOrder: true,
    mode: "dml",
    verifySql:
      "SELECT id, name, salary FROM employees WHERE department_id = 1 ORDER BY id ASC;",
  },
  {
    id: "dml-delete-cancelled",
    order: 18,
    track: "Mutations & Indexing",
    difficulty: "medium",
    datasetId: "shop_db",
    title: "Purge Cancelled Order Items & Orders",
    prompt:
      "Delete all orders whose status is 'cancelled' (first remove their child rows from order_items to respect the foreign key relationship).",
    starterSql:
      "-- Step 1: delete matching rows from order_items\n-- Step 2: delete cancelled rows from orders\n",
    solutionSql:
      "DELETE FROM order_items\nWHERE order_id IN (SELECT id FROM orders WHERE status = 'cancelled');\n\nDELETE FROM orders\nWHERE status = 'cancelled';",
    hints: [
      "Remove dependent rows in order_items first before deleting from orders.",
      "You can run multiple semicolon-separated statements in the editor.",
    ],
    requireOrder: true,
    mode: "dml",
    verifySql: "SELECT id, status FROM orders ORDER BY id ASC;",
  },

  // ── 7. Real-World Interview Pack (Basic → Advanced) ──
  {
    id: "core-like-between",
    order: 19,
    track: "Core Querying",
    difficulty: "easy",
    datasetId: "employees_db",
    title: "Search Engineers Hired in 2023–2024",
    prompt:
      "Return name, role, and hire_date for employees whose role contains 'Engineer' (case-insensitive) and who were hired between '2023-01-01' and '2024-12-31'. Order by hire_date ascending.",
    starterSql:
      "SELECT name, role, hire_date\nFROM employees\n-- filter with LIKE and BETWEEN\nORDER BY hire_date ASC;",
    solutionSql:
      "SELECT name, role, hire_date\nFROM employees\nWHERE LOWER(role) LIKE '%engineer%'\n  AND hire_date BETWEEN '2023-01-01' AND '2024-12-31'\nORDER BY hire_date ASC;",
    hints: [
      "Use LOWER(role) LIKE '%engineer%' so matching is reliable across casings.",
      "BETWEEN is inclusive on both date boundaries.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "core-coalesce-null",
    order: 20,
    track: "Core Querying",
    difficulty: "easy",
    datasetId: "employees_db",
    title: "Fallback Label for Executives",
    prompt:
      "Return each employee's name and COALESCE(manager_id, 0) aliased as manager_ref so top-level leaders show 0 instead of NULL. Order by manager_ref ASC, name ASC.",
    starterSql:
      "SELECT name, manager_id\nFROM employees\n-- replace NULL with 0 using COALESCE\n;",
    solutionSql:
      "SELECT name, COALESCE(manager_id, 0) AS manager_ref\nFROM employees\nORDER BY manager_ref ASC, name ASC;",
    hints: [
      "COALESCE(expr, fallback) returns the first non-NULL value.",
      "Sort by manager_ref ASC, name ASC.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "join-three-table-orders",
    order: 21,
    track: "Joins & Relations",
    difficulty: "medium",
    datasetId: "shop_db",
    title: "Multi-Table Purchase Log",
    prompt:
      "Join customers, orders, order_items, and products to list every 'paid' line item with columns: customer_name, product_name, qty, and line_total (qty * price). Order by line_total DESC, customer_name ASC, product_name ASC.",
    starterSql:
      "SELECT c.name AS customer_name, p.name AS product_name, oi.qty, oi.qty * p.price AS line_total\nFROM orders o\n-- join customers, order_items, products\nWHERE o.status = 'paid'\nORDER BY line_total DESC, customer_name ASC, product_name ASC;",
    solutionSql:
      "SELECT c.name AS customer_name, p.name AS product_name, oi.qty, oi.qty * p.price AS line_total\nFROM orders o\nINNER JOIN customers c ON c.id = o.customer_id\nINNER JOIN order_items oi ON oi.order_id = o.id\nINNER JOIN products p ON p.id = oi.product_id\nWHERE o.status = 'paid'\nORDER BY line_total DESC, customer_name ASC, product_name ASC;",
    hints: [
      "Connect orders -> customers (customer_id), orders -> order_items (order_id), and order_items -> products (product_id).",
      "Keep the WHERE o.status = 'paid' filter and final ORDER BY.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "agg-cancellation-rate",
    order: 22,
    track: "Aggregation",
    difficulty: "medium",
    datasetId: "shop_db",
    title: "Order Success & Cancel Rate",
    prompt:
      "Compute a single KPI row showing total_orders, paid_rate_pct (percentage of paid orders rounded to 1 decimal), and cancel_or_refund_pct (percentage of cancelled or refunded orders rounded to 1 decimal).",
    starterSql:
      "SELECT\n  COUNT(*) AS total_orders\n  -- add ROUND(100.0 * SUM(CASE ...) / COUNT(*), 1)\nFROM orders;",
    solutionSql:
      "SELECT\n  COUNT(*) AS total_orders,\n  ROUND(100.0 * SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) / COUNT(*), 1) AS paid_rate_pct,\n  ROUND(100.0 * SUM(CASE WHEN status IN ('cancelled', 'refunded') THEN 1 ELSE 0 END) / COUNT(*), 1) AS cancel_or_refund_pct\nFROM orders;",
    hints: [
      "Multiply by 100.0 (float) before dividing so SQLite doesn't perform integer truncation.",
      "Wrap the percentage expression in ROUND(..., 1).",
    ],
    requireOrder: false,
    mode: "query",
  },
  {
    id: "agg-monthly-active-buyers",
    order: 23,
    track: "Aggregation",
    difficulty: "medium",
    datasetId: "shop_db",
    title: "Monthly Active Buyers",
    prompt:
      "Group orders by month (SUBSTR(order_date, 1, 7) AS month) for 'paid' orders only. Return month, unique_buyers (COUNT DISTINCT customer_id), and total_revenue. Order by month ASC.",
    starterSql:
      "SELECT\n  SUBSTR(order_date, 1, 7) AS month\n  -- add COUNT(DISTINCT customer_id) and SUM(total)\nFROM orders\nWHERE status = 'paid'\nGROUP BY month\nORDER BY month ASC;",
    solutionSql:
      "SELECT\n  SUBSTR(order_date, 1, 7) AS month,\n  COUNT(DISTINCT customer_id) AS unique_buyers,\n  SUM(total) AS total_revenue\nFROM orders\nWHERE status = 'paid'\nGROUP BY month\nORDER BY month ASC;",
    hints: [
      "COUNT(DISTINCT customer_id) ensures repeat buyers in the same month are counted once.",
      "SUBSTR(order_date, 1, 7) extracts 'YYYY-MM' from ISO date strings.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "subquery-second-highest-salary",
    order: 24,
    track: "Subqueries & CTEs",
    difficulty: "medium",
    datasetId: "employees_db",
    title: "Second Highest Salary (Classic)",
    prompt:
      "Return the single second-highest distinct salary across the entire company (aliased as second_highest_salary). A classic SQL interview question!",
    starterSql:
      "SELECT MAX(salary) AS second_highest_salary\nFROM employees\n-- exclude the overall maximum salary\n;",
    solutionSql:
      "SELECT MAX(salary) AS second_highest_salary\nFROM employees\nWHERE salary < (SELECT MAX(salary) FROM employees);",
    hints: [
      "Filter out the highest salary with WHERE salary < (SELECT MAX(salary) FROM employees).",
      "Taking MAX(salary) of the remaining rows handles ties cleanly and returns NULL if none exists.",
    ],
    requireOrder: false,
    mode: "query",
  },
  {
    id: "cte-union-all-feed",
    order: 25,
    track: "Subqueries & CTEs",
    difficulty: "medium",
    datasetId: "employees_db",
    title: "Unified Entity Feed (UNION ALL)",
    prompt:
      "Combine employee names (with type = 'employee') and department names (with type = 'department') into one result with columns (entity_type, label). Order by entity_type ASC, label ASC.",
    starterSql:
      "SELECT 'employee' AS entity_type, name AS label FROM employees\n-- UNION ALL departments\n;",
    solutionSql:
      "SELECT 'employee' AS entity_type, name AS label FROM employees\nUNION ALL\nSELECT 'department' AS entity_type, name AS label FROM departments\nORDER BY entity_type ASC, label ASC;",
    hints: [
      "Both branches of UNION ALL must return the same number of columns with compatible order.",
      "Apply ORDER BY once at the very end of the combined query.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "cte-consecutive-month-buyers",
    order: 26,
    track: "Subqueries & CTEs",
    difficulty: "hard",
    datasetId: "shop_db",
    title: "Cross-Month Retained Customers",
    prompt:
      "Find customers who made at least one 'paid' order in BOTH '2025-01' AND '2025-02'. Return customer id and name, ordered by id ASC.",
    starterSql:
      "WITH jan AS (\n  SELECT DISTINCT customer_id FROM orders WHERE status = 'paid' AND SUBSTR(order_date, 1, 7) = '2025-01'\n)\nSELECT c.id, c.name\nFROM customers c\n-- intersect with February paid buyers\nORDER BY c.id ASC;",
    solutionSql:
      "WITH jan AS (\n  SELECT DISTINCT customer_id FROM orders WHERE status = 'paid' AND SUBSTR(order_date, 1, 7) = '2025-01'\n),\nfeb AS (\n  SELECT DISTINCT customer_id FROM orders WHERE status = 'paid' AND SUBSTR(order_date, 1, 7) = '2025-02'\n)\nSELECT c.id, c.name\nFROM customers c\nINNER JOIN jan ON jan.customer_id = c.id\nINNER JOIN feb ON feb.customer_id = c.id\nORDER BY c.id ASC;",
    hints: [
      "Build two distinct customer sets (one for 2025-01 and one for 2025-02).",
      "INNER JOIN both CTEs onto customers (or use INTERSECT).",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "win-dense-rank-top2",
    order: 27,
    track: "Window Functions",
    difficulty: "hard",
    datasetId: "employees_db",
    title: "Top 2 Salaries per Department (DENSE_RANK)",
    prompt:
      "Using DENSE_RANK() partitioned by department_id, return department, name, salary, and sal_rank for the top 2 salary tiers in every department. Order by department ASC, salary DESC.",
    starterSql:
      "WITH ranked AS (\n  SELECT\n    d.name AS department,\n    e.name,\n    e.salary\n    -- add DENSE_RANK() OVER (...) AS sal_rank\n  FROM employees e\n  INNER JOIN departments d ON d.id = e.department_id\n)\nSELECT department, name, salary, sal_rank\nFROM ranked\nWHERE sal_rank <= 2\nORDER BY department ASC, salary DESC;",
    solutionSql:
      "WITH ranked AS (\n  SELECT\n    d.name AS department,\n    e.name,\n    e.salary,\n    DENSE_RANK() OVER (PARTITION BY e.department_id ORDER BY e.salary DESC) AS sal_rank\n  FROM employees e\n  INNER JOIN departments d ON d.id = e.department_id\n)\nSELECT department, name, salary, sal_rank\nFROM ranked\nWHERE sal_rank <= 2\nORDER BY department ASC, salary DESC;",
    hints: [
      "DENSE_RANK() avoids gaps when two employees share the exact same salary.",
      "Filter the outer query with WHERE sal_rank <= 2.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "win-pct-of-total-mrr",
    order: 28,
    track: "Window Functions",
    difficulty: "medium",
    datasetId: "saas_db",
    title: "Revenue Share (% of Total MRR)",
    prompt:
      "For month = '2025-03', return each account's name, mrr, and share_pct (percentage of total March MRR rounded to 1 decimal using a window SUM). Order by mrr DESC.",
    starterSql:
      "SELECT\n  a.name,\n  r.mrr\n  -- add ROUND(100.0 * r.mrr / SUM(r.mrr) OVER (), 1) AS share_pct\nFROM monthly_revenue r\nINNER JOIN accounts a ON a.id = r.account_id\nWHERE r.month = '2025-03'\nORDER BY r.mrr DESC;",
    solutionSql:
      "SELECT\n  a.name,\n  r.mrr,\n  ROUND(100.0 * r.mrr / SUM(r.mrr) OVER (), 1) AS share_pct\nFROM monthly_revenue r\nINNER JOIN accounts a ON a.id = r.account_id\nWHERE r.month = '2025-03'\nORDER BY r.mrr DESC;",
    hints: [
      "An empty OVER () window sums across all filtered rows without collapsing them.",
      "Remember to multiply by 100.0 before dividing.",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "win-lead-next-mrr",
    order: 29,
    track: "Window Functions",
    difficulty: "hard",
    datasetId: "saas_db",
    title: "Next-Month Expansion Flag (LEAD)",
    prompt:
      "For each account's monthly MRR row, use LEAD(mrr) OVER (PARTITION BY account_id ORDER BY month) to return account_id, month, mrr, and next_mrr. Include only rows where next_mrr > mrr (expansion months). Order by account_id ASC, month ASC.",
    starterSql:
      "WITH lookahead AS (\n  SELECT\n    account_id,\n    month,\n    mrr,\n    LEAD(mrr) OVER (PARTITION BY account_id ORDER BY month) AS next_mrr\n  FROM monthly_revenue\n)\nSELECT account_id, month, mrr, next_mrr\nFROM lookahead\n-- keep only expansion months\n;",
    solutionSql:
      "WITH lookahead AS (\n  SELECT\n    account_id,\n    month,\n    mrr,\n    LEAD(mrr) OVER (PARTITION BY account_id ORDER BY month) AS next_mrr\n  FROM monthly_revenue\n)\nSELECT account_id, month, mrr, next_mrr\nFROM lookahead\nWHERE next_mrr > mrr\nORDER BY account_id ASC, month ASC;",
    hints: [
      "Window functions cannot appear in WHERE directly — wrap them in a CTE first.",
      "Filter WHERE next_mrr > mrr (which also drops NULL automatically).",
    ],
    requireOrder: true,
    mode: "query",
  },
  {
    id: "cte-recursive-org-chart",
    order: 30,
    track: "Subqueries & CTEs",
    difficulty: "hard",
    datasetId: "employees_db",
    title: "Recursive Org Hierarchy Depth",
    prompt:
      "Using WITH RECURSIVE, compute every employee's reporting depth (0 for executives with manager_id IS NULL, 1 for direct reports, 2 for reports of reports, etc.). Return id, name, and depth ordered by depth ASC, id ASC.",
    starterSql:
      "WITH RECURSIVE org AS (\n  -- anchor: top-level leaders (depth = 0)\n  SELECT id, name, 0 AS depth\n  FROM employees\n  WHERE manager_id IS NULL\n  UNION ALL\n  -- recursive step: direct reports (depth + 1)\n  SELECT e.id, e.name, o.depth + 1\n  FROM employees e\n  INNER JOIN org o ON e.manager_id = o.id\n)\nSELECT id, name, depth\nFROM org\n-- order by depth ASC, id ASC\n;",
    solutionSql:
      "WITH RECURSIVE org AS (\n  SELECT id, name, 0 AS depth\n  FROM employees\n  WHERE manager_id IS NULL\n  UNION ALL\n  SELECT e.id, e.name, o.depth + 1\n  FROM employees e\n  INNER JOIN org o ON e.manager_id = o.id\n)\nSELECT id, name, depth\nFROM org\nORDER BY depth ASC, id ASC;",
    hints: [
      "Every recursive CTE has an anchor SELECT, UNION ALL, and a recursive SELECT referencing itself.",
      "Finish with ORDER BY depth ASC, id ASC.",
    ],
    requireOrder: true,
    mode: "query",
  },
];

export function getChallengeById(id: string): SqlChallenge | undefined {
  return SQL_CHALLENGES.find((c) => c.id === id);
}
