const { createServer } = require("node:http");
const { existsSync } = require("node:fs");
const {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { join } = require("node:path");
const nodemailer = require("nodemailer");

const envFile = join(__dirname, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const port = Number(process.env.PORT || 5000);
const database = new DatabaseSync(join(__dirname, "database.db"));
const roles = new Set(["super_admin", "project_manager", "team_lead", "employee"]);
const roleLabels = {
  super_admin: "Super Admin",
  project_manager: "Project Manager",
  team_lead: "Team Lead",
  employee: "Employee",
};
const projectStatuses = new Set(["planning", "active", "on_hold", "completed"]);
const taskStatuses = new Set(["todo", "in_progress", "blocked", "review", "completed"]);
const taskPriorities = new Set(["low", "medium", "high"]);
const milestoneStatuses = new Set(["upcoming", "in_progress", "completed"]);
const allowedOrigins = new Set([
  "http://localhost:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:3001",
  process.env.FRONTEND_ORIGIN,
].filter(Boolean));
const tokenSecret = process.env.AUTH_SECRET || randomBytes(32).toString("hex");

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function migrateUsers() {
  const table = database.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'",
  ).get();

  if (!table) {
    database.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('super_admin', 'project_manager', 'team_lead', 'employee')),
        name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    return;
  }

  const columns = new Set(
    database.prepare("PRAGMA table_info(users)").all().map((column) => column.name),
  );
  if (table.sql.includes("'super_admin'") && columns.has("name")) return;

  const nameColumn = columns.has("name") ? "name" : null;
  const users = database.prepare(
    `SELECT id, email, password_hash, salt, role, created_at${nameColumn ? ", name" : ""} FROM users`,
  ).all();

  database.exec("BEGIN IMMEDIATE");
  try {
    database.exec(`
      CREATE TABLE users_migrated (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('super_admin', 'project_manager', 'team_lead', 'employee')),
        name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    const insertUser = database.prepare(
      "INSERT INTO users_migrated (id, email, password_hash, salt, role, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    for (const user of users) {
      const role = user.role === "admin"
        ? "super_admin"
        : user.role === "manager"
          ? "project_manager"
          : user.role;
      if (!roles.has(role)) throw new Error(`Cannot migrate unsupported user role: ${user.role}`);
      insertUser.run(
        user.id,
        user.email,
        user.password_hash,
        user.salt,
        role,
        user.name || user.email.split("@")[0],
        user.created_at,
      );
    }
    database.exec("DROP TABLE users; ALTER TABLE users_migrated RENAME TO users; COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

database.exec("PRAGMA foreign_keys = ON");
migrateUsers();
const userColumns = new Set(
  database.prepare("PRAGMA table_info(users)").all().map((column) => column.name),
);
if (!userColumns.has("otp_login_enabled")) {
  database.exec("ALTER TABLE users ADD COLUMN otp_login_enabled INTEGER NOT NULL DEFAULT 0 CHECK (otp_login_enabled IN (0, 1))");
}
database.exec(`
  CREATE TABLE IF NOT EXISTS invitations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('super_admin', 'project_manager', 'team_lead', 'employee')),
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    accepted_at TEXT,
    revoked_at TEXT,
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_invitations_pending_email
    ON invitations(email) WHERE accepted_at IS NULL AND revoked_at IS NULL;
  CREATE INDEX IF NOT EXISTS idx_invitations_created_by ON invitations(created_by, created_at);
  CREATE TABLE IF NOT EXISTS email_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('invitation', 'login')),
    invitation_id INTEGER REFERENCES invitations(id),
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_email_codes_lookup
    ON email_codes(email, purpose, invitation_id, created_at);
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    objective TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'planning' CHECK (status IN ('planning', 'active', 'on_hold', 'completed')),
    owner_id INTEGER NOT NULL REFERENCES users(id),
    created_by INTEGER NOT NULL REFERENCES users(id),
    start_date TEXT,
    due_date TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS project_members (
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    project_role TEXT NOT NULL CHECK (project_role IN ('project_manager', 'team_lead', 'employee')),
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (project_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    assignee_id INTEGER REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'blocked', 'review', 'completed')),
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    due_date TEXT,
    blocker TEXT NOT NULL DEFAULT '',
    deliverable TEXT NOT NULL DEFAULT '',
    created_by INTEGER NOT NULL REFERENCES users(id),
    completed_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS milestones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    due_date TEXT,
    status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'in_progress', 'completed')),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS task_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    actor_id INTEGER NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id);
  CREATE INDEX IF NOT EXISTS idx_project_members_user ON project_members(user_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_project_status ON tasks(project_id, status);
  CREATE INDEX IF NOT EXISTS idx_tasks_assignee_due ON tasks(assignee_id, due_date);
  CREATE INDEX IF NOT EXISTS idx_milestones_project_due ON milestones(project_id, due_date);
  CREATE INDEX IF NOT EXISTS idx_comments_task ON task_comments(task_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_activity_project ON activity_log(project_id, created_at);
`);

if (database.prepare("SELECT COUNT(*) AS count FROM users").get().count === 0) {
  if (process.env.NODE_ENV === "production" && !process.env.ADMIN_PASSWORD) {
    throw new Error("Set ADMIN_PASSWORD before starting with an empty production database.");
  }

  const email = (process.env.ADMIN_EMAIL || "admin@local.test").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || randomBytes(12).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const passwordHash = scryptSync(password, salt, 64).toString("hex");
  database.prepare(
    "INSERT INTO users (email, password_hash, salt, role, name) VALUES (?, ?, ?, 'super_admin', ?)",
  ).run(email, passwordHash, salt, email.split("@")[0]);
  console.log("Created initial super admin account:");
  console.log(`  Email: ${email}`);
  console.log(`  Password: ${password}`);
  console.log("Save this password; it is shown only once.");
}

function sendJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function getEmailSettings() {
  const host = process.env.SMTP_HOST?.trim();
  const from = process.env.SMTP_FROM?.trim();
  if (!host || !from) {
    throw new HttpError(503, "Email delivery is not configured. Set SMTP_HOST and SMTP_FROM in bone/backend/.env.");
  }

  const portValue = process.env.SMTP_PORT || "587";
  if (!/^\d+$/.test(portValue)) throw new HttpError(503, "SMTP_PORT must be a valid port number.");
  const port = Number(portValue);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new HttpError(503, "SMTP_PORT must be between 1 and 65535.");
  }

  function readBoolean(name, fallback) {
    const value = process.env[name]?.trim().toLowerCase();
    if (value === undefined || value === "") return fallback;
    if (value === "true") return true;
    if (value === "false") return false;
    throw new HttpError(503, `${name} must be true or false.`);
  }

  const secure = readBoolean("SMTP_SECURE", port === 465);
  const requireTLS = readBoolean("SMTP_REQUIRE_TLS", !secure);
  const username = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASS;
  if (Boolean(username) !== Boolean(password)) {
    throw new HttpError(503, "Set both SMTP_USER and SMTP_PASS in bone/backend/.env. For Gmail, SMTP_PASS must be an App Password.");
  }

  const configuredAppUrl = process.env.APP_BASE_URL?.trim()
    || process.env.FRONTEND_ORIGIN?.trim()
    || (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000");
  if (!configuredAppUrl) {
    throw new HttpError(503, "Set APP_BASE_URL to the frontend URL before sending invitations.");
  }

  let appUrl;
  try {
    appUrl = new URL(configuredAppUrl);
  } catch {
    throw new HttpError(503, "APP_BASE_URL must be a valid frontend URL.");
  }
  if (!["http:", "https:"].includes(appUrl.protocol) || appUrl.username || appUrl.password) {
    throw new HttpError(503, "APP_BASE_URL must use HTTP or HTTPS and must not contain credentials.");
  }
  if (process.env.NODE_ENV === "production" && appUrl.protocol !== "https:") {
    throw new HttpError(503, "APP_BASE_URL must use HTTPS in production.");
  }

  return {
    host,
    port,
    secure,
    requireTLS,
    from,
    auth: username ? { user: username, pass: password } : undefined,
    appBaseUrl: appUrl.origin,
  };
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character]);
}

async function sendSmtpEmail(settings, recipient, message) {
  const transporter = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    requireTLS: settings.requireTLS,
    auth: settings.auth,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });

  let result;
  try {
    result = await transporter.sendMail({
      from: settings.from,
      to: recipient,
      ...message,
    });
  } catch (error) {
    console.error(`Email delivery failed (${error?.code || "UNKNOWN"}).`);
    throw new HttpError(502, "The email could not be sent. Check SMTP settings and connectivity, then try again.");
  } finally {
    transporter.close();
  }

  const acceptedRecipients = Array.isArray(result.accepted) ? result.accepted : [];
  if (!acceptedRecipients.some((accepted) => String(accepted).toLowerCase() === recipient.toLowerCase())) {
    console.error("The SMTP server did not accept the email recipient.");
    throw new HttpError(502, "The email was not accepted by the SMTP server. Check the recipient and try again.");
  }
}

async function sendInvitationEmail(settings, invitation, invitationUrl) {
  const roleLabel = roleLabels[invitation.role];
  const safeName = escapeHtml(invitation.name);
  const safeRole = escapeHtml(roleLabel);
  const safeUrl = escapeHtml(invitationUrl);
  await sendSmtpEmail(settings, invitation.email, {
    subject: `You're invited to join PMS as ${roleLabel}`,
    text: `Hello ${invitation.name},\n\nYou have been invited to join PMS as a ${roleLabel}. Open this one-time invitation link to request a sign-in code:\n${invitationUrl}\n\nThe invitation expires in 72 hours.`,
    html: `<p>Hello ${safeName},</p><p>You have been invited to join PMS as a <strong>${safeRole}</strong>.</p><p><a href="${safeUrl}">Open your invitation</a> to request a one-time sign-in code.</p><p>This invitation expires in 72 hours.</p>`,
  });
}

