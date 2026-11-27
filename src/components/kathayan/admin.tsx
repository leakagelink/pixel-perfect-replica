import { useEffect, useMemo, useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Library,
  BookOpen,
  Users,
  Settings,
  Search,
  Plus,
  ArrowUpRight,
  MoreHorizontal,
  Pencil,
  Trash2,
  X,
  Menu,
  ArrowLeft,
  Film,
  Check,
  Download,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { Title } from "@/lib/catalogue";
import { approvePlan, removeCatalogueTitle, saveCatalogueTitle, sendStudioNote } from "@/lib/backend";
import { EmptyState } from "./shell";
type Row = Title & {
  status: string;
  access: "free" | "premium";
  rightsHolder: string;
  rightsReference: string;
  rightsStatus: "pending" | "verified" | "rejected";
};
export type AdminData = {
  viewer: { name: string; role: string } | null;
  titles: Row[];
  notes: { id: string; title: string; label: string; description: string }[];
  users: { id: string; name: string; email: string; role: string; plan: string }[];
  pendingPlans: { id: string; email: string; plan: string }[];
  audit: { id: string; action: string; detail: string; created_at: string }[];
  receipts: { id: string; email: string; product_id: string; status: string }[];
  tickets: { id: string; email: string; message: string; status: string }[];
};
const tabs = [
  { name: "Overview", Icon: LayoutDashboard },
  { name: "Catalogue", Icon: Library },
  { name: "Knowledge Notes", Icon: BookOpen },
  { name: "Profiles", Icon: Users },
  { name: "Settings", Icon: Settings },
];
export function AdminPage({ data }: { data: AdminData }) {
  const router = useRouter();
  const [tab, setTab] = useState("Overview");
  const [menu, setMenu] = useState(false);
  const [rows, setRows] = useState<Row[]>(data.titles);
  useEffect(() => setRows(data.titles), [data.titles]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<Row["status"]>("Draft");
  const [kind, setKind] = useState<Title["kind"]>("Documentary");
  const [category, setCategory] = useState("History");
  const [access, setAccess] = useState<Row["access"]>("premium");
  const [rightsHolder, setRightsHolder] = useState("");
  const [rightsReference, setRightsReference] = useState("");
  const [rightsStatus, setRightsStatus] = useState<Row["rightsStatus"]>("pending");
  const [streamUrl, setStreamUrl] = useState("");
  const [remove, setRemove] = useState<Row | null>(null);
  const [notice, setNotice] = useState("");
  const [compact, setCompact] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (filter === "All" || r.status === filter) &&
          `${r.title} ${r.category}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [rows, query, filter],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / 8));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * 8, currentPage * 8);
  const openEditor = (row?: Row) => {
    setEditing(row ?? null);
    setCreating(!row);
    setTitle(row?.title ?? "");
    setDescription(row?.description ?? "");
    setStatus(row?.status ?? "Draft");
    setKind(row?.kind ?? "Documentary");
    setCategory(row?.category ?? "History");
    setAccess(row?.access ?? "premium");
    setRightsHolder(row?.rightsHolder ?? "");
    setRightsReference(row?.rightsReference ?? "");
    setRightsStatus(row?.rightsStatus ?? "pending");
    setStreamUrl("");
  };
  const save = async () => {
    if (!title.trim()) return;
    const result = await saveCatalogueTitle({
      data: {
        id: editing?.id,
        title: title.trim(),
        description,
        kind,
        category,
        status,
        access,
        rightsHolder,
        rightsReference,
        rightsStatus,
        streamUrl,
      },
    });
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    setNotice("Catalogue saved to the studio database.");
    setEditing(null);
    setCreating(false);
    await router.invalidate();
  };
  const exportRows = () => {
    const text = [
      "Title,Type,Category,Status",
      ...rows.map((r) =>
        [r.title, r.kind, r.category, r.status]
          .map((s) => `"${s.replaceAll('"', '""')}"`)
          .join(","),
      ),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "kathayan-sample-catalogue.csv";
    a.click();
    URL.revokeObjectURL(url);
    setNotice("Catalogue exported.");
  };
  const chooseTab = (name: string) => {
    setTab(name);
    setMenu(false);
    setQuery("");
    setFilter("All");
    setPage(1);
  };
  const table = () =>
    filtered.length ? (
      <>
        <div className={`admin-table ${compact ? "compact" : ""}`}>
          <div className="admin-table-head">
            <span>Title</span>
            <span>Type</span>
            <span>Status</span>
            <span>Year</span>
            <span>Actions</span>
          </div>
          {visible.map((r) => (
            <div className="admin-table-row" key={r.id}>
              <div className="admin-title-cell">
                <img src={r.image} alt={r.title} />
                <div className="min-w-0">
                  <h3>{r.title}</h3>
                  <p>
                    {r.category} · {r.duration}
                  </p>
                </div>
              </div>
              <span className="admin-row-type">{r.kind}</span>
              <span
                className={`admin-status ${r.status === "Published" ? "published" : r.status === "Draft" ? "draft" : "review"}`}
              >
                {r.status}
              </span>
              <span className="admin-row-year">{r.year}</span>
              <div className="admin-row-actions">
                <Button
                  variant="icon"
                  size="icon"
                  title={`Edit ${r.title}`}
                  aria-label={`Edit ${r.title}`}
                  onClick={() => openEditor(r)}
                >
                  <Pencil size={14} />
                </Button>
                <Button
                  variant="icon"
                  size="icon"
                  title={`Delete ${r.title}`}
                  aria-label={`Delete ${r.title}`}
                  onClick={() => setRemove(r)}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
            </div>
          ))}
        </div>
        <div className="admin-pagination">
          <span>
            {(currentPage - 1) * 8 + 1}–{Math.min(currentPage * 8, filtered.length)} of{" "}
            {filtered.length} titles
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="icon"
              size="icon"
              title="Previous page"
              aria-label="Previous page"
              disabled={currentPage === 1}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft />
            </Button>
            <span>
              {currentPage} / {pageCount}
            </span>
            <Button
              variant="icon"
              size="icon"
              title="Next page"
              aria-label="Next page"
              disabled={currentPage === pageCount}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      </>
    ) : (
      <EmptyState title="No titles found" description="Try a different search or status." />
    );
  return (
    <div className="admin-layout">
      <aside className={`admin-sidebar ${menu ? "open" : ""}`}>
        <Link to="/" className="admin-brand">
          <span className="brand-name">KATHAYAN</span>
          <span className="eyebrow">EDITORIAL DESK</span>
        </Link>
        <Button
          variant="icon"
          size="icon"
          className="admin-menu-close"
          title="Close menu"
          aria-label="Close menu"
          onClick={() => setMenu(false)}
        >
          <X />
        </Button>
        <div className="admin-workspace">
          <span className="admin-workspace-icon">
            <Film size={18} />
          </span>
          <div>
            <strong>Studio workspace</strong>
            <span>{data.viewer?.role ?? "desk"}</span>
          </div>
        </div>
        <nav aria-label="Admin navigation">
          {tabs.map(({ name, Icon }) => (
            <Button
              key={name}
              variant="nav"
              className={`admin-nav-item ${tab === name ? "active" : ""}`}
              onClick={() => chooseTab(name)}
            >
              <Icon size={17} />
              <span>{name}</span>
              {name === "Catalogue" && <span className="admin-nav-count">{rows.length}</span>}
            </Button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <Button asChild variant="glass">
            <Link to="/">
              <ArrowLeft size={15} />
              Back to streaming
            </Link>
          </Button>
          <div className="meta">
            Drishvaya Studios
            <br />
            Changes are written to the catalogue database.
          </div>
        </div>
      </aside>
      {menu && (
        <div className="admin-menu-backdrop" onClick={() => setMenu(false)} aria-hidden="true" />
      )}
      <div className="admin-main">
        <header className="admin-topbar">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="icon"
              size="icon"
              className="admin-mobile-menu"
              title="Open menu"
              aria-label="Open admin menu"
              onClick={() => setMenu(true)}
            >
              <Menu />
            </Button>
            <span className="meta">
              Workspace <span className="mx-2">/</span>{" "}
              <span className="text-foreground">{tab}</span>
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="admin-demo-badge">{data.viewer?.role ?? "desk"}</span>
            <span className="avatar flex items-center justify-center">{data.viewer?.name.charAt(0) ?? "K"}</span>
          </div>
        </header>
        <div className="admin-content">
          <div className="admin-page-heading">
            <div className="min-w-0">
              <div className="eyebrow">KATHAYAN STUDIO</div>
              <h1>{tab === "Overview" ? "A closer look at your stories" : tab}</h1>
              <p>
                {tab === "Overview"
                  ? "Your catalogue, at a glance."
                  : tab === "Catalogue"
                    ? "Curate the stories that shape the experience."
                    : tab === "Knowledge Notes"
                      ? "Context, sources, and ideas beyond the frame."
                      : tab === "Profiles"
                        ? "The people in your sample workspace."
                        : "Keep your workspace in focus."}
              </p>
            </div>
            {(tab === "Overview" || tab === "Catalogue") && (
              <Button variant="cinema" onClick={() => openEditor()}>
                <Plus size={16} />
                Add title
              </Button>
            )}
          </div>
          {notice && (
            <div className="admin-notice" role="status">
              <Check size={16} />
              <span>{notice}</span>
              <Button
                variant="icon"
                size="icon"
                title="Dismiss notification"
                aria-label="Dismiss notification"
                onClick={() => setNotice("")}
              >
                <X size={13} />
              </Button>
            </div>
          )}
          {tab === "Overview" && (
            <>
              <div className="admin-stat-grid">
                {[
                  {
                    label: "Catalogue titles",
                    value: rows.length,
                    detail: "Across all collections",
                    Icon: Film,
                  },
                  {
                    label: "Published",
                    value: rows.filter((r) => r.status === "Published").length,
                    detail: "Visible on KATHAYAN",
                    Icon: Check,
                  },
                  {
                    label: "Editorial review",
                    value: rows.filter((r) => r.status === "In review").length,
                    detail: "Awaiting a closer look",
                    Icon: BookOpen,
                  },
                  {
                    label: "Knowledge notes",
                    value: data.notes.length,
                    detail: "Research, field & citation",
                    Icon: Library,
                  },
                ].map(({ label, value, detail, Icon }) => (
                  <article className="admin-stat" key={label}>
                    <div>
                      <span>{label}</span>
                      <Icon size={17} />
                    </div>
                    <strong>{value.toString().padStart(2, "0")}</strong>
                    <p>{detail}</p>
                  </article>
                ))}
              </div>
              <div className="admin-overview-band">
                <section>
                  <div className="section-header">
                    <h2>Collection mix</h2>
                    <span className="meta">Live catalogue</span>
                  </div>
                  {["History", "Knowledge", "Nature", "Society"].map((cat) => {
                    const count = rows.filter((r) => r.category === cat).length;
                    return (
                      <div className="admin-distribution" key={cat}>
                        <div>
                          <span>{cat}</span>
                          <span>{count} titles</span>
                        </div>
                        <progress max={rows.length} value={count} />
                      </div>
                    );
                  })}
                </section>
                <section>
                  <div className="section-header">
                    <h2>Editorial queue</h2>
                    <Button
                      variant="icon"
                      size="icon"
                      title="View catalogue"
                      onClick={() => chooseTab("Catalogue")}
                    >
                      <ArrowUpRight size={16} />
                    </Button>
                  </div>
                  {rows
                    .filter((r) => r.status === "In review")
                    .slice(0, 3)
                    .map((r) => (
                      <div className="admin-queue-row" key={r.id}>
                        <img src={r.image} alt={r.title} />
                        <div className="min-w-0">
                          <h3>{r.title}</h3>
                          <span className="meta">{r.kind} · In review</span>
                        </div>
                        <Button
                          variant="icon"
                          size="icon"
                          title={`Review ${r.title}`}
                          aria-label={`Review ${r.title}`}
                          onClick={() => openEditor(r)}
                        >
                          <ArrowUpRight size={15} />
                        </Button>
                      </div>
                    ))}
                </section>
              </div>
            </>
          )}
          {(tab === "Overview" || tab === "Catalogue") && (
            <section className="admin-catalogue">
              <div className="section-header">
                <h2>{tab === "Overview" ? "Recent titles" : "All titles"}</h2>
                <Button variant="glass" onClick={exportRows}>
                  <Download size={14} />
                  Export
                </Button>
              </div>
              <div className="admin-filter-toolbar">
                <label className="admin-search">
                  <Search size={17} />
                  <input
                    aria-label="Search admin catalogue"
                    placeholder="Search titles or categories"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                <div className="admin-status-filters" aria-label="Status filters">
                  {["All", "Published", "Draft", "In review"].map((f) => (
                    <Button
                      variant="nav"
                      className={filter === f ? "active" : ""}
                      key={f}
                      aria-pressed={filter === f}
                      onClick={() => {
                        setFilter(f);
                        setPage(1);
                      }}
                    >
                      {f}
                    </Button>
                  ))}
                </div>
              </div>
              {table()}
            </section>
          )}
          {tab === "Knowledge Notes" && (
            <div className="catalogue-grid">
              {data.notes.map((note) => (
                <article className="media-card note-card" key={note.id}>
                  <div className="eyebrow">{note.label}</div>
                  <h3>{note.title}</h3>
                  <p className="meta">{note.description}</p>
                  <div className="mt-4">
                    <Button asChild variant="glass">
                      <Link to="/notes/$id" params={{ id: note.id }}>
                        Read note <ArrowUpRight size={14} />
                      </Link>
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
          {tab === "Profiles" && (
            <>
              <div className="admin-profiles">
                {data.users.map((account) => (
                  <article className="admin-profile-row" key={account.id}>
                    <span className="admin-profile-avatar">{account.name.charAt(0)}</span>
                    <div>
                      <h3>{account.name}</h3>
                      <p className="meta">
                        {account.email} · {account.role} · {account.plan}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
              <div className="mt-6">
                <h2 className="text-lg mb-3">Pending plans</h2>
                {data.pendingPlans.length ? (
                  data.pendingPlans.map((request) => (
                    <article className="admin-profile-row" key={request.id}>
                      <div>
                        <h3>{request.plan}</h3>
                        <p className="meta">{request.email}</p>
                      </div>
                      <Button
                        variant="cinema"
                        onClick={async () => {
                          const result = await approvePlan({ data: { subscriptionId: request.id } });
                          setNotice(result.ok ? "Plan granted." : result.error);
                          if (result.ok) await router.invalidate();
                        }}
                      >
                        Grant
                      </Button>
                    </article>
                  ))
                ) : (
                  <p className="meta">No pending subscription requests.</p>
                )}
              </div>
              {data.receipts.length > 0 && (
                <div className="mt-6">
                  <h2 className="text-lg mb-3">Billing receipts</h2>
                  {data.receipts.map((receipt) => (
                    <p className="meta" key={receipt.id}>
                      {receipt.email} · {receipt.product_id} · {receipt.status}
                    </p>
                  ))}
                </div>
              )}
              {data.tickets.length > 0 && (
                <div className="mt-6">
                  <h2 className="text-lg mb-3">Support</h2>
                  {data.tickets.map((ticket) => (
                    <p className="meta" key={ticket.id}>
                      {ticket.email}: {ticket.message}
                    </p>
                  ))}
                </div>
              )}
            </>
          )}
          {tab === "Settings" && (
            <section className="admin-settings">
              <h2 className="text-lg">Workspace preferences</h2>
              <div className="admin-setting-row">
                <div>
                  <h3>Compact catalogue</h3>
                  <p>Reduce row spacing in the catalogue.</p>
                </div>
                <input
                  type="checkbox"
                  aria-label="Compact catalogue"
                  checked={compact}
                  onChange={(e) => {
                    setCompact(e.target.checked);
                    setSettingsSaved(false);
                  }}
                />
              </div>
              <div className="admin-setting-row">
                <div>
                  <h3>Workspace</h3>
                  <p>KATHAYAN Editorial Desk</p>
                </div>
                <span className="admin-demo-badge">Prototype</span>
              </div>
              <Button variant="cinema" onClick={() => setSettingsSaved(true)}>
                <Check size={14} />
                Save preferences
              </Button>
              {settingsSaved && (
                <p className="meta mt-4" role="status">
                  Display preference kept in this browser session.
                </p>
              )}
              <form
                className="admin-editor-form mt-6"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  const result = await sendStudioNote({
                    data: { title: String(form.get("title") ?? ""), body: String(form.get("body") ?? "") },
                  });
                  setNotice(result.ok ? result.message : result.error);
                  if (result.ok) event.currentTarget.reset();
                }}
              >
                <h3>In-app notice</h3>
                <label>
                  Title
                  <input name="title" aria-label="Notice title" />
                </label>
                <label>
                  Message
                  <textarea name="body" aria-label="Notice message" rows={2} />
                </label>
                <Button variant="glass" type="submit">
                  Queue notice
                </Button>
              </form>
              <div className="mt-6">
                <h3 className="mb-3">Audit log</h3>
                {data.audit.map((entry) => (
                  <p className="meta" key={entry.id}>
                    {entry.created_at.slice(0, 16).replace("T", " ")} · {entry.action} · {entry.detail}
                  </p>
                ))}
              </div>
            </section>
          )}
          <footer className="admin-footer">
            Drishvaya Studios · Vermaverse (OPC) Private Limited
            <span>Owned by Vermaverse (OPC) Private Limited</span>
          </footer>
        </div>
      </div>
      <Dialog
        open={!!editing || creating}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(null);
            setCreating(false);
          }
        }}
      >
        <DialogContent className="admin-editor-dialog">
          <DialogTitle>{editing ? "Edit title" : "Add title"}</DialogTitle>
          <DialogDescription>Publishing requires verified rights unless the founder records an override.</DialogDescription>
          <form
            className="admin-editor-form"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label>
              Title
              <input
                aria-label="Title name"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Story title"
              />
            </label>
            <label>
              Synopsis
              <textarea
                aria-label="Title synopsis"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
              />
            </label>
            <div className="admin-editor-selects">
              <label>
                Type
                <select
                  aria-label="Title type"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as Title["kind"])}
                >
                  {["Series", "Film", "Documentary", "Short"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Status
                <select
                  aria-label="Title status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {["Draft", "In review", "Published"].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                Category
                <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {["History", "Knowledge", "Nature", "Society"].map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <label>
                Access
                <select aria-label="Access" value={access} onChange={(e) => setAccess(e.target.value as Row["access"])}>
                  <option value="free">Free</option>
                  <option value="premium">Premium</option>
                </select>
              </label>
              <label>
                Rights status
                <select aria-label="Rights status" value={rightsStatus} onChange={(e) => setRightsStatus(e.target.value as Row["rightsStatus"])}>
                  <option value="pending">Pending</option>
                  <option value="verified">Verified</option>
                  <option value="rejected">Rejected</option>
                </select>
              </label>
              <label>
                Rights holder
                <input aria-label="Rights holder" value={rightsHolder} onChange={(e) => setRightsHolder(e.target.value)} />
              </label>
            </div>
            <label>
              Rights reference
              <input aria-label="Rights reference" value={rightsReference} onChange={(e) => setRightsReference(e.target.value)} />
            </label>
            <label>
              HLS master URL
              <input aria-label="HLS master URL" value={streamUrl} onChange={(e) => setStreamUrl(e.target.value)} placeholder="https://…" />
            </label>
            <div className="flex justify-end gap-3 mt-3">
              <Button
                variant="glass"
                type="button"
                onClick={() => {
                  setEditing(null);
                  setCreating(false);
                }}
              >
                Cancel
              </Button>
              <Button variant="cinema" type="submit">
                Save title
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!remove}
        onOpenChange={(open) => {
          if (!open) setRemove(null);
        }}
      >
        <DialogContent>
          <DialogTitle>Delete {remove?.title}?</DialogTitle>
          <DialogDescription>This archives the title. It leaves the public catalogue.</DialogDescription>
          <div className="flex justify-end gap-3">
            <Button variant="glass" onClick={() => setRemove(null)}>
              Cancel
            </Button>
            <Button
              variant="cinema"
              onClick={() => {
                if (!remove) return;
                void removeCatalogueTitle({ data: { id: remove.id } }).then(async (result) => {
                  setNotice(result.ok ? "Title archived." : result.error);
                  setRemove(null);
                  if (result.ok) await router.invalidate();
                });
              }}
            >
              Delete title
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
