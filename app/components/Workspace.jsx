"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import API from "../lib/api";

const roleLabels = {
  super_admin: "Super Admin",
  project_manager: "Project Manager",
  team_lead: "Team Lead",
  employee: "Employee",
};

const projectStatusLabels = {
  planning: "Planning",
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
};

const taskStatusLabels = {
  todo: "To do",
  in_progress: "In progress",
  blocked: "Blocked",
  review: "In review",
  completed: "Completed",
};

const tabLabels = {
  dashboard: "Overview",
  projects: "Projects",
  tasks: "My tasks",
  reports: "Reports",
  people: "People",
  security: "Account security",
};

function formatDate(value) {
  if (!value) return "No due date";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function shortDate(value) {
  if (!value) return "No date";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
}

function initials(name, email) {
  const words = (name || email || "U").trim().split(/\s+/);
  return words.length > 1
    ? `${words[0][0]}${words[1][0]}`.toUpperCase()
    : words[0].slice(0, 2).toUpperCase();
}

function projectProgress(project) {
  if (!project.task_count) return 0;
  return Math.round((project.completed_task_count / project.task_count) * 100);
}

function statusClass(status) {
  const value = typeof status === "string" ? status : "unknown";
  return `status-pill status-pill--${value.replaceAll("_", "-")}`;
}

function AppIcon({ name }) {
  const paths = {
    dashboard: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /></>,
    projects: <><path d="M3 7.5h7l2 2h9v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11Z" /><path d="M3 7V5a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v2" /></>,
    tasks: <><path d="m5 12 4 4L19 6" /><path d="M21 12v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10" /></>,
    reports: <><path d="M4 20V10m8 10V4m8 16v-7" /><path d="M2 20h20" /></>,
    people: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1H3Zm13-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1h-3" /></>,
    security: <><path d="M12 3 20 6v5c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10V6l8-3Z" /><path d="m9 12 2 2 4-4" /></>,
    logout: <><path d="M10 17l5-5-5-5m5 5H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {paths[name] || paths.dashboard}
    </svg>
  );
}

function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="workspace-page-heading">
      <div>
        <p className="workspace-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {description && <p className="workspace-subtitle">{description}</p>}
      </div>
      {action}
    </div>
  );
}