function hashEmailCode(email, purpose, code) {
  return createHmac("sha256", tokenSecret)
    .update(`${purpose}:${email}:${code}`)
    .digest("hex");
}

async function issueEmailCode(settings, email, purpose, invitationId = null) {
  const code = String(randomInt(100000, 1000000));
  let codeId;
  database.exec("BEGIN IMMEDIATE");
  try {
    database.prepare("DELETE FROM email_codes WHERE created_at < datetime('now', '-1 day')").run();
    const recent = database.prepare(`
      SELECT COUNT(*) AS count
      FROM email_codes
      WHERE email = ? AND purpose = ? AND created_at >= datetime('now', '-1 minute')
    `).get(email, purpose).count;
    if (recent >= 1) throw new HttpError(429, "Wait one minute before requesting another code.");
    const hourly = database.prepare(`
      SELECT COUNT(*) AS count
      FROM email_codes
      WHERE email = ? AND purpose = ? AND created_at >= datetime('now', '-1 hour')
    `).get(email, purpose).count;
    if (hourly >= 5) throw new HttpError(429, "Too many code requests. Try again in an hour.");

    database.prepare(`
      UPDATE email_codes SET consumed_at = CURRENT_TIMESTAMP
      WHERE email = ? AND purpose = ? AND invitation_id IS ? AND consumed_at IS NULL
    `).run(email, purpose, invitationId);
    const result = database.prepare(`
      INSERT INTO email_codes (email, purpose, invitation_id, code_hash, expires_at)
      VALUES (?, ?, ?, ?, datetime('now', '+10 minutes'))
    `).run(email, purpose, invitationId, hashEmailCode(email, purpose, code));
    codeId = Number(result.lastInsertRowid);
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }

  const invitationCopy = purpose === "invitation";
  try {
    await sendSmtpEmail(settings, email, {
      subject: invitationCopy ? "Your PMS invitation sign-in code" : "Your PMS sign-in code",
      text: `Your one-time code is ${code}. Enter it in PMS to ${invitationCopy ? "accept your invitation" : "sign in"}. It expires in 10 minutes. If you did not request it, you can ignore this email.`,
      html: `<p>Your one-time PMS code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:5px">${code}</p><p>Enter it to ${invitationCopy ? "accept your invitation" : "sign in"}. It expires in 10 minutes. If you did not request it, you can ignore this email.</p>`,
    });
  } catch (error) {
    database.prepare(`
      UPDATE email_codes SET consumed_at = CURRENT_TIMESTAMP
      WHERE id = ? AND consumed_at IS NULL
    `).run(codeId);
    throw error;
  }
}

function consumeEmailCode(email, purpose, code, invitationId = null) {
  let codeRow;
  let validationError;
  database.exec("BEGIN IMMEDIATE");
  try {
    codeRow = database.prepare(`
      SELECT id, code_hash, attempts
      FROM email_codes
      WHERE email = ? AND purpose = ? AND invitation_id IS ? AND consumed_at IS NULL
        AND expires_at > CURRENT_TIMESTAMP
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    `).get(email, purpose, invitationId);

    if (!codeRow) {
      validationError = new HttpError(401, "The code is invalid or expired. Request a new one and try again.");
    } else if (codeRow.attempts >= 5) {
      database.prepare("UPDATE email_codes SET consumed_at = CURRENT_TIMESTAMP WHERE id = ?").run(codeRow.id);
      validationError = new HttpError(401, "The code is invalid or expired. Request a new one and try again.");
    } else {
      const expected = Buffer.from(codeRow.code_hash, "hex");
      const supplied = Buffer.from(hashEmailCode(email, purpose, code), "hex");
      if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
        const attempts = codeRow.attempts + 1;
        database.prepare(`
          UPDATE email_codes SET attempts = ?,
            consumed_at = CASE WHEN ? >= 5 THEN CURRENT_TIMESTAMP ELSE consumed_at END
          WHERE id = ?
        `).run(attempts, attempts, codeRow.id);
        validationError = new HttpError(401, "The code is invalid or expired. Request a new one and try again.");
      } else {
        database.prepare("UPDATE email_codes SET consumed_at = CURRENT_TIMESTAMP WHERE id = ?").run(codeRow.id);
      }
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
  if (validationError) throw validationError;
  return codeRow;
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    let tooLarge = false;
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 65_536) tooLarge = true;
    });
    request.on("end", () => {
      if (tooLarge) {
        reject(new HttpError(413, "Request body is too large."));
        return;
      }
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new HttpError(400, "Invalid JSON request body."));
      }
    });
    request.on("error", reject);
  });
}

function requireObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "A JSON object is required.");
  }
}

function requiredText(value, field, maxLength = 200) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(400, `${field} is required and must be at most ${maxLength} characters.`);
  }
  return value.trim();
}

function optionalText(value, field, maxLength = 4000) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new HttpError(400, `${field} must be a string of at most ${maxLength} characters.`);
  }
  return value.trim();
}

function optionalDate(value, field) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const parsedDate = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00Z`)
    : null;
  if (
    !parsedDate
    || Number.isNaN(parsedDate.getTime())
    || parsedDate.toISOString().slice(0, 10) !== value
  ) {
    throw new HttpError(400, `${field} must be a valid date in YYYY-MM-DD format.`);
  }
  return value;
}

function parseId(value, field = "id") {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, `${field} is invalid.`);
  return id;
}

function requireRole(user, allowedRoles) {
  if (!allowedRoles.includes(user.role)) throw new HttpError(403, "You do not have permission to do that.");
}

function createToken(user) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    sub: user.id,
    exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60,
  })).toString("base64url");
  const signature = createHmac("sha256", tokenSecret)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${signature}`;
}

function hashInvitationToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function authenticate(request) {
  const authorization = request.headers.authorization || "";
  const match = authorization.match(/^Bearer ([\w.-]+)$/);
  if (!match) throw new HttpError(401, "Please sign in to continue.");

  const parts = match[1].split(".");
  if (parts.length !== 3) throw new HttpError(401, "Your session is invalid. Please sign in again.");
  const [header, payload, signature] = parts;
  const expected = createHmac("sha256", tokenSecret)
    .update(`${header}.${payload}`)
    .digest();
  const supplied = Buffer.from(signature, "base64url");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw new HttpError(401, "Your session is invalid. Please sign in again.");
  }

  let claims;
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new HttpError(401, "Your session is invalid. Please sign in again.");
  }
  if (!Number.isSafeInteger(claims.sub) || claims.exp <= Math.floor(Date.now() / 1000)) {
    throw new HttpError(401, "Your session has expired. Please sign in again.");
  }

  const user = database.prepare(
    "SELECT id, email, name, role, otp_login_enabled FROM users WHERE id = ?",
  ).get(claims.sub);
  if (!user) throw new HttpError(401, "Your account is no longer available.");
  return user;
}