function ProjectForm({ users, user, busy, onCancel, onSubmit }) {
  const [form, setForm] = useState({
    name: "",
    objective: "",
    description: "",
    startDate: "",
    dueDate: "",
    ownerId: String(user.id),
    memberIds: [],
  });
  const selectableUsers = users.filter((candidate) =>
    ["team_lead", "employee"].includes(candidate.role),
  );

  function toggleMember(id) {
    setForm((current) => ({
      ...current,
      memberIds: current.memberIds.includes(id)
        ? current.memberIds.filter((memberId) => memberId !== id)
        : [...current.memberIds, id],
    }));
  }

  function submit(event) {
    event.preventDefault();
    const payload = {
      name: form.name,
      objective: form.objective,
      description: form.description,
      startDate: form.startDate || null,
      dueDate: form.dueDate || null,
      memberIds: form.memberIds,
    };
    if (user.role === "super_admin") payload.ownerId = Number(form.ownerId);
    onSubmit(payload);
  }

  return (
    <form className="workspace-form-panel" onSubmit={submit}>
      <div className="workspace-form-panel-heading">
        <div>
          <p className="workspace-eyebrow">PROJECT SETUP</p>
          <h2>Create a project</h2>
        </div>
        <button className="workspace-icon-button" type="button" onClick={onCancel} aria-label="Close project form">
          <AppIcon name="close" />
        </button>
      </div>
      <div className="workspace-form-grid">
        <label className="workspace-field workspace-field--full">
          Project name
          <input
            required
            maxLength={160}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="e.g. Customer onboarding refresh"
          />
        </label>
        <label className="workspace-field workspace-field--full">
          Objective
          <input
            maxLength={4000}
            value={form.objective}
            onChange={(event) => setForm({ ...form, objective: event.target.value })}
            placeholder="What outcome will this project deliver?"
          />
        </label>
        <label className="workspace-field workspace-field--full">
          Description
          <textarea
            rows={3}
            maxLength={4000}
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="Add context for the team"
          />
        </label>
        <label className="workspace-field">
          Start date
          <input
            type="date"
            value={form.startDate}
            onChange={(event) => setForm({ ...form, startDate: event.target.value })}
          />
        </label>
        <label className="workspace-field">
          Target deadline
          <input
            type="date"
            value={form.dueDate}
            onChange={(event) => setForm({ ...form, dueDate: event.target.value })}
          />
        </label>
        {user.role === "super_admin" && (
          <label className="workspace-field workspace-field--full">
            Project owner
            <select value={form.ownerId} onChange={(event) => setForm({ ...form, ownerId: event.target.value })}>
              {users.filter((candidate) => ["super_admin", "project_manager"].includes(candidate.role)).map((candidate) => (
                <option key={candidate.id} value={candidate.id}>{candidate.name} · {roleLabels[candidate.role]}</option>
              ))}
            </select>
          </label>
        )}
        {selectableUsers.length > 0 && (
          <fieldset className="workspace-field workspace-field--full workspace-member-picker">
            <legend>Invite the project team</legend>
            <div className="workspace-member-options">
              {selectableUsers.map((candidate) => (
                <label key={candidate.id} className="workspace-check-option">
                  <input
                    type="checkbox"
                    checked={form.memberIds.includes(candidate.id)}
                    onChange={() => toggleMember(candidate.id)}
                  />
                  <span>{candidate.name}<small>{roleLabels[candidate.role]}</small></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </div>
      <div className="workspace-form-actions">
        <button className="workspace-button workspace-button--quiet" type="button" onClick={onCancel}>Cancel</button>
        <button className="workspace-button workspace-button--primary" disabled={busy} type="submit">
          {busy ? "Creating..." : "Create project"}
        </button>
      </div>
    </form>
  );
}

function TaskForm({ members, busy, onCancel, onSubmit }) {
  const [form, setForm] = useState({
    title: "",
    description: "",
    assigneeId: "",
    priority: "medium",
    dueDate: "",
  });

  function submit(event) {
    event.preventDefault();
    onSubmit({
      ...form,
      assigneeId: form.assigneeId ? Number(form.assigneeId) : null,
      dueDate: form.dueDate || null,
    });
  }

  return (
    <form className="workspace-form-panel workspace-form-panel--compact" onSubmit={submit}>
      <div className="workspace-form-panel-heading">
        <div>
          <p className="workspace-eyebrow">TASK DETAILS</p>
          <h2>Add a task</h2>
        </div>
        <button className="workspace-icon-button" type="button" onClick={onCancel} aria-label="Close task form">
          <AppIcon name="close" />
        </button>
      </div>
      <div className="workspace-form-grid">
        <label className="workspace-field workspace-field--full">
          Task title
          <input required maxLength={180} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="What needs to be done?" />
        </label>
        <label className="workspace-field workspace-field--full">
          Description
          <textarea rows={2} maxLength={4000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Add helpful details" />
        </label>
        <label className="workspace-field">
          Assignee
          <select value={form.assigneeId} onChange={(event) => setForm({ ...form, assigneeId: event.target.value })}>
            <option value="">Unassigned</option>
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>{member.name}</option>
            ))}
          </select>
        </label>
        <label className="workspace-field">
          Priority
          <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
        <label className="workspace-field">
          Due date
          <input type="date" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} />
        </label>
      </div>
      <div className="workspace-form-actions">
        <button className="workspace-button workspace-button--quiet" type="button" onClick={onCancel}>Cancel</button>
        <button className="workspace-button workspace-button--primary" disabled={busy} type="submit">
          {busy ? "Saving..." : "Add task"}
        </button>
      </div>
    </form>
  );
}

function MemberEditor({ project, users, busy, onSave }) {
  const currentMembers = project.members
    .filter((member) => member.user_id !== project.owner_id)
    .map((member) => member.user_id);
  const [selectedIds, setSelectedIds] = useState(currentMembers);
  const options = users.filter((candidate) => ["team_lead", "employee"].includes(candidate.role));

  function toggleMember(id) {
    setSelectedIds((current) => current.includes(id)
      ? current.filter((memberId) => memberId !== id)
      : [...current, id]);
  }

  return (
    <form className="workspace-member-editor" onSubmit={(event) => {
      event.preventDefault();
      onSave(selectedIds);
    }}>
      <div className="workspace-member-options">
        {options.map((candidate) => (
          <label key={candidate.id} className="workspace-check-option">
            <input type="checkbox" checked={selectedIds.includes(candidate.id)} onChange={() => toggleMember(candidate.id)} />
            <span>{candidate.name}<small>{roleLabels[candidate.role]}</small></span>
          </label>
        ))}
        {!options.length && <p className="workspace-empty-inline">No team members are available yet.</p>}
      </div>
      <button className="workspace-button workspace-button--small workspace-button--primary" disabled={busy} type="submit">
        Save team
      </button>
    </form>
  );
}

function MilestoneForm({ busy, onCancel, onSubmit }) {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");
  return (
    <form className="workspace-form-panel workspace-form-panel--compact" onSubmit={(event) => {
      event.preventDefault();
      onSubmit({ title, dueDate: dueDate || null, description });
    }}>
      <div className="workspace-form-panel-heading">
        <div><p className="workspace-eyebrow">PROJECT CHECKPOINT</p><h2>Add milestone</h2></div>
        <button className="workspace-icon-button" type="button" onClick={onCancel} aria-label="Close milestone form"><AppIcon name="close" /></button>
      </div>
      <div className="workspace-form-grid">
        <label className="workspace-field workspace-field--full">Milestone name
          <input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Design approval" />
        </label>
        <label className="workspace-field">Target date
          <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </label>
        <label className="workspace-field workspace-field--full">Description
          <textarea rows={2} maxLength={4000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What will be delivered?" />
        </label>
      </div>
      <div className="workspace-form-actions">
        <button className="workspace-button workspace-button--quiet" type="button" onClick={onCancel}>Cancel</button>
        <button className="workspace-button workspace-button--primary" disabled={busy} type="submit">{busy ? "Saving..." : "Add milestone"}</button>
      </div>
    </form>
  );
}

function TaskCard({ task, user, members, busy, onUpdate, onComment }) {
  const [comment, setComment] = useState("");
  const [deliverable, setDeliverable] = useState(task.deliverable || "");
  const [blocker, setBlocker] = useState(task.blocker || "");
  const canEdit = user.role !== "employee" || task.assignee_id === user.id;
  const isEmployee = user.role === "employee";
  const isTeamLead = user.role === "team_lead";
  const statuses = isEmployee
    ? ["todo", "in_progress", "blocked", ...(task.status === "review" ? ["review"] : [])]
    : isTeamLead
      ? Object.keys(taskStatusLabels).filter((status) => status !== "completed")
      : Object.keys(taskStatusLabels).filter((status) => status !== "completed" || task.status === "review");

  return (
    <article className={`workspace-task-card${task.status === "blocked" ? " workspace-task-card--blocked" : ""}`}>
      <div className="workspace-task-main">
        <div className="workspace-task-title-row">
          <div className="workspace-task-title-wrap">
            <span className={`workspace-task-check${task.status === "completed" ? " is-complete" : ""}`} aria-hidden="true">
              {task.status === "completed" && <AppIcon name="check" />}
            </span>
            <div>
              <h3>{task.title}</h3>
              {task.description && <p>{task.description}</p>}
            </div>
          </div>
          <span className={`priority-label priority-label--${task.priority}`}>{task.priority}</span>
        </div>
        <div className="workspace-task-meta">
          <span className="workspace-avatar workspace-avatar--tiny">{initials(task.assignee_name, task.assignee_email)}</span>
          <span>{task.assignee_name || "Unassigned"}</span>
          <span className="workspace-meta-dot" />
          <span className={task.due_date && task.status !== "completed" && task.due_date < new Date().toISOString().slice(0, 10) ? "workspace-overdue" : ""}>
            <AppIcon name="calendar" /> {shortDate(task.due_date)}
          </span>
          <span className={statusClass(task.status)}>{taskStatusLabels[task.status]}</span>
        </div>
        {task.blocker && <p className="workspace-task-blocker"><strong>Blocker:</strong> {task.blocker}</p>}
        {task.deliverable && <p className="workspace-task-deliverable"><strong>Work submitted:</strong> {task.deliverable}</p>}
      </div>
      <div className="workspace-task-actions">
        {canEdit && task.status !== "completed" && (
          <label className="workspace-task-status">
            <span className="sr-only">Update status for {task.title}</span>
            <select
              value={task.status}
              disabled={busy}
              onChange={(event) => onUpdate(task.id, { status: event.target.value })}
            >
              {statuses.map((status) => <option key={status} value={status}>{taskStatusLabels[status]}</option>)}
            </select>
          </label>
        )}
        {isEmployee && task.assignee_id === user.id && task.status !== "completed" && (
          <details className="workspace-task-submit">
            <summary>Submit work</summary>
            <form onSubmit={(event) => {
              event.preventDefault();
              onUpdate(task.id, { status: "review", deliverable });
            }}>
              <label className="workspace-field">Work notes or deliverable
                <textarea required rows={3} maxLength={4000} value={deliverable} onChange={(event) => setDeliverable(event.target.value)} placeholder="Summarize your work or add a link" />
              </label>
              <button className="workspace-button workspace-button--small workspace-button--primary" disabled={busy || !deliverable.trim()} type="submit">Submit for review</button>
            </form>
          </details>
        )}
        {isEmployee && task.assignee_id === user.id && task.status === "blocked" && (
          <form className="workspace-blocker-form" onSubmit={(event) => {
            event.preventDefault();
            onUpdate(task.id, { blocker });
          }}>
            <label className="workspace-field">What is blocking this task?
              <input value={blocker} maxLength={1000} onChange={(event) => setBlocker(event.target.value)} placeholder="Describe the blocker" />
            </label>
            <button className="workspace-button workspace-button--small workspace-button--quiet" disabled={busy} type="submit">Save blocker</button>
          </form>
        )}
        <details className="workspace-task-comments">
          <summary>Discussion <span>{task.comments?.length || 0}</span></summary>
          <div className="workspace-comments-list">
            {(task.comments || []).map((item) => (
              <div className="workspace-comment" key={item.id}>
                <span className="workspace-avatar workspace-avatar--tiny">{initials(item.author_name, item.author_email)}</span>
                <div><strong>{item.author_name}</strong><p>{item.body}</p><time>{formatDate(item.created_at)}</time></div>
              </div>
            ))}
            {!task.comments?.length && <p className="workspace-empty-inline">No comments yet. Start the conversation.</p>}
          </div>
          {canEdit && (
            <form className="workspace-comment-form" onSubmit={(event) => {
              event.preventDefault();
              if (!comment.trim()) return;
              onComment(task.id, comment);
              setComment("");
            }}>
              <input value={comment} maxLength={2000} onChange={(event) => setComment(event.target.value)} placeholder="Write a comment..." aria-label={`Comment on ${task.title}`} />
              <button className="workspace-button workspace-button--small workspace-button--primary" disabled={busy || !comment.trim()} type="submit">Send</button>
            </form>
          )}
        </details>
      </div>
    </article>
  );
}

function UserForm({ busy, onCancel, onSubmit }) {
  const [form, setForm] = useState({ name: "", email: "", role: "employee" });
  return (
    <form className="workspace-form-panel workspace-form-panel--compact" onSubmit={(event) => {
      event.preventDefault();
      onSubmit(form);
    }}>
      <div className="workspace-form-panel-heading">
        <div><p className="workspace-eyebrow">ORGANIZATION</p><h2>Invite a person</h2></div>
        <button className="workspace-icon-button" type="button" onClick={onCancel} aria-label="Close user form"><AppIcon name="close" /></button>
      </div>
      <div className="workspace-form-grid">
        <label className="workspace-field">Full name
          <input required maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Name" />
        </label>
        <label className="workspace-field">Work email
          <input required type="email" maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="name@company.com" />
        </label>
        <label className="workspace-field">Role
          <select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
            {Object.entries(roleLabels).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
          </select>
        </label>
      </div>
      <p className="workspace-invitation-help">An invitation link will be emailed. When opened, it sends a one-time code to this address for sign-in.</p>
      <div className="workspace-form-actions">
        <button className="workspace-button workspace-button--quiet" type="button" onClick={onCancel}>Cancel</button>
        <button className="workspace-button workspace-button--primary" disabled={busy} type="submit">{busy ? "Sending invitation..." : "Send invitation"}</button>
      </div>
    </form>
  );
}

function EmptyState({ title, description, action }) {
  return (
    <div className="workspace-empty">
      <span className="workspace-empty-mark"><AppIcon name="projects" /></span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export default function Workspace({ basePath, initialTab }) {
  const router = useRouter();
  const routeTab = initialTab === "users" ? "people" : initialTab;
  const [activeTab, setActiveTab] = useState(Object.hasOwn(tabLabels, routeTab) ? routeTab : "dashboard");
  const [user, setUser] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [reports, setReports] = useState(null);
  const [users, setUsers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [inviteLink, setInviteLink] = useState(null);
  const [selectedProject, setSelectedProject] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [showMilestoneForm, setShowMilestoneForm] = useState(false);
  const [showUserForm, setShowUserForm] = useState(false);

  async function fetchWorkspaceData(profile, projectId) {
    const userRequest = profile.role === "employee" ? Promise.resolve({ data: { users: [] } }) : API.get("/users");
    const invitationRequest = profile.role === "super_admin"
      ? API.get("/invitations")
      : Promise.resolve({ data: { invitations: [] } });
    const [dashboardResponse, projectResponse, taskResponse, reportResponse, userResponse, invitationResponse, projectResponseDetail] = await Promise.all([
      API.get("/dashboard"),
      API.get("/projects"),
      API.get("/tasks"),
      API.get("/reports"),
      userRequest,
      invitationRequest,
      projectId ? API.get(`/projects/${projectId}`) : Promise.resolve(null),
    ]);
    return {
      dashboard: dashboardResponse.data,
      projects: projectResponse.data.projects,
      tasks: taskResponse.data.tasks,
      reports: reportResponse.data,
      users: userResponse.data.users,
      invitations: invitationResponse.data.invitations,
      selectedProject: projectResponseDetail?.data.project || null,
    };
  }

  function applyWorkspaceData(data) {
    setDashboard(data.dashboard);
    setProjects(data.projects);
    setTasks(data.tasks);
    setReports(data.reports);
    setUsers(data.users);
    setInvitations(data.invitations);
    if (data.selectedProject) setSelectedProject(data.selectedProject);
  }

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const profile = (await API.get("/me")).data.user;
        const routeRoles = {
          "/admin": "super_admin",
          "/manager": "project_manager",
          "/team-lead": "team_lead",
          "/employee": "employee",
        };
        const destinations = {
          super_admin: "/admin",
          project_manager: "/manager",
          team_lead: "/team-lead",
          employee: "/employee",
        };
        if (routeRoles[basePath] !== profile.role) {
          router.replace(destinations[profile.role] || "/login");
          return;
        }
        const data = await fetchWorkspaceData(profile, null);
        if (!active) return;
        setUser(profile);
        applyWorkspaceData(data);
      } catch (error) {
        if (!active) return;
        if (error.response?.status === 401) {
          localStorage.removeItem("token");
          localStorage.removeItem("role");
          router.replace("/login");
        } else {
          setErrorMessage(error.message || "Unable to load your workspace.");
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }
    initialize();
    return () => { active = false; };
  }, [basePath, router]);

  async function refresh(projectId = selectedProject?.id || null) {
    if (!user) return;
    const data = await fetchWorkspaceData(user, projectId);
    applyWorkspaceData(data);
  }

  async function perform(action, message, projectId = selectedProject?.id || null) {
    setIsBusy(true);
    setErrorMessage("");
    setNotice("");
    try {
      const result = await action();
      const targetProjectId = result?.data?.project?.id || projectId;
      await refresh(targetProjectId);
      setNotice(message);
      return result;
    } catch (error) {
      setErrorMessage(error.response?.data?.message || error.message || "The update could not be saved.");
      return null;
    } finally {
      setIsBusy(false);
    }
  }

  function navigate(tab) {
    const routeTabName = tab === "people" ? "users" : tab;
    const target = routeTabName === "dashboard" ? basePath : `${basePath}/${routeTabName}`;
    setActiveTab(tab);
    setSelectedProject(null);
    setErrorMessage("");
    setNotice("");
    setShowProjectForm(false);
    router.push(target);
  }

  async function openProject(projectId) {
    setIsBusy(true);
    setErrorMessage("");
    try {
      const response = await API.get(`/projects/${projectId}`);
      setSelectedProject(response.data.project);
      setActiveTab("projects");
      setShowProjectForm(false);
      router.push(`${basePath}/projects`);
    } catch (error) {
      setErrorMessage(error.response?.data?.message || error.message || "Unable to open this project.");
    } finally {
      setIsBusy(false);
    }
  }

  async function createProject(payload) {
    const result = await perform(() => API.post("/projects", payload), "Project created.", null);
    if (result?.data.project) {
      setSelectedProject(result.data.project);
      setActiveTab("projects");
      setShowProjectForm(false);
      router.push(`${basePath}/projects`);
    }
  }

  async function updateProject(payload) {
    if (!selectedProject) return;
    await perform(() => API.patch(`/projects/${selectedProject.id}`, payload), "Project updated.");
  }

  async function updateTask(taskId, payload) {
    await perform(() => API.patch(`/tasks/${taskId}`, payload), "Task updated.");
  }

  async function addComment(taskId, body) {
    await perform(() => API.post(`/tasks/${taskId}/comments`, { body }), "Comment added.");
  }

  async function addTask(payload) {
    if (!selectedProject) return;
    const result = await perform(
      () => API.post(`/projects/${selectedProject.id}/tasks`, payload),
      "Task added.",
    );
    if (result) setShowTaskForm(false);
  }

  async function addMilestone(payload) {
    if (!selectedProject) return;
    const result = await perform(
      () => API.post(`/projects/${selectedProject.id}/milestones`, payload),
      "Milestone added.",
    );
    if (result) setShowMilestoneForm(false);
  }

  async function createInvitation(payload) {
    setInviteLink(null);
    const result = await perform(
      () => API.post("/invitations", payload),
      "Invitation email sent. The user can request a one-time sign-in code from the link.",
      null,
    );
    if (result?.data.invitation) {
      setInviteLink({
        email: result.data.invitation.email,
        url: result.data.invitation.url,
      });
      setShowUserForm(false);
    }
  }

  async function copyInvitationLink() {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink.url);
      setErrorMessage("");
      setNotice("Invitation link copied. Share it with the user.");
    } catch {
      setErrorMessage("Copy was blocked. Select the invitation link and copy it manually.");
    }
  }

  async function updateUser(userId, payload) {
    await perform(() => API.patch(`/users/${userId}`, payload), "Account role updated.", null);
  }

  async function changePassword(payload) {
    const result = await perform(
      () => API.post("/me/password", payload),
      "Password updated.",
      null,
    );
    return Boolean(result);
  }

  async function saveMembers(memberIds) {
    if (!selectedProject) return;
    await perform(
      () => API.put(`/projects/${selectedProject.id}/members`, { memberIds }),
      "Project team updated.",
    );
  }

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    router.replace("/login");
  }

  if (isLoading) {
    return <main className="workspace-loading"><span className="workspace-spinner" />Loading your workspace...</main>;
  }

  if (!user) {
    return (
      <main className="workspace-loading">
        <div className="workspace-load-error">
          <strong>Workspace unavailable</strong>
          <span>{errorMessage || "Unable to verify your account."}</span>
          <button className="workspace-button workspace-button--primary" onClick={() => router.replace("/login")}>Return to sign in</button>
        </div>
      </main>
    );
  }

  const canCreateProject = ["super_admin", "project_manager"].includes(user.role);
  const canManageTeam = ["super_admin", "project_manager"].includes(user.role);
  const canManageTasks = ["super_admin", "project_manager", "team_lead"].includes(user.role);
  const navigation = [
    { id: "dashboard", label: "Overview", icon: "dashboard" },
    { id: "projects", label: "Projects", icon: "projects" },
    { id: "tasks", label: user.role === "employee" ? "My tasks" : "Tasks", icon: "tasks" },
    { id: "reports", label: "Reports", icon: "reports" },
    { id: "security", label: "Account security", icon: "security" },
    ...(user.role === "super_admin" ? [{ id: "people", label: "People", icon: "people" }] : []),
  ];
  const currentTitle = tabLabels[activeTab] || "Overview";
  const activeProjects = projects.filter((project) => project.status === "active");

  return (
    <div className="workspace-shell">
      <aside className="workspace-sidebar">
        <a className="workspace-brand" href={basePath}>
          <span className="workspace-brand-mark"><AppIcon name="reports" /></span>
          <span><strong>pms</strong><small>PROJECT WORKSPACE</small></span>
        </a>
        <div className="workspace-sidebar-label">WORKSPACE</div>
        <nav className="workspace-nav" aria-label="Workspace navigation">
          {navigation.map((item) => (
            <button
              className={`workspace-nav-item${activeTab === item.id ? " is-active" : ""}`}
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              aria-current={activeTab === item.id ? "page" : undefined}
            >
              <AppIcon name={item.icon} />
              <span>{item.label}</span>
              {item.id === "tasks" && dashboard?.tasks?.open > 0 && <small>{dashboard.tasks.open}</small>}
            </button>
          ))}
        </nav>
        <div className="workspace-sidebar-bottom">
          <div className="workspace-user-summary">
            <span className="workspace-avatar">{initials(user.name, user.email)}</span>
            <span><strong>{user.name || user.email}</strong><small>{roleLabels[user.role]}</small></span>
          </div>
          <button className="workspace-logout" type="button" onClick={logout}>
            <AppIcon name="logout" /> Sign out
          </button>
        </div>
      </aside>

      <main className="workspace-main">
        <header className="workspace-topbar">
          <div className="workspace-breadcrumb"><span>Workspace</span><span>/</span><strong>{currentTitle}</strong></div>
          <div className="workspace-topbar-user">
            <span>{roleLabels[user.role]}</span>
            <span className="workspace-avatar workspace-avatar--small">{initials(user.name, user.email)}</span>
          </div>
        </header>

        <div className="workspace-content">
          {errorMessage && <div className="workspace-alert workspace-alert--error" role="alert">{errorMessage}</div>}
          {notice && <div className="workspace-alert workspace-alert--success" role="status">{notice}</div>}

          {activeTab === "dashboard" && (
            <DashboardView
              user={user}
              dashboard={dashboard}
              projects={projects}
              onNavigate={navigate}
              onOpenProject={openProject}
            />
          )}

          {activeTab === "projects" && (
            selectedProject ? (
              <ProjectDetailView
                project={selectedProject}
                user={user}
                users={users}
                busy={isBusy}
                canManageTeam={canManageTeam}
                canManageTasks={canManageTasks}
                showTaskForm={showTaskForm}
                showMilestoneForm={showMilestoneForm}
                onBack={() => { setSelectedProject(null); }}
                onUpdateProject={updateProject}
                onShowTaskForm={() => setShowTaskForm(true)}
                onHideTaskForm={() => setShowTaskForm(false)}
                onAddTask={addTask}
                onUpdateTask={updateTask}
                onAddComment={addComment}
                onShowMilestoneForm={() => setShowMilestoneForm(true)}
                onHideMilestoneForm={() => setShowMilestoneForm(false)}
                onAddMilestone={addMilestone}
                onUpdateMilestone={(id, patch) => perform(() => API.patch(`/milestones/${id}`, patch), "Milestone updated.")}
                onSaveMembers={saveMembers}
                onDeleteProject={async () => {
                  const result = await perform(() => API.delete(`/projects/${selectedProject.id}`), "Project deleted.", null);
                  if (result) setSelectedProject(null);
                  return result;
                }}
              />
            ) : (
              <ProjectsView
                projects={projects}
                user={user}
                users={users}
                busy={isBusy}
                showForm={showProjectForm}
                onCreate={() => setShowProjectForm(true)}
                onCancel={() => setShowProjectForm(false)}
                onCreateProject={createProject}
                onOpenProject={openProject}
              />
            )
          )}

          {activeTab === "tasks" && (
            <TasksView
              tasks={tasks}
              user={user}
              projects={projects}
              busy={isBusy}
              onOpenProject={openProject}
              onUpdateTask={updateTask}
              onAddComment={addComment}
            />
          )}

          {activeTab === "reports" && <ReportsView reports={reports} dashboard={dashboard} projects={projects} />}

          {activeTab === "security" && (
            <AccountSecurityView user={user} busy={isBusy} onChangePassword={changePassword} />
          )}

          {activeTab === "people" && user.role === "super_admin" && (
            <PeopleView
              users={users}
              invitations={invitations}
              currentUser={user}
              showForm={showUserForm}
              invitationLink={inviteLink}
              busy={isBusy}
              onCreate={() => setShowUserForm(true)}
              onCancel={() => setShowUserForm(false)}
              onCreateInvitation={createInvitation}
              onCopyInvitationLink={copyInvitationLink}
              onUpdateUser={updateUser}
            />
          )}
        </div>
      </main>
    </div>
  );
}

function DashboardView({ user, dashboard, projects, onNavigate, onOpenProject }) {
  const overdue = dashboard?.tasks?.overdue || 0;
  const description = {
    super_admin: "Review organization-wide delivery, deadlines, and team commitments.",
    project_manager: "Plan your projects, set clear owners, and keep deadlines on track.",
    team_lead: "Coordinate team work, follow blockers, and review submitted deliverables.",
    employee: "See your assigned work, upcoming deadlines, and items waiting for review.",
  }[user.role];
  const focusCard = user.role === "team_lead"
    ? {
      label: "Blocked tasks",
      value: dashboard?.tasks?.blocked || 0,
      note: "Need team attention",
      icon: "clock",
      tone: dashboard?.tasks?.blocked ? "rose" : "gold",
    }
    : user.role === "employee"
      ? {
        label: "My submissions",
        value: dashboard?.tasks?.review || 0,
        note: "Waiting for review",
        icon: "check",
        tone: "green",
      }
      : {
        label: "In review",
        value: dashboard?.tasks?.review || 0,
        note: "Awaiting manager approval",
        icon: "check",
        tone: "green",
      };
  const projectPanelTitle = user.role === "employee"
    ? "My projects"
    : user.role === "team_lead"
      ? "Team projects"
      : "Projects";
  const projectPanelEyebrow = user.role === "employee"
    ? "YOUR ASSIGNMENTS"
    : user.role === "team_lead"
      ? "TEAM DELIVERY"
      : "YOUR PORTFOLIO";
  return (
    <>
      <PageHeading
        eyebrow={new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" }).format(new Date())}
        title={`Welcome back, ${(user.name || user.email).split(" ")[0]}`}
        description={description}
        action={["super_admin", "project_manager"].includes(user.role) && (
          <button className="workspace-button workspace-button--primary" type="button" onClick={() => onNavigate("projects")}>
            <AppIcon name="plus" /> New project
          </button>
        )}
      />
      <section className="workspace-stat-grid" aria-label="Workspace summary">
        <StatCard label="Active projects" value={dashboard?.projects?.active || 0} note={`${dashboard?.projects?.total || 0} total projects`} icon="projects" tone="blue" />
        <StatCard label="Open tasks" value={dashboard?.tasks?.open || 0} note={`${dashboard?.tasks?.review || 0} in review · ${dashboard?.tasks?.blocked || 0} blocked`} icon="tasks" tone="violet" />
        <StatCard label="Overdue" value={overdue} note={overdue ? "Needs attention" : "You are on track"} icon="clock" tone={overdue ? "rose" : "gold"} />
        <StatCard {...focusCard} />
      </section>

      <div className="workspace-dashboard-grid">
        <section className="workspace-panel">
          <div className="workspace-panel-heading">
            <div><p className="workspace-eyebrow">KEEP THINGS MOVING</p><h2>Upcoming deadlines</h2></div>
            <button className="workspace-text-button" type="button" onClick={() => onNavigate("tasks")}>View tasks <AppIcon name="arrow" /></button>
          </div>
          {dashboard?.upcoming?.length ? (
            <div className="workspace-deadline-list">
              {dashboard.upcoming.map((task) => (
                <button className="workspace-deadline-row" key={task.id} type="button" onClick={() => onOpenProject(task.project_id)}>
                  <span className="workspace-deadline-icon"><AppIcon name="calendar" /></span>
                  <span className="workspace-deadline-copy"><strong>{task.title}</strong><small>{task.project_name}{task.assignee_name ? ` · ${task.assignee_name}` : ""}</small></span>
                  <span className={`workspace-deadline-date${task.due_date < new Date().toISOString().slice(0, 10) ? " is-overdue" : ""}`}>{shortDate(task.due_date)}</span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState title="No upcoming deadlines" description="Tasks with due dates will appear here." />
          )}
        </section>

        <section className="workspace-panel">
          <div className="workspace-panel-heading">
            <div><p className="workspace-eyebrow">{projectPanelEyebrow}</p><h2>{projectPanelTitle}</h2></div>
            <button className="workspace-text-button" type="button" onClick={() => onNavigate("projects")}>View projects <AppIcon name="arrow" /></button>
          </div>
          {projects.length ? (
            <div className="workspace-mini-project-list">
              {projects.slice(0, 4).map((project) => (
                <button className="workspace-mini-project" key={project.id} type="button" onClick={() => onOpenProject(project.id)}>
                  <span className="workspace-project-symbol">{project.name.slice(0, 1).toUpperCase()}</span>
                  <span className="workspace-mini-project-info">
                    <strong>{project.name}</strong>
                    <small>{projectStatusLabels[project.status]} · {project.task_count} tasks</small>
                  </span>
                  <span className="workspace-mini-progress">{projectProgress(project)}%</span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              title={user.role === "employee" ? "No assigned projects" : "No projects yet"}
              description={user.role === "employee" || user.role === "team_lead"
                ? "Projects assigned to you will appear here."
                : "Create a project to give your team a shared place to plan and deliver work."}
            />
          )}
        </section>
      </div>
    </>
  );
}

function StatCard({ label, value, note, icon, tone }) {
  return (
    <article className="workspace-stat-card">
      <span className={`workspace-stat-icon workspace-stat-icon--${tone}`}><AppIcon name={icon} /></span>
      <p>{label}</p>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

function ProjectsView({ projects, user, users, busy, showForm, onCreate, onCancel, onCreateProject, onOpenProject }) {
  const [filter, setFilter] = useState("all");
  const filtered = filter === "all" ? projects : projects.filter((project) => project.status === filter);
  const canCreate = ["super_admin", "project_manager"].includes(user.role);
  const projectHeading = user.role === "employee"
    ? { eyebrow: "YOUR ASSIGNMENTS", title: "My projects", description: "See the projects you contribute to and the work moving toward delivery." }
    : user.role === "team_lead"
      ? { eyebrow: "TEAM DELIVERY", title: "Team projects", description: "Monitor assigned projects, team tasks, blockers, and delivery dates." }
      : { eyebrow: "PORTFOLIO", title: "Projects", description: "Create projects, assign work, and keep delivery aligned to outcomes." };
  return (
    <>
      <PageHeading
        eyebrow={projectHeading.eyebrow}
        title={projectHeading.title}
        description={projectHeading.description}
        action={canCreate && <button className="workspace-button workspace-button--primary" type="button" onClick={onCreate}><AppIcon name="plus" /> New project</button>}
      />
      {showForm && <ProjectForm users={users} user={user} busy={busy} onCancel={onCancel} onSubmit={onCreateProject} />}
      <section className="workspace-panel workspace-projects-panel">
        <div className="workspace-panel-toolbar">
          <div><strong>{filtered.length} projects</strong><span>·</span><span>Visible to you</span></div>
          <label className="workspace-filter">
            <span className="sr-only">Filter projects</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">All statuses</option>
              {Object.entries(projectStatusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            </select>
          </label>
        </div>
        {filtered.length ? (
          <div className="workspace-project-grid">
            {filtered.map((project) => (
              <button className="workspace-project-card" key={project.id} type="button" onClick={() => onOpenProject(project.id)}>
                <div className="workspace-project-card-top">
                  <span className="workspace-project-symbol">{project.name.slice(0, 1).toUpperCase()}</span>
                  <span className={statusClass(project.status)}>{projectStatusLabels[project.status]}</span>
                </div>
                <h2>{project.name}</h2>
                <p>{project.objective || project.description || "No project objective has been added."}</p>
                <div className="workspace-project-progress-label"><span>Completion</span><strong>{projectProgress(project)}%</strong></div>
                <div className="workspace-progress-track"><span style={{ width: `${projectProgress(project)}%` }} /></div>
                <div className="workspace-project-card-footer">
                  <span><AppIcon name="calendar" /> {shortDate(project.due_date)}</span>
                  <span>{project.task_count} tasks · {project.member_count} members</span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState
            title={filter === "all" ? "No projects to show" : "No projects match this status"}
            description={filter === "all" ? "Projects assigned to you will appear here." : "Choose another status to see more projects."}
            action={canCreate && filter === "all" ? <button className="workspace-button workspace-button--primary" type="button" onClick={onCreate}><AppIcon name="plus" /> Create your first project</button> : null}
          />
        )}
      </section>
    </>
  );
}

function ProjectDetailView({
  project,
  user,
  users,
  busy,
  canManageTeam,
  canManageTasks,
  showTaskForm,
  showMilestoneForm,
  onBack,
  onUpdateProject,
  onShowTaskForm,
  onHideTaskForm,
  onAddTask,
  onUpdateTask,
  onAddComment,
  onShowMilestoneForm,
  onHideMilestoneForm,
  onAddMilestone,
  onUpdateMilestone,
  onSaveMembers,
  onDeleteProject,
}) {
  const [showMemberEditor, setShowMemberEditor] = useState(false);
  const [confirmProjectDelete, setConfirmProjectDelete] = useState(false);
  const progress = projectProgress(project);
  return (
    <>
      <button className="workspace-back-link" type="button" onClick={onBack}>‹ <span>All projects</span></button>
      <div className="workspace-project-detail-heading">
        <div>
          <p className="workspace-eyebrow">PROJECT OVERVIEW</p>
          <h1>{project.name}</h1>
          <p>{project.objective || project.description || "Add a clear objective to keep the team focused."}</p>
        </div>
        <div className="workspace-detail-actions">
          <span className={statusClass(project.status)}>{projectStatusLabels[project.status]}</span>
          {canManageTeam && (
            <label className="workspace-inline-select">
              <span className="sr-only">Update project status</span>
              <select value={project.status} onChange={(event) => onUpdateProject({ status: event.target.value })} disabled={busy}>
                {Object.entries(projectStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          )}
          {user.role === "super_admin" && (
            <button className="workspace-button workspace-button--danger-quiet" type="button" onClick={() => setConfirmProjectDelete(true)}>Delete project</button>
          )}
        </div>
      </div>

      <div className="workspace-project-summary">
        <div className="workspace-progress-block">
          <div className="workspace-project-progress-label"><span>Overall completion</span><strong>{progress}%</strong></div>
          <div className="workspace-progress-track"><span style={{ width: `${progress}%` }} /></div>
          <small>{project.completed_task_count} of {project.task_count} tasks completed</small>
        </div>
        <div className="workspace-summary-fact">
          <span>Project owner</span>
          {user.role === "super_admin" ? (
            <select
              aria-label="Project owner"
              value={project.owner_id}
              disabled={busy}
              onChange={(event) => onUpdateProject({ ownerId: Number(event.target.value) })}
            >
              {users.filter((candidate) => ["super_admin", "project_manager"].includes(candidate.role)).map((candidate) => (
                <option key={candidate.id} value={candidate.id}>{candidate.name}</option>
              ))}
            </select>
          ) : <strong>{project.owner_name}</strong>}
        </div>
        <div className="workspace-summary-fact"><span>Target deadline</span><strong>{formatDate(project.due_date)}</strong></div>
        <div className="workspace-summary-fact"><span>Team members</span><strong>{project.members.length}</strong></div>
      </div>

      <div className="workspace-detail-grid">
        <div className="workspace-detail-main">
          <section className="workspace-panel">
            <div className="workspace-panel-heading">
              <div><p className="workspace-eyebrow">DELIVERY</p><h2>Tasks <span className="workspace-count">{project.tasks.length}</span></h2></div>
              {canManageTasks && <button className="workspace-button workspace-button--primary workspace-button--small" type="button" onClick={onShowTaskForm}><AppIcon name="plus" /> Add task</button>}
            </div>
            {showTaskForm && <TaskForm members={project.members} busy={busy} onCancel={onHideTaskForm} onSubmit={onAddTask} />}
            <div className="workspace-task-list">
              {project.tasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  user={user}
                  members={project.members}
                  busy={busy}
                  onUpdate={onUpdateTask}
                  onComment={onAddComment}
                />
              ))}
              {!project.tasks.length && <EmptyState title="No tasks yet" description="Break this project into owned tasks with clear deadlines." action={canManageTasks && <button className="workspace-button workspace-button--primary" type="button" onClick={onShowTaskForm}><AppIcon name="plus" /> Add the first task</button>} />}
            </div>
          </section>

          <section className="workspace-panel">
            <div className="workspace-panel-heading">
              <div><p className="workspace-eyebrow">KEY CHECKPOINTS</p><h2>Milestones <span className="workspace-count">{project.milestones.length}</span></h2></div>
              {canManageTeam && <button className="workspace-button workspace-button--quiet workspace-button--small" type="button" onClick={onShowMilestoneForm}><AppIcon name="plus" /> Add milestone</button>}
            </div>
            {showMilestoneForm && <MilestoneForm busy={busy} onCancel={onHideMilestoneForm} onSubmit={onAddMilestone} />}
            {project.milestones.length ? (
              <div className="workspace-milestone-list">
                {project.milestones.map((milestone) => (
                  <div className="workspace-milestone" key={milestone.id}>
                    <span className={`workspace-milestone-mark${milestone.status === "completed" ? " is-complete" : ""}`}><AppIcon name="check" /></span>
                    <span className="workspace-milestone-copy"><strong>{milestone.title}</strong><small>{milestone.description || "Project milestone"}</small></span>
                    <span className="workspace-milestone-date">{shortDate(milestone.due_date)}</span>
                    {canManageTeam && (
                      <select aria-label={`Update ${milestone.title}`} value={milestone.status} disabled={busy} onChange={(event) => onUpdateMilestone(milestone.id, { status: event.target.value })}>
                        {Object.entries({ upcoming: "Upcoming", in_progress: "In progress", completed: "Completed" }).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
                      </select>
                    )}
                  </div>
                ))}
              </div>
            ) : <EmptyState title="No milestones planned" description="Add checkpoints to make progress visible." />}
          </section>
        </div>

        <aside className="workspace-detail-aside">
          <section className="workspace-panel">
            <div className="workspace-panel-heading">
              <div><p className="workspace-eyebrow">COLLABORATION</p><h2>Project team</h2></div>
              {canManageTeam && <button className="workspace-text-button" type="button" onClick={() => setShowMemberEditor(!showMemberEditor)}>{showMemberEditor ? "Close" : "Edit"}</button>}
            </div>
            <div className="workspace-project-members">
              {project.members.map((member) => (
                <div className="workspace-member-row" key={member.user_id}>
                  <span className="workspace-avatar">{initials(member.name, member.email)}</span>
                  <span><strong>{member.name}</strong><small>{roleLabels[member.project_role] || roleLabels[member.role]}</small></span>
                </div>
              ))}
              {!project.members.length && <p className="workspace-empty-inline">No team members assigned.</p>}
            </div>
            {showMemberEditor && canManageTeam && <MemberEditor project={project} users={users} busy={busy} onSave={onSaveMembers} />}
          </section>

          <section className="workspace-panel">
            <div className="workspace-panel-heading">
              <div><p className="workspace-eyebrow">RECENT UPDATES</p><h2>Activity</h2></div>
            </div>
            {project.activity.length ? (
              <div className="workspace-activity-list">
                {project.activity.slice(0, 8).map((entry) => (
                  <div className="workspace-activity-item" key={entry.id}>
                    <span className="workspace-activity-dot" />
                    <div><p><strong>{entry.actor_name}</strong> {activityDescription(entry)}</p><time>{new Date(entry.created_at.replace(" ", "T") + "Z").toLocaleString()}</time></div>
                  </div>
                ))}
              </div>
            ) : <p className="workspace-empty-inline">Project activity will appear here.</p>}
          </section>
        </aside>
      </div>
      {confirmProjectDelete && (
        <div className="workspace-confirm-backdrop" role="presentation">
          <section className="workspace-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-project-title">
            <span className="workspace-confirm-icon"><AppIcon name="close" /></span>
            <h2 id="delete-project-title">Delete this project?</h2>
            <p><strong>{project.name}</strong> and its tasks, milestones, comments, and activity history will be permanently removed.</p>
            <div className="workspace-form-actions">
              <button className="workspace-button workspace-button--quiet" type="button" onClick={() => setConfirmProjectDelete(false)}>Keep project</button>
              <button
                className="workspace-button workspace-button--danger-quiet"
                type="button"
                disabled={busy}
                onClick={async () => {
                  const result = await onDeleteProject();
                  if (result) setConfirmProjectDelete(false);
                }}
              >
                {busy ? "Deleting..." : "Delete permanently"}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function activityDescription(entry) {
  if (entry.action === "created" && entry.entity_type === "project") return "created this project";
  if (entry.action === "created" && entry.entity_type === "task") return `added task “${entry.details.title || "a task"}”`;
  if (entry.action === "created" && entry.entity_type === "milestone") return `added milestone “${entry.details.title || "a milestone"}”`;
  if (entry.action === "commented") return "commented on a task";
  if (entry.action === "membership_updated") return "updated the project team";
  return `updated a ${entry.entity_type}`;
}

function TasksView({ tasks, user, projects, busy, onOpenProject, onUpdateTask, onAddComment }) {
  const [filter, setFilter] = useState("all");
  const filtered = filter === "all" ? tasks : tasks.filter((task) => task.status === filter);
  const taskTitle = user.role === "employee" ? "My tasks" : user.role === "team_lead" ? "Team tasks" : "Tasks";
  const taskDescription = user.role === "employee"
    ? "Update your assigned work, submit deliverables, and raise blockers."
    : user.role === "team_lead"
      ? "Assign work, monitor progress, and follow up on blockers and submissions."
      : "Assign ownership, track deadlines, and approve deliverables submitted for review.";
  return (
    <>
      <PageHeading eyebrow="EXECUTION" title={taskTitle} description={taskDescription} />
      <section className="workspace-panel">
        <div className="workspace-panel-toolbar">
          <div><strong>{filtered.length} tasks</strong><span>·</span><span>{user.role === "employee" ? "Assigned to you" : "Across your projects"}</span></div>
          <label className="workspace-filter">
            <span className="sr-only">Filter tasks by status</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">All statuses</option>
              {Object.entries(taskStatusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            </select>
          </label>
        </div>
        {filtered.length ? (
          <div className="workspace-task-list">
            {filtered.map((task) => (
              <div key={task.id}>
                <button className="workspace-task-project-link" type="button" onClick={() => onOpenProject(task.project_id)}>{task.project_name} <AppIcon name="arrow" /></button>
                <TaskCard task={task} user={user} members={[]} busy={busy} onUpdate={onUpdateTask} onComment={onAddComment} />
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="Nothing on your list" description={filter === "all" ? "Tasks assigned to you will appear here." : "No tasks match this status."} />
        )}
      </section>
    </>
  );
}

function ReportsView({ reports, dashboard, projects }) {
  const maxTaskCount = Math.max(1, ...(reports?.taskStatuses || []).map((item) => item.count));
  const maxProjectCount = Math.max(1, ...(reports?.projectStatuses || []).map((item) => item.count));
  return (
    <>
      <PageHeading eyebrow="INSIGHTS" title="Reports" description="A clear snapshot of delivery, project health, and outstanding work." />
      <section className="workspace-stat-grid workspace-stat-grid--reports">
        <StatCard label="Completion rate" value={`${reports?.completionRate || 0}%`} note="Tasks marked complete" icon="check" tone="green" />
        <StatCard label="Active projects" value={dashboard?.projects?.active || 0} note="Currently in delivery" icon="projects" tone="blue" />
        <StatCard label="Tasks in review" value={dashboard?.tasks?.review || 0} note="Awaiting approval" icon="tasks" tone="violet" />
        <StatCard label="Overdue tasks" value={dashboard?.tasks?.overdue || 0} note="Past their target date" icon="clock" tone={(dashboard?.tasks?.overdue || 0) ? "rose" : "gold"} />
      </section>
      <div className="workspace-report-grid">
        <section className="workspace-panel">
          <div className="workspace-panel-heading"><div><p className="workspace-eyebrow">TASK HEALTH</p><h2>Tasks by status</h2></div></div>
          <div className="workspace-bar-chart">
            {(reports?.taskStatuses || []).map((item) => (
              <div className="workspace-bar-row" key={item.status}>
                <span>{taskStatusLabels[item.status]}</span>
                <span className="workspace-bar-track"><span style={{ width: `${Math.max(4, item.count / maxTaskCount * 100)}%` }} /></span>
                <strong>{item.count}</strong>
              </div>
            ))}
            {!reports?.taskStatuses?.length && <p className="workspace-empty-inline">Task reporting starts when your team adds work.</p>}
          </div>
        </section>
        <section className="workspace-panel">
          <div className="workspace-panel-heading"><div><p className="workspace-eyebrow">PORTFOLIO HEALTH</p><h2>Projects by status</h2></div></div>
          <div className="workspace-bar-chart">
            {(reports?.projectStatuses || []).map((item) => (
              <div className="workspace-bar-row" key={item.status}>
                <span>{projectStatusLabels[item.status]}</span>
                <span className="workspace-bar-track workspace-bar-track--gold"><span style={{ width: `${Math.max(4, item.count / maxProjectCount * 100)}%` }} /></span>
                <strong>{item.count}</strong>
              </div>
            ))}
            {!reports?.projectStatuses?.length && <p className="workspace-empty-inline">Your portfolio report will appear here.</p>}
          </div>
        </section>
      </div>
      <section className="workspace-panel">
        <div className="workspace-panel-heading"><div><p className="workspace-eyebrow">PROJECT DELIVERY</p><h2>Project progress</h2></div></div>
        {projects.length ? (
          <div className="workspace-report-projects">
            {projects.map((project) => (
              <div className="workspace-report-project" key={project.id}>
                <span><strong>{project.name}</strong><small>{projectStatusLabels[project.status]} · Deadline {shortDate(project.due_date)}</small></span>
                <span className="workspace-progress-track"><span style={{ width: `${projectProgress(project)}%` }} /></span>
                <strong>{projectProgress(project)}%</strong>
              </div>
            ))}
          </div>
        ) : <p className="workspace-empty-inline">No projects are available for this report.</p>}
      </section>
    </>
  );
}

function AccountSecurityView({ user, busy, onChangePassword }) {
  const otpLogin = Boolean(user.otp_login_enabled);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setFormError("");
    if (newPassword !== confirmPassword) {
      setFormError("The new passwords do not match.");
      return;
    }

    const payload = { newPassword };
    if (!otpLogin) payload.currentPassword = currentPassword;
    const updated = await onChangePassword(payload);
    if (updated) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="ACCOUNT"
        title="Account security"
        description="Manage the password associated with your account."
      />
      <section className="workspace-form-panel">
        <div className="workspace-form-panel-heading">
          <div>
            <p className="workspace-eyebrow">PASSWORD</p>
            <h2>{otpLogin ? "Set or change password (optional)" : "Change password"}</h2>
          </div>
        </div>
        {otpLogin && (
          <p className="workspace-invitation-help">
            Your sign-ins continue to use a one-time code sent to your email. The password is optional and does not replace email-code sign-in.
          </p>
        )}
        {!otpLogin && (
          <p className="workspace-invitation-help">
            Enter your current password to confirm this change.
          </p>
        )}
        <form className="workspace-form-grid" onSubmit={submit}>
          {!otpLogin && (
            <label className="workspace-field workspace-field--full">
              Current password
              <input
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </label>
          )}
          <label className="workspace-field">
            New password
            <input
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={200}
              required
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </label>
          <label className="workspace-field">
            Confirm new password
            <input
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={200}
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </label>
          {formError && <p className="workspace-alert workspace-alert--error" role="alert">{formError}</p>}
          <div className="workspace-form-actions workspace-field--full">
            <button className="workspace-button workspace-button--primary" type="submit" disabled={busy}>
              {busy ? "Saving password..." : otpLogin ? "Save password" : "Change password"}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}

function PeopleView({
  users,
  invitations,
  currentUser,
  showForm,
  invitationLink,
  busy,
  onCreate,
  onCancel,
  onCreateInvitation,
  onCopyInvitationLink,
  onUpdateUser,
}) {
  const counts = Object.keys(roleLabels).map((role) => ({
    role,
    count: users.filter((user) => user.role === role).length,
  }));
  return (
    <>
      <PageHeading
        eyebrow="ORGANIZATION"
        title="People"
        description="Invite people by email to set their password and join the workspace with the right role."
        action={<button className="workspace-button workspace-button--primary" type="button" onClick={onCreate}><AppIcon name="plus" /> Invite person</button>}
      />
      <section className="workspace-role-summary">
        {counts.map((item) => (
          <div className="workspace-role-card" key={item.role}><span>{roleLabels[item.role]}</span><strong>{item.count}</strong></div>
        ))}
      </section>
      {showForm && <UserForm busy={busy} onCancel={onCancel} onSubmit={onCreateInvitation} />}
      {invitationLink && (
        <section className="workspace-panel workspace-invitation-link" aria-labelledby="invitation-link-title">
          <div>
            <p className="workspace-eyebrow">EMAIL SENT</p>
            <h2 id="invitation-link-title">Invitation for {invitationLink.email}</h2>
            <p>An invitation link was emailed. Opening it lets the recipient request a one-time sign-in code. The link expires in 72 hours.</p>
          </div>
          <div className="workspace-invitation-link-controls">
            <input
              aria-label="Invitation link"
              readOnly
              value={invitationLink.url}
              onFocus={(event) => event.target.select()}
            />
            <button className="workspace-button workspace-button--primary workspace-button--small" type="button" onClick={onCopyInvitationLink}>Copy link</button>
          </div>
        </section>
      )}
      <section className="workspace-panel workspace-people-panel">
        <div className="workspace-panel-heading"><div><p className="workspace-eyebrow">ACCESS DIRECTORY</p><h2>Team members <span className="workspace-count">{users.length}</span></h2></div></div>
        <div className="workspace-user-table-wrap">
          <table className="workspace-user-table">
            <thead><tr><th>Person</th><th>Role</th><th>Joined</th></tr></thead>
            <tbody>
              {users.map((person) => (
                <tr key={person.id}>
                  <td><span className="workspace-table-person"><span className="workspace-avatar">{initials(person.name, person.email)}</span><span><strong>{person.name}</strong><small>{person.email}</small></span></span></td>
                  <td>
                    <label className="sr-only" htmlFor={`user-role-${person.id}`}>Role for {person.name}</label>
                    <select
                      className="workspace-role-select"
                      id={`user-role-${person.id}`}
                      value={person.role}
                      disabled={busy || person.id === currentUser.id}
                      onChange={(event) => onUpdateUser(person.id, { role: event.target.value })}
                    >
                      {Object.entries(roleLabels).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
                    </select>
                  </td>
                  <td>{formatDate(person.created_at)}</td>
                </tr>
              ))}
              {!users.length && <tr><td colSpan="3"><p className="workspace-empty-inline">No accounts have been added yet.</p></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="workspace-panel workspace-invitations-panel">
        <div className="workspace-panel-heading">
          <div><p className="workspace-eyebrow">ONBOARDING</p><h2>Invitations <span className="workspace-count">{invitations.filter((invitation) => invitation.status === "pending").length} pending</span></h2></div>
        </div>
        {invitations.length ? (
          <div className="workspace-invitations-list">
            {invitations.map((invitation) => (
              <div className="workspace-invitation-row" key={invitation.id}>
                <span className="workspace-table-person">
                  <span className="workspace-avatar">{initials(invitation.name, invitation.email)}</span>
                  <span><strong>{invitation.name}</strong><small>{invitation.email}</small></span>
                </span>
                <span className="workspace-invitation-role">{roleLabels[invitation.role]}</span>
                <span className={statusClass(invitation.status)}>{invitation.status}</span>
                <span className="workspace-invitation-expiry">
                  {invitation.status === "pending" ? `Expires ${formatDate(invitation.expires_at)}` : formatDate(invitation.created_at)}
                </span>
                {invitation.status !== "accepted" && (
                  <button
                    className="workspace-text-button"
                    type="button"
                    disabled={busy}
                    onClick={() => onCreateInvitation({ name: invitation.name, email: invitation.email, role: invitation.role })}
                  >
                    Resend invitation
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : <p className="workspace-empty-inline">No invitations have been created yet.</p>}
      </section>
    </>
  );
}