function insertActivity(projectId, entityType, entityId, actorId, action, details = {}) {
  database.prepare(`
    INSERT INTO activity_log (project_id, entity_type, entity_id, actor_id, action, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(projectId, entityType, entityId, actorId, action, JSON.stringify(details));
}

function getAccessibleProjects(user) {
  if (user.role === "super_admin") {
    return database.prepare("SELECT id FROM projects").all().map((project) => project.id);
  }
  return database.prepare(`
    SELECT DISTINCT p.id
    FROM projects p
    LEFT JOIN project_members pm ON pm.project_id = p.id
    WHERE p.owner_id = ? OR pm.user_id = ?
  `).all(user.id, user.id).map((project) => project.id);
}

function getProject(projectId) {
  const project = database.prepare(`
    SELECT p.*, u.name AS owner_name, u.email AS owner_email
    FROM projects p
    JOIN users u ON u.id = p.owner_id
    WHERE p.id = ?
  `).get(projectId);
  if (!project) throw new HttpError(404, "Project not found.");
  return project;
}

function getProjectMembership(projectId, userId) {
  return database.prepare(
    "SELECT project_role FROM project_members WHERE project_id = ? AND user_id = ?",
  ).get(projectId, userId);
}

function ensureProjectAccess(project, user) {
  if (user.role === "super_admin" || project.owner_id === user.id) return;
  if (!getProjectMembership(project.id, user.id)) {
    throw new HttpError(403, "You do not have access to this project.");
  }
}

function canManageProject(project, user) {
  if (user.role === "super_admin") return true;
  const membership = getProjectMembership(project.id, user.id);
  return user.role === "project_manager"
    && (project.owner_id === user.id || membership?.project_role === "project_manager");
}

function canManageTasks(project, user) {
  if (canManageProject(project, user)) return true;
  return user.role === "team_lead"
    && getProjectMembership(project.id, user.id)?.project_role === "team_lead";
}

function getUser(userId) {
  const user = database.prepare(
    "SELECT id, email, name, role, otp_login_enabled FROM users WHERE id = ?",
  ).get(userId);
  if (!user) throw new HttpError(404, "User not found.");
  return user;
}

function getProjectIdsFilter(user, field = "project_id") {
  const ids = getAccessibleProjects(user);
  if (user.role === "super_admin") return { clause: "", params: [] };
  if (!ids.length) return { clause: " AND 1 = 0", params: [] };
  return {
    clause: ` AND ${field} IN (${ids.map(() => "?").join(",")})`,
    params: ids,
  };
}

function validateMemberIds(memberIds) {
  if (memberIds === undefined) return [];
  if (!Array.isArray(memberIds) || memberIds.some((id) => !Number.isSafeInteger(Number(id)))) {
    throw new HttpError(400, "Project members must be an array of user IDs.");
  }
  const ids = [...new Set(memberIds.map((id) => parseId(id, "member ID")))];
  if (!ids.length) return ids;
  const users = database.prepare(
    `SELECT id, role FROM users WHERE id IN (${ids.map(() => "?").join(",")})`,
  ).all(...ids);
  if (users.length !== ids.length) throw new HttpError(400, "One or more selected users do not exist.");
  if (users.some((user) => !["team_lead", "employee"].includes(user.role))) {
    throw new HttpError(400, "Only team leads and employees can be added as project members.");
  }
  return users;
}

function insertProjectMember(projectId, userId, projectRole) {
  database.prepare(`
    INSERT INTO project_members (project_id, user_id, project_role)
    VALUES (?, ?, ?)
    ON CONFLICT(project_id, user_id) DO UPDATE SET project_role = excluded.project_role
  `).run(projectId, userId, projectRole);
}

function listProjects(user) {
  const filter = getProjectIdsFilter(user, "p.id");
  return database.prepare(`
    SELECT p.*, u.name AS owner_name,
      (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS task_count,
      (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'completed') AS completed_task_count,
      (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) AS member_count
    FROM projects p
    JOIN users u ON u.id = p.owner_id
    WHERE 1 = 1${filter.clause}
    ORDER BY p.updated_at DESC, p.id DESC
  `).all(...filter.params);
}

function projectDetails(projectId) {
  const project = getProject(projectId);
  const taskCounts = database.prepare(`
    SELECT COUNT(*) AS task_count,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_task_count
    FROM tasks WHERE project_id = ?
  `).get(projectId);
  const memberCount = database.prepare(
    "SELECT COUNT(*) AS count FROM project_members WHERE project_id = ?",
  ).get(projectId).count;
  const members = database.prepare(`
    SELECT pm.user_id, pm.project_role, u.name, u.email, u.role
    FROM project_members pm
    JOIN users u ON u.id = pm.user_id
    WHERE pm.project_id = ?
    ORDER BY CASE pm.project_role WHEN 'project_manager' THEN 0 WHEN 'team_lead' THEN 1 ELSE 2 END, u.name
  `).all(projectId);
  const tasks = database.prepare(`
    SELECT t.*, u.name AS assignee_name, u.email AS assignee_email
    FROM tasks t
    LEFT JOIN users u ON u.id = t.assignee_id
    WHERE t.project_id = ?
    ORDER BY CASE t.status WHEN 'blocked' THEN 0 WHEN 'review' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'todo' THEN 3 ELSE 4 END,
      CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
      t.due_date IS NULL, t.due_date, t.id DESC
  `).all(projectId);
  const comments = tasks.length
    ? database.prepare(`
      SELECT c.id, c.task_id, c.body, c.created_at, u.name AS author_name, u.email AS author_email
      FROM task_comments c
      JOIN users u ON u.id = c.user_id
      WHERE c.task_id IN (${tasks.map(() => "?").join(",")})
      ORDER BY c.created_at ASC, c.id ASC
    `).all(...tasks.map((task) => task.id))
    : [];
  const commentsByTask = new Map();
  for (const comment of comments) {
    const taskComments = commentsByTask.get(comment.task_id) || [];
    taskComments.push(comment);
    commentsByTask.set(comment.task_id, taskComments);
  }
  const milestones = database.prepare(
    "SELECT * FROM milestones WHERE project_id = ? ORDER BY due_date IS NULL, due_date, id",
  ).all(projectId);
  const activity = database.prepare(`
    SELECT a.*, u.name AS actor_name, u.email AS actor_email
    FROM activity_log a
    JOIN users u ON u.id = a.actor_id
    WHERE a.project_id = ?
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT 30
  `).all(projectId).map((entry) => ({
    ...entry,
    details: JSON.parse(entry.details),
  }));
  return {
    ...project,
    task_count: taskCounts.task_count,
    completed_task_count: taskCounts.completed_task_count || 0,
    member_count: memberCount,
    members,
    tasks: tasks.map((task) => ({ ...task, comments: commentsByTask.get(task.id) || [] })),
    milestones,
    activity,
  };
}

function dashboardData(user) {
  const projectFilter = getProjectIdsFilter(user, "p.id");
  const taskFilter = getProjectIdsFilter(user, "t.project_id");
  const employeeClause = user.role === "employee" ? " AND t.assignee_id = ?" : "";
  const taskParams = [...taskFilter.params];
  if (user.role === "employee") taskParams.push(user.id);
  const projectCounts = database.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN p.status = 'active' THEN 1 ELSE 0 END) AS active
    FROM projects p
    WHERE 1 = 1${projectFilter.clause}
  `).get(...projectFilter.params);
  const taskCounts = database.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN t.status != 'completed' THEN 1 ELSE 0 END) AS open,
      SUM(CASE WHEN t.status = 'review' THEN 1 ELSE 0 END) AS review,
      SUM(CASE WHEN t.status = 'blocked' THEN 1 ELSE 0 END) AS blocked,
      SUM(CASE WHEN t.status != 'completed' AND t.due_date < date('now') THEN 1 ELSE 0 END) AS overdue
    FROM tasks t
    WHERE 1 = 1${taskFilter.clause}${employeeClause}
  `).get(...taskParams);
  const taskFilterWithEmployee = getProjectIdsFilter(user, "t.project_id");
  const upcomingParams = [...taskFilterWithEmployee.params];
  let assigneeClause = "";
  if (user.role === "employee") {
    assigneeClause = " AND t.assignee_id = ?";
    upcomingParams.push(user.id);
  }
  const upcoming = database.prepare(`
    SELECT t.id, t.title, t.status, t.priority, t.due_date, t.project_id,
      p.name AS project_name, u.name AS assignee_name
    FROM tasks t
    JOIN projects p ON p.id = t.project_id
    LEFT JOIN users u ON u.id = t.assignee_id
    WHERE t.status != 'completed' AND t.due_date IS NOT NULL${taskFilterWithEmployee.clause}${assigneeClause}
    ORDER BY t.due_date ASC
    LIMIT 8
  `).all(...upcomingParams);
  return {
    projects: {
      total: projectCounts.total || 0,
      active: projectCounts.active || 0,
    },
    tasks: {
      total: taskCounts.total || 0,
      open: taskCounts.open || 0,
      review: taskCounts.review || 0,
      blocked: taskCounts.blocked || 0,
      overdue: taskCounts.overdue || 0,
    },
    upcoming,
  };
}

function reportsData(user) {
  const projectFilter = getProjectIdsFilter(user, "p.id");
  const taskFilter = getProjectIdsFilter(user, "t.project_id");
  let employeeClause = "";
  const taskParams = [...taskFilter.params];
  if (user.role === "employee") {
    employeeClause = " AND t.assignee_id = ?";
    taskParams.push(user.id);
  }
  const taskStatusesReport = database.prepare(`
    SELECT t.status, COUNT(*) AS count
    FROM tasks t
    WHERE 1 = 1${taskFilter.clause}${employeeClause}
    GROUP BY t.status
  `).all(...taskParams);
  const projectStatusesReport = database.prepare(`
    SELECT p.status, COUNT(*) AS count
    FROM projects p
    WHERE 1 = 1${projectFilter.clause}
    GROUP BY p.status
  `).all(...projectFilter.params);
  const completion = database.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END) AS completed
    FROM tasks t
    WHERE 1 = 1${taskFilter.clause}${employeeClause}
  `).get(...taskParams);
  return {
    taskStatuses: taskStatusesReport,
    projectStatuses: projectStatusesReport,
    completionRate: completion.total
      ? Math.round((completion.completed || 0) / completion.total * 100)
      : 0,
  };
}

function validateTaskAssignee(projectId, assigneeId) {
  if (assigneeId === null || assigneeId === undefined || assigneeId === "") return null;
  const id = parseId(assigneeId, "assignee ID");
  const member = database.prepare(
    "SELECT user_id FROM project_members WHERE project_id = ? AND user_id = ?",
  ).get(projectId, id);
  const project = getProject(projectId);
  if (!member && project.owner_id !== id) {
    throw new HttpError(400, "The assignee must be a member of this project.");
  }
  return id;
}

function validateStatus(value, allowed, field) {
  if (typeof value !== "string" || !allowed.has(value)) {
    throw new HttpError(400, `${field} is not valid.`);
  }
  return value;
}

async function handleRequest(request, response) {
  const origin = request.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  }
  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const path = url.pathname;
  const method = request.method;

  if (method === "GET" && path === "/health") {
    sendJson(response, 200, { status: "ok" });
    return;
  }

  if (method === "POST" && path === "/login") {
    const body = await readJson(request);
    if (typeof body.email !== "string" || typeof body.password !== "string") {
      throw new HttpError(400, "Email and password are required.");
    }
    const user = database.prepare(
      "SELECT id, email, name, password_hash, salt, role, otp_login_enabled FROM users WHERE email = ?",
    ).get(body.email.trim().toLowerCase());
    if (!user) throw new HttpError(401, "Invalid email or password.");
    if (user.otp_login_enabled) {
      throw new HttpError(403, "This account uses email-code sign-in. Request a one-time code to continue.");
    }
    const candidate = scryptSync(body.password, user.salt, 64);
    const storedHash = Buffer.from(user.password_hash, "hex");
    if (candidate.length !== storedHash.length || !timingSafeEqual(candidate, storedHash)) {
      throw new HttpError(401, "Invalid email or password.");
    }
    sendJson(response, 200, {
      token: createToken(user),
      role: user.role,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
    return;
  }

  if (method === "POST" && path === "/login/code") {
    const body = await readJson(request);
    requireObject(body);
    const email = requiredText(body.email, "Email", 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email address.");
    const emailSettings = getEmailSettings();
    const user = database.prepare(
      "SELECT id FROM users WHERE email = ? AND otp_login_enabled = 1",
    ).get(email);
    if (user) await issueEmailCode(emailSettings, email, "login");
    sendJson(response, 202, {
      message: "If email-code sign-in is enabled for this address, a one-time code has been sent.",
    });
    return;
  }

  if (method === "POST" && path === "/login/verify-code") {
    const body = await readJson(request);
    requireObject(body);
    const email = requiredText(body.email, "Email", 254).toLowerCase();
    const code = requiredText(body.code, "One-time code", 6);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email address.");
    if (!/^\d{6}$/.test(code)) throw new HttpError(400, "Enter the six-digit code from your email.");
    const user = database.prepare(`
      SELECT id FROM users WHERE email = ? AND otp_login_enabled = 1
    `).get(email);
    if (!user) throw new HttpError(401, "The code is invalid or expired. Request a new one and try again.");
    consumeEmailCode(email, "login", code);
    const authenticatedUser = getUser(user.id);
    sendJson(response, 200, {
      token: createToken(authenticatedUser),
      role: authenticatedUser.role,
      user: authenticatedUser,
    });
    return;
  }

  if (method === "GET" && path.startsWith("/invitations/")) {
    const token = path.slice("/invitations/".length);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new HttpError(410, "This invitation is invalid, expired, or already used.");
    }
    const invitation = database.prepare(`
      SELECT email, name, role, expires_at
      FROM invitations
      WHERE token_hash = ? AND accepted_at IS NULL AND revoked_at IS NULL
        AND expires_at > CURRENT_TIMESTAMP
    `).get(hashInvitationToken(token));
    if (!invitation) throw new HttpError(410, "This invitation is invalid, expired, or already used.");
    response.setHeader("Cache-Control", "no-store");
    sendJson(response, 200, { invitation });
    return;
  }

  if (method === "POST" && path === "/invitations/code") {
    const body = await readJson(request);
    requireObject(body);
    const token = requiredText(body.token, "Invitation token", 128);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new HttpError(410, "This invitation is invalid, expired, or already used.");
    }
    const invitation = database.prepare(`
      SELECT id, email
      FROM invitations
      WHERE token_hash = ? AND accepted_at IS NULL AND revoked_at IS NULL
        AND expires_at > CURRENT_TIMESTAMP
    `).get(hashInvitationToken(token));
    if (!invitation) throw new HttpError(410, "This invitation is invalid, expired, or already used.");
    const emailSettings = getEmailSettings();
    await issueEmailCode(emailSettings, invitation.email, "invitation", invitation.id);
    sendJson(response, 202, { message: "A one-time code was sent to the invited email address." });
    return;
  }

  if (method === "POST" && path === "/invitations/accept") {
    const body = await readJson(request);
    requireObject(body);
    const token = requiredText(body.token, "Invitation token", 128);
    const code = requiredText(body.code, "One-time code", 6);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new HttpError(410, "This invitation is invalid, expired, or already used.");
    }
    if (!/^\d{6}$/.test(code)) throw new HttpError(400, "Enter the six-digit code from your email.");
    const pendingInvitation = database.prepare(`
      SELECT id, email
      FROM invitations
      WHERE token_hash = ? AND accepted_at IS NULL AND revoked_at IS NULL
        AND expires_at > CURRENT_TIMESTAMP
    `).get(hashInvitationToken(token));
    if (!pendingInvitation) throw new HttpError(410, "This invitation is invalid, expired, or already used.");
    consumeEmailCode(pendingInvitation.email, "invitation", code, pendingInvitation.id);

    database.exec("BEGIN IMMEDIATE");
    let acceptedUser;
    try {
      const invitation = database.prepare(`
        SELECT id, email, name, role
        FROM invitations
        WHERE token_hash = ? AND accepted_at IS NULL AND revoked_at IS NULL
          AND expires_at > CURRENT_TIMESTAMP
      `).get(hashInvitationToken(token));
      if (!invitation) throw new HttpError(410, "This invitation is invalid, expired, or already used.");
      const salt = randomBytes(16).toString("hex");
      const inaccessiblePassword = randomBytes(32).toString("base64url");
      const passwordHash = scryptSync(inaccessiblePassword, salt, 64).toString("hex");
      const result = database.prepare(`
        INSERT INTO users (email, password_hash, salt, role, name, otp_login_enabled)
        VALUES (?, ?, ?, ?, ?, 1)
      `).run(invitation.email, passwordHash, salt, invitation.role, invitation.name);
      const accepted = database.prepare(`
        UPDATE invitations SET accepted_at = CURRENT_TIMESTAMP
        WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL
          AND expires_at > CURRENT_TIMESTAMP
      `).run(invitation.id);
      if (accepted.changes !== 1) {
        throw new HttpError(410, "This invitation is invalid, expired, or already used.");
      }
      acceptedUser = getUser(Number(result.lastInsertRowid));
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      if (error.errcode === 2067) {
        throw new HttpError(409, "An account with that email already exists.");
      }
      throw error;
    }
    sendJson(response, 201, {
      token: createToken(acceptedUser),
      role: acceptedUser.role,
      user: acceptedUser,
    });
    return;
  }

  const user = authenticate(request);

  if (method === "GET" && path === "/me") {
    sendJson(response, 200, { user });
    return;
  }

  if (method === "POST" && path === "/me/password") {
    const body = await readJson(request);
    requireObject(body);
    const newPassword = body.newPassword;
    if (typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 200 || !newPassword.trim()) {
      throw new HttpError(400, "Password must be between 8 and 200 characters.");
    }
    if (!user.otp_login_enabled) {
      if (typeof body.currentPassword !== "string") {
        throw new HttpError(400, "Enter your current password.");
      }
      const current = database.prepare(
        "SELECT password_hash, salt FROM users WHERE id = ?",
      ).get(user.id);
      const candidate = scryptSync(body.currentPassword, current.salt, 64);
      const storedHash = Buffer.from(current.password_hash, "hex");
      if (candidate.length !== storedHash.length || !timingSafeEqual(candidate, storedHash)) {
        throw new HttpError(401, "Your current password is incorrect.");
      }
    }
    const salt = randomBytes(16).toString("hex");
    const passwordHash = scryptSync(newPassword, salt, 64).toString("hex");
    database.prepare("UPDATE users SET password_hash = ?, salt = ? WHERE id = ?")
      .run(passwordHash, salt, user.id);
    sendJson(response, 200, { passwordUpdated: true });
    return;
  }

  if (method === "GET" && path === "/dashboard") {
    sendJson(response, 200, dashboardData(user));
    return;
  }

  if (method === "GET" && path === "/reports") {
    sendJson(response, 200, reportsData(user));
    return;
  }

  if (path === "/users" && method === "GET") {
    requireRole(user, ["super_admin", "project_manager", "team_lead"]);
    const filter = user.role === "super_admin" ? "" : "WHERE role IN ('team_lead', 'employee')";
    sendJson(response, 200, {
      users: database.prepare(
        `SELECT id, email, name, role, created_at FROM users ${filter} ORDER BY name, email`,
      ).all(),
    });
    return;
  }

  if (path === "/invitations" && method === "GET") {
    requireRole(user, ["super_admin"]);
    const invitations = database.prepare(`
      SELECT i.id, i.email, i.name, i.role, i.created_at, i.expires_at, i.accepted_at, i.revoked_at,
        CASE
          WHEN i.accepted_at IS NOT NULL THEN 'accepted'
          WHEN i.revoked_at IS NOT NULL THEN 'revoked'
          WHEN i.expires_at <= CURRENT_TIMESTAMP THEN 'expired'
          ELSE 'pending'
        END AS status
      FROM invitations i
      WHERE i.id = (
        SELECT MAX(latest.id) FROM invitations latest WHERE latest.email = i.email
      )
      ORDER BY i.created_at DESC, i.id DESC
    `).all();
    sendJson(response, 200, { invitations });
    return;
  }

  if (path === "/invitations" && method === "POST") {
    requireRole(user, ["super_admin"]);
    const body = await readJson(request);
    requireObject(body);
    const name = requiredText(body.name, "Name", 120);
    const email = requiredText(body.email, "Email", 254).toLowerCase();
    const role = validateStatus(body.role, roles, "Role");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, "Enter a valid email address.");
    }
    const emailSettings = getEmailSettings();
    const token = randomBytes(32).toString("base64url");
    const invitationUrl = new URL(`/invite/${encodeURIComponent(token)}`, emailSettings.appBaseUrl).toString();
    let invitation;
    database.exec("BEGIN IMMEDIATE");
    try {
      if (database.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
        throw new HttpError(409, "An account with that email already exists.");
      }
      database.prepare(`
        UPDATE invitations SET revoked_at = CURRENT_TIMESTAMP
        WHERE email = ? AND accepted_at IS NULL AND revoked_at IS NULL
      `).run(email);
      const result = database.prepare(`
        INSERT INTO invitations (email, name, role, token_hash, expires_at, created_by)
        VALUES (?, ?, ?, ?, datetime('now', '+72 hours'), ?)
      `).run(email, name, role, hashInvitationToken(token), user.id);
      invitation = database.prepare(`
        SELECT id, email, name, role, created_at, expires_at
        FROM invitations WHERE id = ?
      `).get(Number(result.lastInsertRowid));
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      if (error.errcode === 2067) {
        throw new HttpError(409, "An account with that email already exists.");
      }
      throw error;
    }
    try {
      await sendInvitationEmail(emailSettings, invitation, invitationUrl);
    } catch (error) {
      database.prepare(`
        UPDATE invitations SET revoked_at = CURRENT_TIMESTAMP
        WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL
      `).run(invitation.id);
      throw error;
    }
    sendJson(response, 201, {
      invitation: { ...invitation, url: invitationUrl },
      emailSent: true,
    });
    return;
  }

  if (path === "/users" && method === "POST") {
    requireRole(user, ["super_admin"]);
    throw new HttpError(410, "Use an invitation to create accounts.");
  }

  const userMatch = path.match(/^\/users\/(\d+)$/);
  if (userMatch && method === "PATCH") {
    requireRole(user, ["super_admin"]);
    const userId = parseId(userMatch[1], "user ID");
    const target = getUser(userId);
    const body = await readJson(request);
    requireObject(body);
    const fields = [];
    const values = [];
    if (body.name !== undefined) {
      fields.push("name = ?");
      values.push(requiredText(body.name, "Name", 120));
    }
    if (body.email !== undefined) {
      const email = requiredText(body.email, "Email", 254).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email address.");
      fields.push("email = ?");
      values.push(email);
    }
    if (body.role !== undefined) {
      const role = validateStatus(body.role, roles, "Role");
      if (target.role === "super_admin" && role !== "super_admin") {
        const admins = database.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'super_admin'").get().count;
        if (admins < 2) throw new HttpError(400, "The organization must have at least one super admin.");
      }
      if (role !== "project_manager") {
        const owned = database.prepare("SELECT COUNT(*) AS count FROM projects WHERE owner_id = ?").get(userId).count;
        if (owned > 0) throw new HttpError(400, "Transfer this user's projects before changing their role.");
      }
      fields.push("role = ?");
      values.push(role);
    }
    if (!fields.length) throw new HttpError(400, "At least one account field is required.");
    values.push(userId);
    try {
      database.prepare(`UPDATE users SET ${fields.join(", ")} WHERE id = ?`).run(...values);
    } catch (error) {
      if (error.errcode === 2067) {
        throw new HttpError(409, "An account with that email already exists.");
      }
      throw error;
    }
    sendJson(response, 200, { user: getUser(userId) });
    return;
  }

  if (path === "/projects" && method === "GET") {
    sendJson(response, 200, { projects: listProjects(user) });
    return;
  }

  if (path === "/projects" && method === "POST") {
    requireRole(user, ["super_admin", "project_manager"]);
    const body = await readJson(request);
    requireObject(body);
    const name = requiredText(body.name, "Project name", 160);
    const description = optionalText(body.description, "Description") ?? "";
    const objective = optionalText(body.objective, "Objective") ?? "";
    const startDate = optionalDate(body.startDate, "Start date") ?? null;
    const dueDate = optionalDate(body.dueDate, "Due date") ?? null;
    const status = body.status === undefined ? "planning" : validateStatus(body.status, projectStatuses, "Project status");
    let ownerId = user.id;
    if (body.ownerId !== undefined) {
      if (user.role !== "super_admin") throw new HttpError(403, "Only a super admin can assign project ownership.");
      ownerId = parseId(body.ownerId, "owner ID");
      const owner = getUser(ownerId);
      if (!["super_admin", "project_manager"].includes(owner.role)) {
        throw new HttpError(400, "Project ownership can only be assigned to a project manager or super admin.");
      }
    }
    const members = validateMemberIds(body.memberIds);
    database.exec("BEGIN IMMEDIATE");
    try {
      const result = database.prepare(`
        INSERT INTO projects (name, description, objective, status, owner_id, created_by, start_date, due_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(name, description, objective, status, ownerId, user.id, startDate, dueDate);
      const projectId = Number(result.lastInsertRowid);
      insertProjectMember(projectId, ownerId, "project_manager");
      for (const member of members) insertProjectMember(projectId, member.id, member.role);
      insertActivity(projectId, "project", projectId, user.id, "created", { name });
      database.exec("COMMIT");
      sendJson(response, 201, { project: projectDetails(projectId) });
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
    return;
  }

  const projectMembersMatch = path.match(/^\/projects\/(\d+)\/members$/);
  if (projectMembersMatch && method === "PUT") {
    const project = getProject(parseId(projectMembersMatch[1], "project ID"));
    ensureProjectAccess(project, user);
    if (!canManageProject(project, user)) throw new HttpError(403, "Only project managers can manage project membership.");
    const body = await readJson(request);
    requireObject(body);
    const members = validateMemberIds(body.memberIds);
    database.exec("BEGIN IMMEDIATE");
    try {
      database.prepare(
        "DELETE FROM project_members WHERE project_id = ? AND user_id != ?",
      ).run(project.id, project.owner_id);
      insertProjectMember(project.id, project.owner_id, "project_manager");
      for (const member of members) insertProjectMember(project.id, member.id, member.role);
      insertActivity(project.id, "project", project.id, user.id, "membership_updated", {
        memberIds: members.map((member) => member.id),
      });
      database.exec("COMMIT");
      sendJson(response, 200, { members: projectDetails(project.id).members });
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
    return;
  }

  const milestoneCollectionMatch = path.match(/^\/projects\/(\d+)\/milestones$/);
  if (milestoneCollectionMatch && method === "POST") {
    const project = getProject(parseId(milestoneCollectionMatch[1], "project ID"));
    ensureProjectAccess(project, user);
    if (!canManageProject(project, user)) throw new HttpError(403, "Only project managers can create milestones.");
    const body = await readJson(request);
    requireObject(body);
    const title = requiredText(body.title, "Milestone title", 160);
    const description = optionalText(body.description, "Description") ?? "";
    const dueDate = optionalDate(body.dueDate, "Due date") ?? null;
    const result = database.prepare(`
      INSERT INTO milestones (project_id, title, description, due_date, created_by)
      VALUES (?, ?, ?, ?, ?)
    `).run(project.id, title, description, dueDate, user.id);
    const id = Number(result.lastInsertRowid);
    insertActivity(project.id, "milestone", id, user.id, "created", { title, dueDate });
    sendJson(response, 201, {
      milestone: database.prepare("SELECT * FROM milestones WHERE id = ?").get(id),
    });
    return;
  }

  const milestoneMatch = path.match(/^\/milestones\/(\d+)$/);
  if (milestoneMatch && method === "PATCH") {
    const milestoneId = parseId(milestoneMatch[1], "milestone ID");
    const milestone = database.prepare("SELECT * FROM milestones WHERE id = ?").get(milestoneId);
    if (!milestone) throw new HttpError(404, "Milestone not found.");
    const project = getProject(milestone.project_id);
    ensureProjectAccess(project, user);
    if (!canManageProject(project, user)) throw new HttpError(403, "Only project managers can update milestones.");
    const body = await readJson(request);
    requireObject(body);
    const fields = [];
    const values = [];
    if (body.title !== undefined) {
      fields.push("title = ?");
      values.push(requiredText(body.title, "Milestone title", 160));
    }
    if (body.description !== undefined) {
      fields.push("description = ?");
      values.push(optionalText(body.description, "Description") ?? "");
    }
    if (body.dueDate !== undefined) {
      fields.push("due_date = ?");
      values.push(optionalDate(body.dueDate, "Due date"));
    }
    if (body.status !== undefined) {
      fields.push("status = ?");
      values.push(validateStatus(body.status, milestoneStatuses, "Milestone status"));
    }
    if (!fields.length) throw new HttpError(400, "At least one milestone field is required.");
    fields.push("updated_at = CURRENT_TIMESTAMP");
    values.push(milestoneId);
    database.prepare(`UPDATE milestones SET ${fields.join(", ")} WHERE id = ?`).run(...values);
    insertActivity(project.id, "milestone", milestoneId, user.id, "updated", {});
    sendJson(response, 200, {
      milestone: database.prepare("SELECT * FROM milestones WHERE id = ?").get(milestoneId),
    });
    return;
  }

  const projectMatch = path.match(/^\/projects\/(\d+)$/);
  if (projectMatch) {
    const projectId = parseId(projectMatch[1], "project ID");
    const project = getProject(projectId);
    ensureProjectAccess(project, user);

    if (method === "GET") {
      sendJson(response, 200, { project: projectDetails(projectId) });
      return;
    }

    if (method === "PATCH") {
      if (!canManageProject(project, user)) throw new HttpError(403, "Only project managers can update this project.");
      const body = await readJson(request);
      requireObject(body);
      const fields = [];
      const values = [];
      if (body.name !== undefined) {
        fields.push("name = ?");
        values.push(requiredText(body.name, "Project name", 160));
      }
      if (body.description !== undefined) {
        fields.push("description = ?");
        values.push(optionalText(body.description, "Description") ?? "");
      }
      if (body.objective !== undefined) {
        fields.push("objective = ?");
        values.push(optionalText(body.objective, "Objective") ?? "");
      }
      if (body.status !== undefined) {
        fields.push("status = ?");
        values.push(validateStatus(body.status, projectStatuses, "Project status"));
      }
      if (body.startDate !== undefined) {
        fields.push("start_date = ?");
        values.push(optionalDate(body.startDate, "Start date"));
      }
      if (body.dueDate !== undefined) {
        fields.push("due_date = ?");
        values.push(optionalDate(body.dueDate, "Due date"));
      }
      if (body.ownerId !== undefined) {
        if (user.role !== "super_admin") throw new HttpError(403, "Only a super admin can change project ownership.");
        const owner = getUser(parseId(body.ownerId, "owner ID"));
        if (!["super_admin", "project_manager"].includes(owner.role)) {
          throw new HttpError(400, "Project ownership can only be assigned to a project manager or super admin.");
        }
        fields.push("owner_id = ?");
        values.push(owner.id);
      }
      if (!fields.length) throw new HttpError(400, "At least one project field is required.");
      fields.push("updated_at = CURRENT_TIMESTAMP");
      values.push(projectId);
      database.exec("BEGIN IMMEDIATE");
      try {
        database.prepare(`UPDATE projects SET ${fields.join(", ")} WHERE id = ?`).run(...values);
        if (body.ownerId !== undefined && Number(body.ownerId) !== project.owner_id) {
          database.prepare("DELETE FROM project_members WHERE project_id = ? AND user_id = ?")
            .run(projectId, project.owner_id);
          insertProjectMember(projectId, Number(body.ownerId), "project_manager");
        }
        insertActivity(projectId, "project", projectId, user.id, "updated", {
          fields: Object.keys(body).filter((field) => [
            "name", "description", "objective", "status", "startDate", "dueDate", "ownerId",
          ].includes(field)),
        });
        database.exec("COMMIT");
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
      sendJson(response, 200, { project: projectDetails(projectId) });
      return;
    }

    if (method === "DELETE") {
      requireRole(user, ["super_admin"]);
      database.prepare("DELETE FROM projects WHERE id = ?").run(projectId);
      sendJson(response, 200, { deleted: true });
      return;
    }
    throw new HttpError(405, "Method not allowed for this project.");
  }

  if (path === "/tasks" && method === "GET") {
    const filter = getProjectIdsFilter(user, "t.project_id");
    const employeeClause = user.role === "employee" ? " AND t.assignee_id = ?" : "";
    const params = [...filter.params];
    if (user.role === "employee") params.push(user.id);
    const tasks = database.prepare(`
      SELECT t.*, p.name AS project_name, u.name AS assignee_name
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      LEFT JOIN users u ON u.id = t.assignee_id
      WHERE 1 = 1${filter.clause}${employeeClause}
      ORDER BY t.due_date IS NULL, t.due_date, t.id DESC
    `).all(...params);
    sendJson(response, 200, { tasks });
    return;
  }

  const taskCollectionMatch = path.match(/^\/projects\/(\d+)\/tasks$/);
  if (taskCollectionMatch && method === "POST") {
    const project = getProject(parseId(taskCollectionMatch[1], "project ID"));
    ensureProjectAccess(project, user);
    if (!canManageTasks(project, user)) throw new HttpError(403, "You cannot create tasks in this project.");
    const body = await readJson(request);
    requireObject(body);
    const title = requiredText(body.title, "Task title", 180);
    const description = optionalText(body.description, "Description") ?? "";
    const assigneeId = validateTaskAssignee(project.id, body.assigneeId);
    const dueDate = optionalDate(body.dueDate, "Due date") ?? null;
    const priority = body.priority === undefined ? "medium" : validateStatus(body.priority, taskPriorities, "Priority");
    const result = database.prepare(`
      INSERT INTO tasks (project_id, title, description, assignee_id, due_date, priority, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(project.id, title, description, assigneeId, dueDate, priority, user.id);
    const taskId = Number(result.lastInsertRowid);
    insertActivity(project.id, "task", taskId, user.id, "created", { title });
    sendJson(response, 201, {
      task: database.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId),
    });
    return;
  }

  const taskCommentsMatch = path.match(/^\/tasks\/(\d+)\/comments$/);
  if (taskCommentsMatch && method === "POST") {
    const taskId = parseId(taskCommentsMatch[1], "task ID");
    const task = database.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId);
    if (!task) throw new HttpError(404, "Task not found.");
    const project = getProject(task.project_id);
    ensureProjectAccess(project, user);
    if (user.role === "employee" && task.assignee_id !== user.id) {
      throw new HttpError(403, "Employees can comment only on their assigned tasks.");
    }
    const body = await readJson(request);
    requireObject(body);
    const comment = requiredText(body.body, "Comment", 2000);
    const result = database.prepare(
      "INSERT INTO task_comments (task_id, user_id, body) VALUES (?, ?, ?)",
    ).run(taskId, user.id, comment);
    insertActivity(project.id, "task", taskId, user.id, "commented", {});
    sendJson(response, 201, {
      comment: database.prepare(`
        SELECT c.id, c.task_id, c.body, c.created_at, u.name AS author_name, u.email AS author_email
        FROM task_comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?
      `).get(Number(result.lastInsertRowid)),
    });
    return;
  }

  const taskMatch = path.match(/^\/tasks\/(\d+)$/);
  if (taskMatch) {
    const taskId = parseId(taskMatch[1], "task ID");
    const task = database.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId);
    if (!task) throw new HttpError(404, "Task not found.");
    const project = getProject(task.project_id);
    ensureProjectAccess(project, user);

    if (method === "PATCH") {
      const employeeAssignee = user.role === "employee" && task.assignee_id === user.id;
      const taskManager = canManageTasks(project, user);
      if (!employeeAssignee && !taskManager) {
        throw new HttpError(403, "You cannot update this task.");
      }
      const body = await readJson(request);
      requireObject(body);
      if (user.role === "team_lead" && task.status === "completed") {
        throw new HttpError(403, "Team Leads cannot change an approved task.");
      }
      const fields = [];
      const values = [];
      if (body.status !== undefined) {
        const status = validateStatus(body.status, taskStatuses, "Task status");
        if (employeeAssignee && status === "completed") {
          throw new HttpError(403, "Submit the task for review before it can be approved as completed.");
        }
        if (employeeAssignee && status === "review"
          && (typeof body.deliverable !== "string" || !body.deliverable.trim())) {
          throw new HttpError(400, "Add work notes or a deliverable before submitting for review.");
        }
        if (user.role === "team_lead" && status === "completed") {
          throw new HttpError(403, "Only a project manager can approve tasks as completed.");
        }
        const approvalDeliverable = typeof body.deliverable === "string"
          ? body.deliverable.trim()
          : (task.deliverable || "").trim();
        if (user.role === "project_manager" && status === "completed"
          && (task.status !== "review" || !approvalDeliverable)) {
          throw new HttpError(400, "Only tasks in review with a submitted deliverable can be approved.");
        }
        fields.push("status = ?");
        values.push(status);
        fields.push("completed_at = ?");
        values.push(status === "completed" ? new Date().toISOString() : null);
      }
      if (body.deliverable !== undefined) {
        if (!employeeAssignee && !taskManager) throw new HttpError(403, "You cannot update this deliverable.");
        fields.push("deliverable = ?");
        values.push(optionalText(body.deliverable, "Deliverable", 4000) ?? "");
      }
      if (body.blocker !== undefined) {
        if (!employeeAssignee && !taskManager) throw new HttpError(403, "You cannot update this blocker.");
        fields.push("blocker = ?");
        values.push(optionalText(body.blocker, "Blocker", 1000) ?? "");
      }
      if (taskManager) {
        if (body.title !== undefined) {
          fields.push("title = ?");
          values.push(requiredText(body.title, "Task title", 180));
        }
        if (body.description !== undefined) {
          fields.push("description = ?");
          values.push(optionalText(body.description, "Description") ?? "");
        }
        if (body.assigneeId !== undefined) {
          fields.push("assignee_id = ?");
          values.push(validateTaskAssignee(project.id, body.assigneeId));
        }
        if (body.dueDate !== undefined) {
          fields.push("due_date = ?");
          values.push(optionalDate(body.dueDate, "Due date"));
        }
        if (body.priority !== undefined) {
          fields.push("priority = ?");
          values.push(validateStatus(body.priority, taskPriorities, "Priority"));
        }
      }
      if (!fields.length) throw new HttpError(400, "No task updates were provided.");
      fields.push("updated_at = CURRENT_TIMESTAMP");
      values.push(taskId);
      database.prepare(`UPDATE tasks SET ${fields.join(", ")} WHERE id = ?`).run(...values);
      insertActivity(project.id, "task", taskId, user.id, "updated", {
        status: body.status,
        assigneeId: body.assigneeId,
        dueDate: body.dueDate,
        blockerChanged: body.blocker !== undefined,
        deliverableSubmitted: body.deliverable !== undefined,
      });
      sendJson(response, 200, { task: database.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId) });
      return;
    }

    if (method === "DELETE") {
      if (!canManageProject(project, user)) throw new HttpError(403, "Only project managers can delete tasks.");
      database.prepare("DELETE FROM tasks WHERE id = ?").run(taskId);
      insertActivity(project.id, "task", taskId, user.id, "deleted", { title: task.title });
      sendJson(response, 200, { deleted: true });
      return;
    }
    throw new HttpError(405, "Method not allowed for this task.");
  }

  sendJson(response, 404, { message: "Route not found." });
}

const server = createServer(async (request, response) => {
  try {
    await handleRequest(request, response);
  } catch (error) {
    if (response.headersSent) {
      response.destroy(error);
      return;
    }
    const status = error instanceof HttpError ? error.status : 500;
    if (status >= 500) console.error(error);
    sendJson(response, status, {
      message: error instanceof HttpError ? error.message : "The server could not complete the request.",
    });
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Backend listening at http://127.0.0.1:${port}`);
});
